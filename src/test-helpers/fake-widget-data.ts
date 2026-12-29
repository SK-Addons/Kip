import { signal, type Signal, type WritableSignal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';
import { FRESH_STALENESS, type IPathUpdate, type IPathUpdateWithPath } from '../app/core/data/data.service';
import { States, type ISkMetadata, type TState } from '../app/core/interfaces/signalk-interfaces';
import { NO_READING, type Reading } from '../app/widget-kit/runtime/widget-reading';
import type { PathUpdateCallback } from '../app/widget-kit/runtime/widget-data.directive';

/** What one observed path key delivers: the paths already known, then live updates. */
export interface IFakeStreamSource {
  initial?: IPathUpdateWithPath[];
  live$?: Observable<IPathUpdateWithPath>;
}

/**
 * A stand-in for `WidgetDataDirective` in widget specs, for wildcard (device) paths: `observe()`
 * delivers the key's known paths synchronously, then its live updates at once (the directive's
 * sampling is tested with the directive). Each delivered update takes its `meta` from `metaOf`
 * when given, else from `setMeta()`, so a spec can set metadata before or after the values;
 * `metaChanged()` re-delivers a path, as DataService does when its metadata changes.
 *
 * @example
 * const streams = new FakeWidgetData({ devices: { initial, live$ } }, path => meta[path] ?? null);
 * providers: [{ provide: WidgetDataDirective, useValue: streams }]
 */
export class FakeWidgetData {
  /** Path keys passed to observe(), in call order. */
  public readonly observed: string[] = [];
  /** Per path, whether the widget's callback last said it uses it (anything but `false`). */
  public readonly used = new Map<string, boolean>();
  private readonly readings = new Map<string, WritableSignal<Reading<unknown>>>();
  private readonly usedWhen = new Map<string, () => boolean>();
  private readonly callbacks = new Map<string, PathUpdateCallback>();
  private readonly subscriptions = new Map<string, Subscription>();
  private readonly last = new Map<string, { key: string; update: IPathUpdate }>();
  private readonly metaByPath = new Map<string, Readonly<ISkMetadata> | null>();

  /** A fresh path update with a value and zone state, as a spec's initial or live data. */
  public static pathUpdate(path: string, value: unknown, state: TState = States.Normal): IPathUpdateWithPath {
    return { path, update: { data: { value, timestamp: new Date('2026-01-01T00:00:00Z') }, state, staleness: FRESH_STALENESS, meta: null } };
  }

  /**
   * A path update Signal K declared stale: value `null`, with the last good value in `staleness`.
   *
   * @example live.next(FakeWidgetData.staleUpdate('self.tanks.fuel.0.currentLevel', 0.5));
   */
  public static staleUpdate(path: string, lastValue: unknown): IPathUpdateWithPath {
    const item = FakeWidgetData.pathUpdate(path, null);
    return { path, update: { ...item.update, staleness: { stale: true, since: new Date('2026-01-01T10:02:00Z'), lastValue } } };
  }

  constructor(
    private readonly sources: Record<string, IFakeStreamSource>,
    private readonly metaOf?: (path: string) => unknown
  ) {}

  public observe(key: string, next: PathUpdateCallback): void {
    this.observed.push(key);
    const subscribed = this.callbacks.has(key);
    this.callbacks.set(key, next);
    if (subscribed) return; // as the directive: an unchanged path swaps its callback
    const source = this.sources[key] ?? {};
    for (const item of source.initial ?? []) this.deliver(key, item);
    if (source.live$) this.subscriptions.set(key, source.live$.subscribe(item => this.deliver(key, item)));
  }

  /** The reading of an exact path: not received until `setReading()`. */
  public reading<T>(key: string, usedWhen: () => boolean = () => true): Signal<Reading<T>> {
    if (!this.usedWhen.has(key)) this.usedWhen.set(key, usedWhen);
    return this.readingOf(key) as Signal<Reading<T>>;
  }

  /** The path keys whose staleness counts for the widget's: those of the readings it shows now. */
  public usedReadings(): string[] {
    return [...this.usedWhen].filter(([, isUsed]) => isUsed()).map(([key]) => key);
  }

  /** Changes what `reading()` gives for a path key; what is left out is as for a live value without zone. */
  public setReading(key: string, reading: Partial<Reading<unknown>>): void {
    this.readingOf(key).set({ ...NO_READING, received: true, ...reading });
  }

  private readingOf(key: string): WritableSignal<Reading<unknown>> {
    let reading = this.readings.get(key);
    if (!reading) this.readings.set(key, reading = signal<Reading<unknown>>(NO_READING));
    return reading;
  }

  /** Sets a path's metadata and re-delivers the path with it, as a metadata change does. */
  public setMeta(path: string, meta: Readonly<ISkMetadata> | null): void {
    this.metaByPath.set(path, meta);
    this.metaChanged(path);
  }

  /** Re-delivers a path's last update with its current metadata. */
  public metaChanged(path: string): void {
    const last = this.last.get(path);
    if (last) this.deliver(last.key, { path, update: last.update });
  }

  private deliver(key: string, { path, update }: IPathUpdateWithPath): void {
    const meta = this.metaOf
      ? (this.metaOf(path) as Readonly<ISkMetadata> | null)
      : this.metaByPath.get(path) ?? update.meta;
    const withMeta = { ...update, meta };
    this.last.set(path, { key, update: withMeta });
    const callback = this.callbacks.get(key);
    if (callback) this.used.set(path, callback(withMeta, path) !== false);
  }
}
