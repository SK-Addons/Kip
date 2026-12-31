import { signal } from '@angular/core';
import type { IPathUpdate } from '../../core/data/data.service';

/** What the host shows about a widget's stale data. */
export interface IWidgetStaleness {
  /** `partial`: some of the paths the widget uses are stale; `all`: every one of them. */
  level: 'none' | 'partial' | 'all';
  /** For `all`: the widget's last good reading. */
  lastUpdate: Date | null;
}

interface IKeyPaths {
  /** Each path's latest update, used or not: replayed when the widget's choices may change. */
  last: Map<string, IPathUpdate>;
  /** Paths the widget said it uses (its callback did not return `false`). */
  used: Set<string>;
  /** Used paths whose latest update is stale. */
  stale: Set<string>;
}

/**
 * Counts, per path key of one widget, the paths it uses and which of them Signal K reports stale.
 * A path counts once the widget has said it uses it; its staleness follows each update given to the
 * widget. Allocation-free while nothing changes; `counts` is written only when a count changes.
 */
export class WidgetStalenessTracker {
  private readonly keys = new Map<string, IKeyPaths>();
  private stale = 0;
  private used = 0;
  /** Stale and used path counts; written only on a change. */
  public readonly counts = signal({ stale: 0, used: 0 });

  /** A path's update is about to be given to the widget. Not before: the card and the widget must agree. */
  public arrive(key: string, path: string, update: IPathUpdate): void {
    const entry = this.entry(key);
    entry.last.set(path, update);
    if (entry.used.has(path)) this.syncStale(entry, path, update);
  }

  /** The widget's callback took a path's update; `used` false means it does not use the path. */
  public delivered(key: string, path: string, used: boolean): void {
    const entry = this.entry(key);
    if (used) {
      if (!entry.used.has(path)) {
        entry.used.add(path);
        this.used++;
        this.publish();
      }
      const last = entry.last.get(path);
      if (last) this.syncStale(entry, path, last);
      return;
    }
    let changed = false;
    if (entry.used.delete(path)) {
      this.used--;
      changed = true;
    }
    if (entry.stale.delete(path)) {
      this.stale--;
      changed = true;
    }
    if (changed) this.publish();
  }

  /** Each path's latest update for a key, to replay them through a new callback. */
  public latest(key: string): ReadonlyMap<string, IPathUpdate> {
    return this.keys.get(key)?.last ?? EMPTY;
  }

  /** The latest update of a key that reads one exact path; `null` before the first. */
  public only(key: string): IPathUpdate | null {
    for (const update of this.latest(key).values()) return update;
    return null;
  }

  /** Forgets a path key (its path changed or was removed). */
  public forget(key: string): void {
    const entry = this.keys.get(key);
    if (!entry) return;
    this.keys.delete(key);
    this.used -= entry.used.size;
    this.stale -= entry.stale.size;
    this.publish();
  }

  /** Forgets every path key. */
  public forgetAll(): void {
    this.keys.clear();
    this.used = 0;
    this.stale = 0;
    this.publish();
  }

  /** The latest good reading among the stale paths (their stale updates keep its timestamp). */
  public lastGoodReading(): Date | null {
    let latest: Date | null = null;
    for (const entry of this.keys.values()) {
      for (const path of entry.stale) {
        const at = entry.last.get(path)?.data.timestamp;
        if (at && (!latest || at > latest)) latest = at;
      }
    }
    return latest;
  }

  private syncStale(entry: IKeyPaths, path: string, update: IPathUpdate): void {
    if (update.staleness.stale) {
      if (entry.stale.has(path)) return;
      entry.stale.add(path);
      this.stale++;
    } else if (entry.stale.delete(path)) {
      this.stale--;
    } else {
      return;
    }
    this.publish();
  }

  private entry(key: string): IKeyPaths {
    let entry = this.keys.get(key);
    if (!entry) {
      entry = { last: new Map(), used: new Set(), stale: new Set() };
      this.keys.set(key, entry);
    }
    return entry;
  }

  private publish(): void {
    const current = this.counts();
    if (current.stale !== this.stale || current.used !== this.used) {
      this.counts.set({ stale: this.stale, used: this.used });
    }
  }
}

const EMPTY: ReadonlyMap<string, IPathUpdate> = new Map();
