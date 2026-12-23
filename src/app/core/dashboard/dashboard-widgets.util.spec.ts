import type { NgGridStackWidget } from 'gridstack/dist/angular';
import { describe, expect, it } from 'vitest';
import { widgetsOf } from './dashboard-widgets.util';

const node = (uuid: string, children?: NgGridStackWidget[]): NgGridStackWidget => ({
  id: uuid,
  props: { widgetProperties: { uuid } },
  ...(children && { subGridOpts: { children } })
}) as NgGridStackWidget;

describe('widgetsOf', () => {
  it('gives the widgets in order, those of a group after it', () => {
    const nodes = [node('a'), node('group', [node('b'), node('c')]), node('d')];
    expect(widgetsOf(nodes).map(widget => widget.uuid)).toEqual(['a', 'group', 'b', 'c', 'd']);
  });

  it('leaves out what holds no widget', () => {
    expect(widgetsOf([{ id: 'empty' } as NgGridStackWidget])).toEqual([]);
    expect(widgetsOf(undefined)).toEqual([]);
  });
});
