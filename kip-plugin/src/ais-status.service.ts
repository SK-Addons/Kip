import { Context, Delta, hasValues, Path, ServerAPI, SKVersion } from '@signalk/server-api';

/**
 * Publishes `sensors.ais.status` for AIS targets, so the AIS radar can tell
 * confirmed, unconfirmed, lost and removed targets apart without extra plugins.
 *
 * The state machine and per-class thresholds are adapted from
 * sk-ais-status-plugin by panaaj (https://github.com/panaaj/sk-ais-status-plugin),
 * licensed under the Apache License 2.0.
 *
 * When another source (such as sk-ais-status-plugin itself) already publishes
 * `sensors.ais.status` for a target, KIP leaves that target alone.
 */

export type TAisStatus = 'unconfirmed' | 'confirmed' | 'lost' | 'remove';
export type TAisClass = 'A' | 'B' | 'ATON' | 'BASE' | 'SAR' | 'AIRCRAFT';

interface IAisClassThresholds {
  /** Position reports needed to confirm a target. */
  confirmAfterMsgs: number;
  /** Maximum gap between reports while confirming, in ms. */
  confirmMaxAge: number;
  /** Silence after which the target is lost, in ms. */
  lostAfter: number;
  /** Silence after which the target is removed, in ms. */
  removeAfter: number;
}

export const AIS_CLASS_THRESHOLDS: Readonly<Record<TAisClass, IAisClassThresholds>> = {
  A: { confirmAfterMsgs: 2, confirmMaxAge: 3 * 60_000, lostAfter: 6 * 60_000, removeAfter: 9 * 60_000 },
  B: { confirmAfterMsgs: 3, confirmMaxAge: 3 * 60_000, lostAfter: 6 * 60_000, removeAfter: 9 * 60_000 },
  ATON: { confirmAfterMsgs: 1, confirmMaxAge: 3 * 60_000, lostAfter: 15 * 60_000, removeAfter: 60 * 60_000 },
  BASE: { confirmAfterMsgs: 1, confirmMaxAge: 10_000, lostAfter: 30_000, removeAfter: 3 * 60_000 },
  SAR: { confirmAfterMsgs: 1, confirmMaxAge: 10_000, lostAfter: 30_000, removeAfter: 3 * 60_000 },
  AIRCRAFT: { confirmAfterMsgs: 1, confirmMaxAge: 10_000, lostAfter: 30_000, removeAfter: 3 * 60_000 }
};

/** Margin applied to confirmMaxAge (+10%), the original plugin's default. */
const CONFIRM_MAX_AGE_RATIO = 1.1;
const STATUS_CHECK_INTERVAL_MS = 5_000;
const STATUS_PATH = 'sensors.ais.status';
const TARGET_CONTEXTS = ['vessels.*', 'atons.*', 'shore.basestations.*', 'sar.*', 'aircraft.*'];

interface ITargetState {
  lastPosition: number;
  msgCount: number;
}

interface IPathValueEntry {
  value?: unknown;
  $source?: unknown;
  values?: Record<string, unknown>;
}

export interface IAisStatusServiceOptions {
  now?: () => number;
  checkIntervalMs?: number;
}

const isAisClass = (value: unknown): value is TAisClass =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(AIS_CLASS_THRESHOLDS, value);

export function aisClassFromContext(context: string): TAisClass {
  if (context.startsWith('atons.')) return 'ATON';
  if (context.startsWith('shore.basestations.')) return 'BASE';
  if (context.startsWith('sar.')) return 'SAR';
  if (context.startsWith('aircraft.')) return 'AIRCRAFT';
  return 'B';
}

