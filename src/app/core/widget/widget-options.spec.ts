import { describe, expect, it } from 'vitest';
import { inSectionOrder, type ListItem, type ListOption, type PathSettings, sectionTitle, type WidgetOptions, withListPaths } from './widget-options';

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
    const config = { title: 'Depth' };

    expect(withListPaths(config, [{ kind: 'text', key: 'title', label: 'Title' }])).toBe(config);
  });
});

describe('the shared sections', () => {
  const group = (name: string, section?: 'readout' | 'scale' | 'layout') =>
    (section ? { kind: 'group', section, options: [] } : { kind: 'group', label: name, options: [] }) as WidgetOptions[number];
  const titlesOf = (items: WidgetOptions) => inSectionOrder(items).map(item => item.kind === 'group' ? sectionTitle(item) : item.kind);

  it('come first, in their order, the widget\'s own after them as declared', () => {
    expect(titlesOf([group('Sound'), group('', 'layout'), group('Markers'), group('', 'scale'), group('', 'readout')]))
      .toEqual(['Readout', 'Scale', 'Layout', 'Sound', 'Markers']);
  });

  it('take their title from KIP, the others keep theirs', () => {
    expect(sectionTitle({ section: 'layout' })).toBe('Layout');
    expect(sectionTitle({ label: 'Wind Guides' })).toBe('Wind Guides');
  });
});
