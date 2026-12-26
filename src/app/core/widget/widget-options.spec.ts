import { describe, expect, it } from 'vitest';
import { type ListItem, type ListOption, type PathSettings, withListPaths } from './widget-options';

interface Control extends ListItem {
  numeric: boolean;
  path: PathSettings;
}
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- as `ConfigOf` gives it
type PanelConfig = { controls: Control[] };

const CONTROLS: ListOption<PanelConfig, Control> = {
  kind: 'list', key: 'controls', label: 'Controls', itemLabel: 'control',
  options: [{ kind: 'path', key: 'path', spec: ({ numeric }) => ({ pathType: numeric ? 'number' : 'boolean', supportsPut: true }) }],
  newItem: { numeric: false, path: { path: null, source: 'default', sampleTime: 500 } },
  row: ({ path }) => ({ icon: 'toggle_on', title: '', summary: path.path ?? '' })
};

describe('withListPaths', () => {
  it('adds the path of each item under its id, with what the widget says of it', () => {
    const path = { path: 'self.pump.state', source: 'default', sampleTime: 500 };
    const config: PanelConfig = { controls: [{ id: 'pump', numeric: true, path }] };

    expect(withListPaths(config, [CONTROLS]).paths).toEqual({ pump: expect.objectContaining({ ...path, pathType: 'number', supportsPut: true }) });
    expect(config).not.toHaveProperty('paths');
  });

  it('leaves the config of a widget without a list as it is', () => {
    const config = { displayName: 'Depth' };

    expect(withListPaths(config, [{ kind: 'text', key: 'displayName', label: 'Widget Label' }])).toBe(config);
  });
});
