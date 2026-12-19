import type { ISkMetadata } from '../../core/interfaces/signalk-interfaces';

/** Reads the Signal K metadata a widget has received for a path; null when none. */
export type PathMetaLookup = (path: string) => Readonly<ISkMetadata> | null;

/**
 * The Signal K metadata of the paths a device widget observes, as each update delivered it
 * (`update.meta`). Keeps references, never copies: Signal K's metadata object for a path is
 * replaced when it changes, so a new reference means new metadata.
 *
 * @example
 * private readonly pathMeta = new PathMetaStore();
 * private readonly meta = new ElectricalMeta(this.pathMeta.get, this.units);
 * // in the observe() callback:
 * if (this.pathMeta.record(path, update.meta)) this.metaRevision.update(v => v + 1);
 */
export class PathMetaStore {
  private readonly byPath = new Map<string, Readonly<ISkMetadata> | null>();

  /**
   * Keeps the metadata an update carries for its path.
   *
   * @param path Full Signal K path of the update.
   * @param meta The update's `meta`.
   * @returns True when it replaces other metadata of a path seen before: the widget's views that
   * use metadata need recomputing. False for a path's first update, or unchanged metadata.
   */
  public record(path: string, meta: Readonly<ISkMetadata> | null): boolean {
    const previous = this.byPath.get(path);
    if (previous === meta) return false;
    this.byPath.set(path, meta);
    return previous !== undefined;
  }

  /** The metadata last received for a path; null when none. */
  public readonly get: PathMetaLookup = path => this.byPath.get(path) ?? null;
}
