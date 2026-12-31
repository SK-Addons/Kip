import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import { WidgetService } from './widget.service';
import { IdleLoaderService, LoadOrder } from '../platform/idle-loader.service';
import { PluginConfigClientService } from '../plugin/plugin-config-client.service';
import { AuthenticationService } from '../session/authentication.service';
import { Component, signal } from '@angular/core';
import { WIDGET_DEFINITIONS, type WidgetDefinition } from './widget-definition';

@Component({ selector: 'widget-plain', template: '' })
class PlainWidgetComponent {}

const PLAIN: WidgetDefinition = {
  selector: 'widget-plain', name: 'Plain', description: '', icon: '', category: 'Core',
  config: { DEFAULT_CONFIG: { title: 'Plain' } }, load: async () => PlainWidgetComponent
};
const DEFINITIONS: WidgetDefinition[] = [
  PLAIN,
  { ...PLAIN, selector: 'group-widget', load: undefined },
  { ...PLAIN, selector: 'widget-racer', requiredPlugins: ['signalk-racer'] },
  { ...PLAIN, selector: 'widget-anchor', requiredPlugins: ['anchoralarm'] },
  { ...PLAIN, selector: 'widget-mixed', requiredPlugins: ['a'], anyOfPlugins: ['b', 'c'] },
  {
    ...PLAIN, selector: 'widget-speed', config: {
      DEFAULT_CONFIG: { title: 'Speed', paths: { speed: { path: null, source: 'default', sampleTime: 500 } } },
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

    it('asks an administrator to turn on a plugin that is installed but off, before the widget can be chosen', async () => {
      const needing = await listFor(true);
      expect(needing('signalk-racer').length).toBeGreaterThan(0);
      expect(needing('signalk-racer')[0]).toMatchObject({
        isDependencyValid: false, verdict: { text: 'Turn on signalk-racer to add this widget.', kind: 'action' }
      });
      expect(needing('signalk-racer')[0].pluginsStatus[0]).toEqual({ name: 'signalk-racer', required: true, state: 'off' });
    });

    it('greys it for anyone else, saying an admin must enable the plugin', async () => {
      const needing = await listFor(false);
      expect(needing('signalk-racer').every(widget => !widget.isDependencyValid)).toBe(true);
      expect(needing('signalk-racer')[0].verdict).toEqual({ text: 'An admin must turn on signalk-racer.', kind: 'locked' });
    });

    it('greys a widget whose plugin is missing, saying who must install it', async () => {
      expect((await listFor(false))('anchoralarm')[0]).toMatchObject({
        isDependencyValid: false, verdict: { text: 'An admin must install anchoralarm.', kind: 'locked' }
      });
      expect((await listFor(true))('anchoralarm')[0]).toMatchObject({
        isDependencyValid: false, verdict: { text: 'Install anchoralarm to add this widget.', kind: 'action' }
      });
    });
  });

  describe('the verdict of a widget that cannot be chosen', () => {
    const verdictFor = async (admin: boolean, states: Map<string, boolean> | null, selector: string) => {
      Object.defineProperty(TestBed.inject(AuthenticationService), 'isAdmin', { value: signal(admin), configurable: true });
      vi.spyOn(TestBed.inject(PluginConfigClientService), 'getPluginStates').mockResolvedValue(states);
      return (await service.getKipWidgetsWithStatus()).find(widget => widget.selector === selector)?.verdict;
    };

    it('names every step, any-of plugins included', async () => {
      const verdict = await verdictFor(false, new Map([['a', false]]), 'widget-mixed');

      expect(verdict).toEqual({ text: 'An admin must turn on a, then install one of b, c.', kind: 'locked' });
    });

    it('says the plugins could not be read, instead of asking to install them', async () => {
      const verdict = await verdictFor(true, null, 'widget-anchor');

      expect(verdict).toEqual({ text: 'The server\'s plugins could not be read. Try again later.', kind: 'unknown' });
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

  it('preloads each widget once, before it is shown, and leaves out those without a component', async () => {
    const load = vi.spyOn(PLAIN, 'load');

    service.preload(['widget-plain', 'group-widget', 'widget-plain', 'widget-does-not-exist']);
    await expect(service.getComponentType('widget-plain')).resolves.toBe(PlainWidgetComponent);

    expect(load).toHaveBeenCalledOnce();
    load.mockRestore();
  });

  it('loads every widget not loaded yet once KIP is idle, those of the dashboards first', async () => {
    const idle = vi.spyOn(TestBed.inject(IdleLoaderService), 'load').mockResolvedValue();
    await service.getComponentType('widget-plain');

    service.preloadAllWhenIdle(['widget-speed', 'group-widget']);

    expect(idle.mock.calls.map(([, order]) => order)).toEqual([LoadOrder.Rest, LoadOrder.Rest, LoadOrder.Rest, LoadOrder.Dashboards]);
  });

  it('tells the idle loader when a widget cannot be loaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const idle = vi.spyOn(TestBed.inject(IdleLoaderService), 'load').mockResolvedValue();
    vi.spyOn(PLAIN, 'load').mockRejectedValueOnce(new Error('offline'));

    service.preloadAllWhenIdle([]);

    await expect(idle.mock.calls[0][0]()).rejects.toThrow('widget-plain');
    vi.restoreAllMocks();
  });

  it('has no component for the group, which the dashboard grid creates', async () => {
    await expect(service.getComponentType('group-widget')).resolves.toBeUndefined();
  });

  it('gives the config a widget follows: its saved config over the defaults, each path described by the widget', () => {
    const config = service.followedConfig('widget-speed', { paths: { speed: { path: 'self.navigation.speedThroughWater', source: 'default', sampleTime: 500 } } });

    expect(config).toEqual({
      title: 'Speed',
      paths: { speed: { path: 'self.navigation.speedThroughWater', source: 'default', sampleTime: 500, description: 'Speed', pathType: 'number', isPathConfigurable: true } }
    });
  });
});