export class AisStatusService {
  private readonly targets = new Map<string, ITargetState>();
  private unsubscribes: (() => void)[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private selfContext = '';
  private readonly now: () => number;
  private readonly checkIntervalMs: number;

  constructor(
    private readonly server: ServerAPI,
    private readonly pluginId: string,
    options: IAisStatusServiceOptions = {}
  ) {
    this.now = options.now ?? Date.now;
    this.checkIntervalMs = options.checkIntervalMs ?? STATUS_CHECK_INTERVAL_MS;
  }

  public start(): void {
    this.stop();
    const self = this.server.getPath('self');
    this.selfContext = typeof self === 'string' ? self : '';

    const subscribe = [{ path: 'navigation.position' as Path, period: 500 }];
    TARGET_CONTEXTS.forEach(context => {
      this.server.subscriptionmanager.subscribe(
        { context: context as Context, subscribe },
        this.unsubscribes,
        error => this.server.error(`[KIP][AIS STATUS] subscription error: ${String(error)}`),
        delta => this.onDelta(delta)
      );
    });

    this.timer = setInterval(() => this.checkStatus(), this.checkIntervalMs);
    this.timer.unref?.();
    this.server.debug('[KIP][AIS STATUS] started');
  }

  public stop(): void {
    this.unsubscribes.forEach(unsubscribe => unsubscribe());
    this.unsubscribes = [];
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.targets.clear();
  }

  public onDelta(delta: Delta): void {
    const context = delta.context;
    if (!context || !delta.updates || context === this.selfContext) {
      return;
    }
    const hasPosition = delta.updates.some(update =>
      hasValues(update) && update.values.some(value => value.path === 'navigation.position')
    );
    if (hasPosition) {
      this.onPosition(context);
    }
  }

  /** Advances a target's confirmation after a position report. */
  public onPosition(context: string): void {
    const thresholds = AIS_CLASS_THRESHOLDS[this.getAisClass(context)];
    const now = this.now();
    const target = this.targets.get(context) ?? { lastPosition: 0, msgCount: 0 };

    if (target.msgCount > 0 && target.msgCount < thresholds.confirmAfterMsgs) {
      const confirmMaxAge = Math.round(thresholds.confirmMaxAge * CONFIRM_MAX_AGE_RATIO);
      if (now - target.lastPosition > confirmMaxAge) {
        target.msgCount = 0;
      }
    }

    const msgNo = target.msgCount + 1;
    target.lastPosition = now;
    target.msgCount = Math.min(msgNo, thresholds.confirmAfterMsgs);
    this.targets.set(context, target);
    this.emitStatus(context, msgNo < thresholds.confirmAfterMsgs ? 'unconfirmed' : 'confirmed');
  }

  /** Marks silent targets as lost, then removes them. */
  public checkStatus(): void {
    const now = this.now();
    this.targets.forEach((target, context) => {
      const thresholds = AIS_CLASS_THRESHOLDS[this.getAisClass(context)];
      const silence = now - target.lastPosition;
      if (silence >= thresholds.removeAfter) {
        this.emitStatus(context, 'remove');
        this.targets.delete(context);
      } else if (silence >= thresholds.lostAfter) {
        target.msgCount = 0;
        this.emitStatus(context, 'lost');
      }
    });
  }

  public get trackedTargetCount(): number {
    return this.targets.size;
  }

  private getAisClass(context: string): TAisClass {
    const entry = this.server.getPath(`${context}.sensors.ais.class`) as IPathValueEntry | undefined;
    return isAisClass(entry?.value) ? entry.value : aisClassFromContext(context);
  }

  /** True when a source other than KIP publishes the status of this target. */
  private hasForeignStatusSource(entry: IPathValueEntry | undefined): boolean {
    if (!entry) return false;
    if (typeof entry.$source === 'string' && entry.$source !== this.pluginId) return true;
    return !!entry.values && Object.keys(entry.values).some(source => source !== this.pluginId);
  }

  private emitStatus(context: string, status: TAisStatus): void {
    const current = this.server.getPath(`${context}.${STATUS_PATH}`) as IPathValueEntry | undefined;
    if (this.hasForeignStatusSource(current) || current?.value === status) {
      return;
    }
    this.server.handleMessage(this.pluginId, {
      context: context as Context,
      updates: [{ values: [{ path: STATUS_PATH as Path, value: status }] }]
    }, SKVersion.v1);
  }
}
