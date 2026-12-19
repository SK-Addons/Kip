import { describe, expect, it } from 'vitest';
import { PathMetaStore } from './path-meta-store';
import type { ISkMetadata } from '../../core/interfaces/signalk-interfaces';

const meta = (displayName: string) => ({ description: '', units: 'V', displayName, properties: {} }) as ISkMetadata;

describe('PathMetaStore', () => {
  it('reports a change only when a path seen before gets other metadata', () => {
    const store = new PathMetaStore();
    const first = meta('House');

    expect(store.record('self.a', first)).toBe(false); // first update of the path
    expect(store.record('self.a', first)).toBe(false); // same metadata
    expect(store.record('self.a', meta('Start'))).toBe(true);
    expect(store.record('self.b', null)).toBe(false);
    expect(store.record('self.b', meta('Bow'))).toBe(true);
  });

  it('reads the metadata last received for a path, null when none', () => {
    const store = new PathMetaStore();
    const house = meta('House');
    store.record('self.a', house);

    expect(store.get('self.a')).toBe(house);
    expect(store.get('self.unknown')).toBeNull();
  });
});
