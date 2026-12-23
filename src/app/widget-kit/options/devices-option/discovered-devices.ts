import { inject } from '@angular/core';
import { isEqual } from 'lodash-es';
import { defer, distinctUntilChanged, finalize, map, merge, type Observable, of } from 'rxjs';
import { DataService } from '../../../core/data/data.service';
import { PathDiscoveryService } from '../../../core/data/path-discovery.service';

/**
 * Finds the devices of the user's own vessel. To call in an injection context.
 *
 * @returns A function that gives the ids of the devices under a root, sorted, now and at each change. `idParts` is how
 * many parts of the path make an id.
 * @example
 * private readonly devicesUnder = discoveredDevices();
 * readonly ids = toSignal(this.devicesUnder('electrical.solar'), { initialValue: [] });
 */
export function discoveredDevices(): (root: string, idParts?: number) => Observable<string[]> {
  const discovery = inject(PathDiscoveryService);
  const data = inject(DataService);
  return (root, idParts = 1) => {
    const prefix = `self.${root}.`;
    const idOf = (path: string): string | undefined => {
      const parts = path.startsWith(prefix) ? path.slice(prefix.length).split('.') : [];
      return parts.length >= idParts ? parts.slice(0, idParts).join('.') : undefined;
    };
    return defer(() => {
      const token = discovery.register({ patterns: [`${prefix}*`], contextTypes: ['self'], pathPrefixes: [`${root}.`] });
      return merge(of(null), discovery.changes(token)).pipe(
        // The known paths too: a device whose readings are all empty for now is no longer discovered.
        map(() => [...new Set([...discovery.activePaths(token), ...data.getCachedPaths(true)].map(idOf).filter(id => !!id) as string[])]
          .sort((left, right) => left.localeCompare(right))),
        distinctUntilChanged(isEqual),
        finalize(() => discovery.unregister(token))
      );
    });
  };
}
