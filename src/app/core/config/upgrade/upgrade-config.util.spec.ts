import { describe, expect, it } from 'vitest';
import type { IConfig } from '../../interfaces/app-settings.interfaces';
import { DEFAULT_SETTINGS, settingsOf } from '../config-settings';
import { deviceSettingsOf, upgradeConfig } from './upgrade-config.util';

const widget = (id: string, grid: Record<string, unknown>, config: Record<string, unknown> = {}) => ({
  id, selector: 'widget-numeric', ...grid, input: { widgetProperties: { uuid: id, type: 'widget-numeric', config } }
});

const version11 = (widgets: unknown[], app: Record<string, unknown> = {}) => ({
  app: { configVersion: 11, ...app },
  theme: { themeName: '' },
  dashboards: [{ id: 'd-0', name: 'Main', configuration: widgets }]
}) as unknown as IConfig;

const upgraded = (config: IConfig) => {
  const { app, dashboards } = upgradeConfig(config);
  return { app: app as unknown as Record<string, unknown>, widgets: dashboards[0].configuration as unknown as Record<string, never>[] };
};

describe('upgradeConfig', () => {
  it('takes version 11 to the current version, and leaves the original as it is', () => {
    const config = version11([widget('w-1', { x: 1, y: 0, w: 3, h: 4 })]);
    const original = structuredClone(config);

    const { app, widgets } = upgraded(config);

    expect(app).toMatchObject({ configVersion: 13, splitShellEnabled: false, splitShellSide: 'left', splitShellWidth: 0.2 });
    expect(widgets).toEqual([{
      id: 'w-1', x: 2, y: 0, w: 6, h: 8, component: 'widget-host2',
      props: { widgetProperties: { uuid: 'w-1', type: 'widget-numeric', config: {} } }
    }]);
    expect(config).toEqual(original);
  });

  it('gives a widget saved without width or height twice its minimum, or twice 1', () => {
    const { widgets } = upgraded(version11([widget('min', { x: 0, y: 0, minW: 2, minH: 3 }), widget('one', { x: 0, y: 0 })]));

    expect(widgets.map(({ w, h }) => [w, h])).toEqual([[4, 6], [2, 2]]);
  });

  it('puts a dataset of the user in the chart that shows it', () => {
    const dataset = { uuid: 'ds-1', path: 'self.navigation.speedOverGround', pathSource: 'default', period: 10, timeScaleFormat: 'minute' };
    const { app, widgets } = upgraded(version11(
      [widget('chart', { w: 1, h: 1 }, { datasetUUID: 'ds-1' })],
      { dataSets: [dataset, { ...dataset, uuid: 'w-1', editable: false }] }
    ));

    expect(widgets[0]['props']['widgetProperties']['config']).toEqual({
      datachartPath: 'self.navigation.speedOverGround', datachartSource: 'default', period: 10, timeScale: 'minute'
    });
    expect((app['dataSets'] as { uuid: string }[]).map(({ uuid }) => uuid)).toEqual(['w-1']);
  });

  it('renames the needle option of the gauges', () => {
    const { widgets } = upgraded(version11([widget('gauge', { w: 1, h: 1 }, { gauge: { type: 'ngLinear', useNeedle: true } })]));

    expect(widgets[0]['props']['widgetProperties']['config']['gauge']).toEqual({ type: 'ngLinear', enableNeedle: true });
  });

  it('turns the Label\'s background off into its checkbox, on when the background shows', () => {
    const { widgets } = upgraded(version11([widget('on', { w: 1, h: 1 }, { noBgColor: false }), widget('off', { w: 1, h: 1 }, { noBgColor: true })]));

    expect(widgets.map(w => w['props']['widgetProperties']['config'])).toEqual([{ showBgColor: true }, { showBgColor: false }]);
  });

  it('keeps what a Data Chart draws: its value, with its moving average when it was on', () => {
    const chart = (id: string, config: Record<string, unknown>) => {
      const { input, ...rest } = widget(id, { w: 1, h: 1 }, config);
      return { ...rest, input: { widgetProperties: { ...input.widgetProperties, type: 'widget-data-chart' } } };
    };
    const { widgets } = upgraded(version11([chart('both', { showAverageData: true }), chart('value', { showAverageData: false })]));

    expect(widgets.map(w => w['props']['widgetProperties']['config'])).toEqual([{ series: 'both' }, { series: 'value' }]);
  });

  it('gives a latitude or a longitude in the degrees of an angle those of a position, and leaves the other units', () => {
    const latitude = 'self.navigation.racing.startLinePort.latitude';
    const pathOf = (path: string, convertUnitTo?: string) => ({ paths: { numericPath: { path, source: 'default', ...(convertUnitTo !== undefined && { convertUnitTo }) } } });
    const unitsOf = (...configs: Record<string, unknown>[]) => upgraded(version11(configs.map((config, i) => widget(`w-${i}`, { w: 1, h: 1 }, config)))).widgets
      .map(w => w['props']['widgetProperties']['config'] as { convertUnitTo?: string; paths?: { numericPath: { convertUnitTo?: string } } })
      .map(config => config.paths ? config.paths.numericPath.convertUnitTo : config.convertUnitTo);

    expect(unitsOf(pathOf(latitude, 'deg'), pathOf('self.navigation.position.longitude', 'rad'), { datachartPath: latitude, convertUnitTo: 'deg' })).toEqual(['pdeg', 'pdeg', 'pdeg']);
    expect(unitsOf(pathOf(latitude, 'latitudeMin'), pathOf('self.navigation.headingTrue', 'deg'), pathOf('self.navigation.headingTrue'), { datachartPath: 'self.a.speed', convertUnitTo: 'knots' }))
      .toEqual(['latitudeMin', 'deg', undefined, 'knots']);
    expect(unitsOf(pathOf('self.entertainment.volume', ' '))).toEqual(['unitless']);
  });

  it('leaves empty the corners of Windsteer whose wind speed was off', () => {
    const steer = (id: string, config: Record<string, unknown>) => {
      const saved = widget(id, { w: 1, h: 1 }, config);
      saved.input.widgetProperties.type = 'widget-wind-steer';
      return saved;
    };
    const { widgets } = upgraded(version11([steer('on', { awsEnable: true, twsEnable: true }), steer('off', { awsEnable: true, twsEnable: false })]));

    expect(widgets.map(w => w['props']['widgetProperties']['config'])).toEqual([{}, { corners: { topRight: { readout: 'none' } } }]);
  });

  it('leaves empty the corner of Racesteer whose true wind speed was off', () => {
    const saved = widget('race', { w: 1, h: 1 }, { awsEnable: true, twsEnable: false });
    saved.input.widgetProperties.type = 'widget-racesteer';

    expect(upgraded(version11([saved])).widgets[0]['props']['widgetProperties']['config']).toEqual({ corners: { topLeft: { readout: 'none' } } });
  });

  it('calls the width of a gauge\'s bands zoneWidth, and where its scale starts startPosition', () => {
    const gauge = { type: 'ngRadial', highlightsWidth: 8, barStartPosition: 'right' };
    const { widgets } = upgraded(version11([widget('gauge', { w: 1, h: 1 }, { gauge })]));

    expect(widgets[0]['props']['widgetProperties']['config']['gauge']).toEqual({ type: 'ngRadial', zoneWidth: 8, startPosition: 'right' });
  });

  it('calls the name of a widget its title, and its switch Show Title, in a group too', () => {
    const group = { id: 'g', x: 0, y: 0, selector: 'widget-host2', input: { widgetProperties: { uuid: 'g', type: 'group-widget', config: { displayName: 'Engine', showLabel: false } } },
      subGridOpts: { children: [widget('child', { x: 0, y: 0 }, { displayName: 'Oil', showLabel: true })] } };
    const { widgets } = upgraded({ app: { configVersion: 12 }, theme: {}, dashboards: [{ id: 'd', configuration: [group] }] } as unknown as IConfig);

    expect(widgets[0]['props']['widgetProperties']['config']).toEqual({ title: 'Engine', showTitle: false });
    expect(widgets[0]['subGridOpts']['children'][0]['props']['widgetProperties']['config']).toEqual({ title: 'Oil', showTitle: true });
  });

  it('puts the path of each control of a panel in the control, in a group too', () => {
    const panel = (type: string, config: object) => ({ id: type, w: 1, h: 1, selector: 'widget-host2', input: { widgetProperties: { uuid: type, type, config } } });
    const path = (pathID: string, value: string | null) => ({ pathID, path: value, source: 'n2k.1', sampleTime: '500', pathType: 'boolean', supportsPut: true });
    const config = {
      app: { configVersion: 12 }, theme: {},
      dashboards: [{ id: 'd', configuration: [
        panel('widget-boolean-switch', {
          displayName: 'Cabin', zonesOnlyPaths: false,
          multiChildCtrls: [
            { ctrlLabel: 'Pump', type: '2', pathID: 'b', color: 'blue', isNumeric: true, value: null },
            { ctrlLabel: 'Light', type: '3', pathID: 'a', color: 'green', isNumeric: false }
          ],
          paths: [path('a', 'self.light.state'), path('b', 'self.pump.state')]
        }),
        { id: 'group', component: 'group-widget', subGridOpts: { children: [
          panel('widget-zones-state-panel', { zonesOnlyPaths: true, multiChildCtrls: [{ ctrlLabel: 'Oil', type: '4', pathID: 'z', color: 'blue' }], paths: [path('z', 'self.oil')] })
        ] } }
      ] }]
    } as unknown as IConfig;

    const { widgets } = upgraded(config);

    expect(widgets[0]['props']['widgetProperties']['config']).toEqual({
      title: 'Cabin',
      controls: [
        { id: 'b', label: 'Pump', type: 'push', color: 'blue', numeric: true, path: { path: 'self.pump.state', source: 'n2k.1', sampleTime: 500 } },
        { id: 'a', label: 'Light', type: 'indicator', color: 'green', numeric: false, path: { path: 'self.light.state', source: 'n2k.1', sampleTime: 500 } }
      ]
    });
    expect(widgets[1]['subGridOpts']['children'][0]['props']['widgetProperties']['config']).toEqual({
      controls: [{ id: 'z', label: 'Oil', color: 'blue', path: { path: 'self.oil', source: 'n2k.1', sampleTime: 500 } }]
    });
  });
});

