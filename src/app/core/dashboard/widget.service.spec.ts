import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import { WidgetService } from './widget.service';
import { PluginConfigClientService } from '../plugin/plugin-config-client.service';
import { AuthenticationService } from '../session/authentication.service';
import { signal } from '@angular/core';

describe('WidgetService', () => {
  let service: WidgetService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(WidgetService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('registers new electrical family widgets in definitions', () => {
    const selectors = service.kipWidgets.map(widget => widget.selector);

    expect(selectors).toContain('widget-charger');
    expect(selectors).toContain('widget-inverter');
    expect(selectors).toContain('widget-ac');
    expect(selectors).toContain('widget-engine');
    expect(selectors).toContain('widget-tanks');
    // The Alternator definition is still commented out in widget.service.ts.
    expect(selectors).not.toContain('widget-alternator');
  });

  describe('D16 plugins needed by a widget, from the list every session may read', () => {
    const listFor = async (admin: boolean) => {
      Object.defineProperty(TestBed.inject(AuthenticationService), 'isAdmin', { value: signal(admin), configurable: true });
      vi.spyOn(TestBed.inject(PluginConfigClientService), 'getPluginStates').mockResolvedValue(new Map([['signalk-racer', false]]));
      const widgets = await service.getKipWidgetsWithStatus();
      return (plugin: string) => widgets.filter(widget => widget.requiredPlugins?.length === 1 && widget.requiredPlugins[0] === plugin);
    };

    it('lets an administrator choose a widget whose plugin is installed but disabled (adding it offers to enable it)', async () => {
      const needing = await listFor(true);
      expect(needing('signalk-racer').length).toBeGreaterThan(0);
      expect(needing('signalk-racer').every(widget => widget.isDependencyValid && widget.dependencyHint === null)).toBe(true);
      expect(needing('signalk-racer')[0].pluginsStatus[0]).toMatchObject({ name: 'signalk-racer', disabled: true });
    });

    it('greys it for anyone else, saying an admin must enable the plugin', async () => {
      const needing = await listFor(false);
      expect(needing('signalk-racer').every(widget => !widget.isDependencyValid && widget.dependencyHint === 'an admin must enable it')).toBe(true);
    });

    it('greys a widget whose plugin is missing, saying an admin must install it (none for an administrator)', async () => {
      expect((await listFor(false))('anchoralarm').every(widget => !widget.isDependencyValid && widget.dependencyHint === 'an admin must install it')).toBe(true);
      expect((await listFor(true))('anchoralarm').every(widget => !widget.isDependencyValid && widget.dependencyHint === null)).toBe(true);
    });
  });

  it('offers the group widget in the widget list', () => {
    const group = service.kipWidgets.find(widget => widget.selector === 'group-widget');

    expect(group).toMatchObject({ category: 'Core', requiredPlugins: [] });
  });

  it('lazily resolves a component type as a promise and dedupes concurrent lookups', async () => {
    const p1 = service.getComponentType('widget-text');
    const p2 = service.getComponentType('widget-text');
    expect(p1).toBeInstanceOf(Promise);
    expect(p1).toBe(p2); // same in-flight promise reused (single import())

    const type = await p1;
    expect(type).toBeTruthy();
  });

  it('resolves undefined for an unknown selector without attempting an import', async () => {
    await expect(service.getComponentType('widget-does-not-exist')).resolves.toBeUndefined();
  });

  it('exposes DEFAULT_CONFIG only after the component has been loaded', async () => {
    // Not fetched yet: config-only consumers get undefined and fall back to saved config.
    expect(service.getDefaultConfig('widget-text')).toBeUndefined();

    await service.getComponentType('widget-text');

    // Once the chunk has loaded, the static DEFAULT_CONFIG is cached for synchronous reads.
    expect(service.getDefaultConfig('widget-text')).toBeDefined();
  });
});
