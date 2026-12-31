import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { reflectComponentType, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { get } from 'lodash-es';
import { WidgetDataDirective } from '../widget-kit/runtime/widget-data.directive';
import { WidgetRuntimeDirective } from '../widget-kit/runtime/widget-runtime.directive';
import { listOptions, optionKeys, SHARED_SECTIONS, STANDARD_KEYS, type WidgetOptions } from '../core/widget/widget-options';
import { WIDGET_SIZE, widgetSize } from '../core/widget/widget-definition';
import { resolvedConfig } from '../core/widget/widget-paths';
import { NO_READING } from '../widget-kit/runtime/widget-reading';
import { WIDGET_REGISTRY } from './widget-registry';

/** A theme with the same colour for every role. */
const THEME = new Proxy({}, { get: () => '#888888' });

/** The folders of the widgets left out of the registry on purpose, such as one still being built. */
const NOT_REGISTERED: string[] = [];

describe('WIDGET_REGISTRY', () => {
  it('has every widget that has a folder', () => {
    const widgets = join(cwd(), 'src/app/widgets');
    const registry = readFileSync(join(widgets, 'widget-registry.ts'), 'utf-8');
    const missing = readdirSync(widgets, { recursive: true, encoding: 'utf-8' })
      .filter(file => file.endsWith('.definition.ts'))
      .map(file => file.replaceAll('\\', '/').replace(/\.ts$/, ''))
      .filter(file => !registry.includes(`'./${file}'`) && !NOT_REGISTERED.includes(file.split('/')[0]));

    expect(missing, 'Add these widgets to widget-registry.ts, or their folder to NOT_REGISTERED in this file').toEqual([]);
  });

  it('lists each widget once', () => {
    const selectors = WIDGET_REGISTRY.map(widget => widget.selector);

    expect(selectors.length).toBeGreaterThan(0);
    expect(new Set(selectors).size).toBe(selectors.length);
  });

  it.each(WIDGET_REGISTRY.filter(widget => widget.load))('$selector loads the component of its selector', async widget => {
    const component = await widget.load!();

    expect(reflectComponentType(component)?.selector).toBe(widget.selector);
  });

  it.each(WIDGET_REGISTRY.filter(widget => widget.config.OPTIONS))('$selector has a default value for each of its options', widget => {
    const { DEFAULT_CONFIG, OPTIONS } = widget.config;
    const lists = listOptions(OPTIONS!);
    const missing = [
      ...optionKeys(OPTIONS!).filter(key => get(DEFAULT_CONFIG, key) === undefined),
      ...lists.flatMap(list => list.options.map(option => option.key).filter(key => get(list.newItem, key) === undefined))
    ];

    expect(missing).toEqual([]);
  });

  it.each(WIDGET_REGISTRY.filter(widget => widget.config.OPTIONS))('$selector names none of its own sections as a shared one, which KIP places', widget => {
    const titles = (options: WidgetOptions): string[] => options.flatMap(item =>
      item.kind === 'group' ? [item.label ?? ''] : item.kind === 'tab' ? titles(item.options) : []);
    const shared: string[] = Object.values(SHARED_SECTIONS);

    expect(titles(widget.config.OPTIONS!).filter(title => shared.includes(title))).toEqual([]);
  });

  it.each(WIDGET_REGISTRY.filter(widget => !widget.config.OPTIONS))('$selector declares no options, and has nothing else to set', widget => {
    const others = Object.keys(widget.config.DEFAULT_CONFIG)
      .filter(key => !(STANDARD_KEYS as readonly string[]).includes(key) && key !== 'paths');

    expect(others).toEqual([]);
  });

  it.each(WIDGET_REGISTRY)('$selector describes each path in PATHS, and saves only what the user sets of it', widget => {
    const { DEFAULT_CONFIG, PATHS = {} } = widget.config;
    const defaults = DEFAULT_CONFIG.paths ?? {};
    const userPaths = Object.keys(PATHS).filter(key => PATHS[key].path === undefined);

    expect(Object.keys(defaults).sort()).toEqual(userPaths.sort());
    expect(Object.values(defaults).flatMap(path => Object.keys(path)).filter(key => !['path', 'source', 'sampleTime', 'convertUnitTo'].includes(key))).toEqual([]);
    expect(Object.entries(PATHS).filter(([, path]) => path.path !== undefined && (path.source === undefined || path.sampleTime === undefined))).toEqual([]);
  });

  it.each(WIDGET_REGISTRY.filter(widget => widget.load))('$selector shows with its default config, before any data', async widget => {
    const component = await widget.load!();
    TestBed.configureTestingModule({
      imports: [component],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options: signal(resolvedConfig(widget.config, undefined)) } },
        { provide: WidgetDataDirective, useValue: { observe: () => undefined, observeDataset: () => undefined, metaOf: () => signal(null), reading: () => signal(NO_READING), chartedZones: () => signal(NO_READING.zones) } }
      ]
    });
    const fixture = TestBed.createComponent(component);
    fixture.componentRef.setInput('id', 'test-id');
    fixture.componentRef.setInput('type', widget.selector);
    fixture.componentRef.setInput('theme', THEME);

    expect(() => fixture.detectChanges()).not.toThrow();
  });

  it.each(WIDGET_REGISTRY)('$selector gives no size under its smallest one', widget => {
    const { minWidth, minHeight } = widgetSize(widget);

    expect(widget.defaultWidth ?? minWidth).toBeGreaterThanOrEqual(minWidth);
    expect(widget.defaultHeight ?? minHeight).toBeGreaterThanOrEqual(minHeight);
  });

  it.each(WIDGET_REGISTRY)('$selector writes only the sizes that differ from the standard one', widget => {
    const written = Object.entries(WIDGET_SIZE).filter(([key, standard]) => widget[key as keyof typeof WIDGET_SIZE] === standard);

    expect(written).toEqual([]);
  });
});
