import { reflectComponentType, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { get } from 'lodash-es';
import { WidgetDataDirective } from '../core/widget/widget-data.directive';
import { WidgetRuntimeDirective } from '../core/widget/widget-runtime.directive';
import { flatOptions, listOptions } from '../core/widget/widget-options';
import { WIDGET_REGISTRY } from './widget-registry';

/** A theme with the same colour for every role. */
const THEME = new Proxy({}, { get: () => '#888888' });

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

  it.each(WIDGET_REGISTRY)('$selector has an icon that scales and follows the theme', widget => {
    const svg = new DOMParser().parseFromString(widget.icon, 'image/svg+xml').documentElement;

    expect(svg.tagName).toBe('svg');
    expect(svg.hasAttribute('viewBox')).toBe(true);
    expect(widget.icon).toContain('currentColor');
  });

  it.each(WIDGET_REGISTRY.filter(widget => widget.load))('$selector shows with its default config, before any data', async widget => {
    const component = await widget.load!();
    TestBed.configureTestingModule({
      imports: [component],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options: signal(widget.defaultConfig) } },
        { provide: WidgetDataDirective, useValue: { observe: () => undefined, observeDataset: () => undefined, metaOf: () => signal(null) } }
      ]
    });
    const fixture = TestBed.createComponent(component);
    fixture.componentRef.setInput('id', 'test-id');
    fixture.componentRef.setInput('type', widget.selector);
    fixture.componentRef.setInput('theme', THEME);

    expect(() => fixture.detectChanges()).not.toThrow();
  });

  it.each(WIDGET_REGISTRY)('$selector can be added at its default size', widget => {
    expect(widget.defaultWidth).toBeGreaterThanOrEqual(widget.minWidth);
    expect(widget.defaultHeight).toBeGreaterThanOrEqual(widget.minHeight);
  });
});
