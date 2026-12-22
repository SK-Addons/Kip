import { describe, expect, it } from 'vitest';
import type { NgGridStackWidget } from 'gridstack/dist/angular';
import { blankDashboard, emptyDashboard, moveDashboard, removeDashboard, updateDashboard, withNewWidgetIds, withStartingDashboard } from './config-dashboards';

describe('config dashboards', () => {
  const list = [{ id: 'a', name: 'A', configuration: [] }, { id: 'b', name: 'B', configuration: [] }];

  it('changes only the options that differ, with add, after testing the dashboard\'s id', () => {
    expect(updateDashboard(list, 'b', { name: 'Helm', icon: undefined })?.patch).toEqual([
      { op: 'test', path: '/dashboards/1/id', value: 'b' },
      { op: 'add', path: '/dashboards/1/name', value: 'Helm' }
    ]);
    expect(updateDashboard(list, 'gone', { name: 'Helm' })).toBeNull();
  });

  it('replaces the last dashboard by an empty one, in the same change', () => {
    const change = removeDashboard([list[0]], 'a')!;

    expect(change.dashboards).toEqual([expect.objectContaining({ name: 'Dashboard 1', configuration: [] })]);
    expect(change.patch.map(({ op }) => op)).toEqual(['test', 'remove', 'add']);
  });

  it('does not move a dashboard outside the list or where it is', () => {
    expect(moveDashboard(list, 'a', 0)).toBeNull();
    expect(moveDashboard(list, 'a', 2)).toBeNull();
    expect(moveDashboard(list, 'a', 1)?.dashboards.map(({ id }) => id)).toEqual(['b', 'a']);
  });

  it('gives copied widgets new ids, group children included, without changing the originals', () => {
    const widgets: NgGridStackWidget[] = [{
      id: 'group', props: { widgetProperties: { type: 'group-widget', uuid: 'group', config: {} } },
      subGridOpts: { children: [{ id: 'child', props: { widgetProperties: { type: 'x', uuid: 'child', config: {} } } }] }
    }];

    const [group] = withNewWidgetIds(widgets);
    const child = group.subGridOpts!.children![0] as NgGridStackWidget;

    expect([group.id, child.id]).not.toContain('group');
    expect(child.props?.widgetProperties?.uuid).toBe(child.id);
    expect(widgets[0].id).toBe('group');
  });

  it('always starts with a dashboard: the blank one, with its own ids', () => {
    const [first, second] = [blankDashboard(), blankDashboard()];

    expect(first.id).not.toBe(second.id);
    expect(first.configuration?.[0].id).not.toBe(second.configuration?.[0].id);
    expect(withStartingDashboard({ app: null, theme: null, dashboards: [] }).dashboards).toHaveLength(1);
    const kept = { app: null, theme: null, dashboards: [emptyDashboard('Mine')] };
    expect(withStartingDashboard(kept)).toBe(kept);
  });
});
