import { reflectComponentType } from '@angular/core';
import { describe, expect, it } from 'vitest';
import { get } from 'lodash-es';
import { flatOptions, listOptions } from '../core/widget/widget-options';
import { WIDGET_REGISTRY } from './widget-registry';

describe('WIDGET_REGISTRY', () => {
  it('lists each widget once', () => {
    const selectors = WIDGET_REGISTRY.map(widget => widget.selector);

    expect(selectors.length).toBeGreaterThan(0);
    expect(new Set(selectors).size).toBe(selectors.length);
  });

  it.each(WIDGET_REGISTRY.filter(widget => widget.load))('$selector loads the component of its selector', async widget => {
    const component = await widget.load!();

    expect(reflectComponentType(component)?.selector).toBe(widget.selector);
  });

  it.each(WIDGET_REGISTRY.filter(widget => widget.options))('$selector has a default value for each of its options', widget => {
    const lists = listOptions(widget.options!);
    const missing = [
      ...[...flatOptions(widget.options!), ...lists].map(option => option.key).filter(key => get(widget.defaultConfig, key) === undefined),
      ...lists.flatMap(list => list.options.map(option => option.key).filter(key => get(list.newItem, key) === undefined))
    ];

    expect(missing).toEqual([]);
  });

  it.each(WIDGET_REGISTRY.filter(widget => !widget.options))('$selector declares no options, and has nothing to set', widget => {
    expect(Object.keys(widget.defaultConfig).filter(key => key !== 'filterSelfPaths')).toEqual([]);
  });

  it.each(WIDGET_REGISTRY)('$selector can be added at its default size', widget => {
    expect(widget.defaultWidth).toBeGreaterThanOrEqual(widget.minWidth);
    expect(widget.defaultHeight).toBeGreaterThanOrEqual(widget.minHeight);
  });
});
