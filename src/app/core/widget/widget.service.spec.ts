import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import { WidgetService } from './widget.service';
import { PluginConfigClientService } from '../plugin/plugin-config-client.service';
import { AuthenticationService } from '../session/authentication.service';
import { Component, signal } from '@angular/core';
import { WIDGET_DEFINITIONS, type WidgetDefinition } from './widget-definition';

@Component({ selector: 'widget-plain', template: '' })
class PlainWidgetComponent {}

const PLAIN: WidgetDefinition = {
  selector: 'widget-plain', name: 'Plain', description: '', icon: '', category: 'Core',
  config: { DEFAULT_CONFIG: { displayName: 'Plain' } }, load: async () => PlainWidgetComponent
};
const DEFINITIONS: WidgetDefinition[] = [
  PLAIN,
  { ...PLAIN, selector: 'group-widget', load: undefined },
  { ...PLAIN, selector: 'widget-racer', requiredPlugins: ['signalk-racer'] },
  { ...PLAIN, selector: 'widget-anchor', requiredPlugins: ['anchoralarm'] },
  {
    ...PLAIN, selector: 'widget-speed', config: {
      DEFAULT_CONFIG: { displayName: 'Speed', paths: { speed: { path: null, source: 'default', sampleTime: 500 } } },
      PATHS: { speed: { description: 'Speed', pathType: 'number' } }
    }
  }
];

describe('WidgetService', () => {
  let service: WidgetService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [{ provide: WIDGET_DEFINITIONS, useValue: DEFINITIONS }] });
    service = TestBed.inject(WidgetService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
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

  it('lazily resolves a component type as a promise and dedupes concurrent lookups', async () => {
    const p1 = service.getComponentType('widget-plain');
    const p2 = service.getComponentType('widget-plain');
    expect(p1).toBeInstanceOf(Promise);
    expect(p1).toBe(p2); // same in-flight promise reused (single import())

    const type = await p1;
    expect(type).toBe(PlainWidgetComponent);
  });

  it('resolves undefined for an unknown selector without attempting an import', async () => {
    await expect(service.getComponentType('widget-does-not-exist')).resolves.toBeUndefined();
  });

  it('tries again after a load that failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const load = vi.spyOn(PLAIN, 'load').mockRejectedValueOnce(new Error('offline'));

    await expect(service.getComponentType('widget-plain')).resolves.toBeUndefined();
    await expect(service.getComponentType('widget-plain')).resolves.toBe(PlainWidgetComponent);
    load.mockRestore();
  });

  it('has no component for the group, which the dashboard grid creates', async () => {
    await expect(service.getComponentType('group-widget')).resolves.toBeUndefined();
  });

  it('gives the config a widget follows: its saved config over the defaults, each path described by the widget', () => {
    const config = service.followedConfig('widget-speed', { paths: { speed: { path: 'self.navigation.speedThroughWater', source: 'default', sampleTime: 500 } } });

    expect(config).toEqual({
      displayName: 'Speed',
      paths: { speed: { path: 'self.navigation.speedThroughWater', source: 'default', sampleTime: 500, description: 'Speed', pathType: 'number', isPathConfigurable: true } }
    });
  });
});