describe('the notification settings of KIP 4', () => {
  /** As KIP 4 saves them, with what the user changed. */
  const upgradedFrom = (sound: Record<string, boolean>, disableNotifications = false, configVersion = 12) => {
    const config = version11([], {
      configVersion,
      notificationConfig: {
        disableNotifications, menuGrouping: true, security: { disableSecurity: true },
        devices: { disableDevices: false, showNormalState: true, showNominalState: true },
        sound: { disableSound: false, muteNormal: true, muteNominal: true, muteWarn: true, muteAlert: false, muteAlarm: false, muteEmergency: false, ...sound }
      }
    });
    const { app, theme } = upgradeConfig(config);
    return { saved: app!.notificationConfig, read: settingsOf(app, theme).notificationConfig };
  };

  it.each([11, 12])('keeps what each level was, and leaves out what KIP 5 has no more, from version %s', configVersion => {
    expect(upgradedFrom({}, false, configVersion).saved).toEqual({
      disableNotifications: false, disableEmergencies: false, sound: { muteWarn: true, muteAlert: false, muteAlarm: false, muteEmergency: false }
    });
  });

  it('drops the normal and nominal notifications the user had turned on: KIP 5 has no option for them', () => {
    const { saved, read } = upgradedFrom({ muteNormal: false, muteNominal: false });
    for (const config of [saved, read]) {
      expect(config).not.toHaveProperty('devices');
      expect(config.sound).not.toHaveProperty('muteNormal');
      expect(config.sound).not.toHaveProperty('muteNominal');
    }
  });

  it('turns all the sounds off into the mutes of each, but for the emergencies: they sound', () => {
    expect(upgradedFrom({ disableSound: true }).read).toEqual({
      disableNotifications: false, disableEmergencies: false,
      sound: { muteApp: true, muteAlert: true, muteWarn: true, muteAlarm: true, muteEmergency: false }
    });
  });

  it.each([11, 12])('makes the emergencies show and sound, even when they were muted, from version %s', configVersion => {
    for (const disableSound of [true, false]) {
      expect(upgradedFrom({ disableSound, muteEmergency: true }, true, configVersion).read).toMatchObject({ disableEmergencies: false, sound: { muteEmergency: false } });
    }
    expect(upgradedFrom({ muteEmergency: true }, false, configVersion).read.sound).toMatchObject({ muteAlarm: false, muteApp: false });
  });

  it('keeps the notifications disabled, and enables the emergencies', () => {
    expect(upgradedFrom({}, true).read).toMatchObject({ disableNotifications: true, disableEmergencies: false });
  });

  it.each([[undefined], [null], ['none'], [{}], [{ sound: null }]])('takes a configuration whose notification settings are %j', notificationConfig => {
    const { app, theme } = upgradeConfig(version11([], { configVersion: 12, notificationConfig }));
    expect(settingsOf(app, theme).notificationConfig).toEqual(DEFAULT_SETTINGS.notificationConfig);
  });
});

describe('the device settings KIP 4 kept for its user (D20)', () => {
  const kip4 = (app: object) => ({ app: { configVersion: 12, ...app }, theme: null, dashboards: [] }) as unknown as IConfig;

  it('leaves them out of the upgraded configuration', () => {
    const upgraded = upgradeConfig(kip4({ instanceName: 'Helm', isRemoteControl: true }));

    expect(upgraded.app).not.toHaveProperty('instanceName');
    expect(upgraded.app).not.toHaveProperty('isRemoteControl');
  });

  it('gives them to the device that upgrades', () => {
    expect(deviceSettingsOf(kip4({ instanceName: ' Helm ', isRemoteControl: true }))).toEqual({ deviceName: 'Helm', remoteControl: true });
    expect(deviceSettingsOf(kip4({ instanceName: 'Mast' }))).toEqual({ deviceName: 'Mast', remoteControl: false });
  });

  it('gives nothing when the configuration had no name', () => {
    expect(deviceSettingsOf(kip4({ instanceName: '', isRemoteControl: true }))).toBeNull();
    expect(deviceSettingsOf(kip4({}))).toBeNull();
  });
});
