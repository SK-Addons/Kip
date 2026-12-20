/*
 * Builders for the KIP localStorage bundle that puts the app in anonymous,
 * local-config mode pointed at our mock Signal K server. Shapes are taken
 * verbatim from src/default-config/* and the widget registry (app configVersion 13).
 */
export const SELF_URN = 'vessels.urn:mrn:signalk:uuid:11111111-1111-4111-8111-111111111111';

const DEFAULT_UNITS = {
  Unitless: 'unitless', Speed: 'knots', Flow: 'l/h', Temperature: 'celsius', Length: 'm',
  Volume: 'liter', Current: 'A', Potential: 'V', Charge: 'C', Power: 'W', Energy: 'J',
  Pressure: 'mmHg', 'Fuel Distance': 'nm/l', 'Energy Distance': 'nm/kWh', Density: 'kg/m3',
  Time: 'Hours', 'Angular Velocity': 'deg/min', Angle: 'deg', Frequency: 'Hz', Ratio: 'ratio',
  Resistance: 'ohm',
};

const DEFAULT_NOTIF = {
  disableNotifications: false, menuGrouping: true,
  security: { disableSecurity: true },
  devices: { disableDevices: false, showNormalState: false, showNominalState: false },
  sound: { disableSound: false, muteNormal: true, muteNominal: true, muteWarn: true,
    muteAlert: false, muteAlarm: false, muteEmergency: false },
};

export function appConfig(extra = {}) {
  return {
    configVersion: 13, autoNightMode: false, redNightMode: false, nightModeBrightness: 0.27,
    isRemoteControl: false, instanceName: '', dataSets: [], unitDefaults: DEFAULT_UNITS,
    notificationConfig: DEFAULT_NOTIF, splitShellEnabled: false, splitShellSide: 'left',
    splitShellSwipeDisabled: false, splitShellWidth: 0.5, ...extra,
  };
}

export function connectionConfig(subscribeAll = false) {
  return {
    configVersion: 12, kipUUID: '00000000-0000-4000-8000-000000000001',
    signalKUrl: '__ORIGIN__', // replaced with the served origin at inject time
    proxyEnabled: false, signalKSubscribeAll: subscribeAll, useDeviceToken: false,
    loginName: null, loginPassword: null, useSharedConfig: false, sharedConfigName: 'default',
  };
}

export const themeConfig = { themeName: '' };

// --- widget factories (gridstack node wrapping widget-host2 + widgetProperties) ---
let seq = 0;
const uid = (p) => `${p}-0000-0000-0000-${String(++seq).padStart(12, '0')}`;

function node(w, h, x, y, widgetProperties) {
  const id = widgetProperties.uuid;
  return { x, y, w, h, id, component: 'widget-host2', props: { widgetProperties } };
}

export function numericWidget({ path = 'self.navigation.speedOverGround', unit = 'knots', sampleTime = 500, miniChart = false, w = 4, h = 6 } = {}) {
  const uuid = uid('num');
  return (x, y) => node(w, h, x, y, {
    type: 'widget-numeric', uuid,
    config: {
      displayName: 'N', filterSelfPaths: true,
      paths: { numericPath: { description: 'Numeric Data', path, source: 'default', pathType: 'number', isPathConfigurable: true, convertUnitTo: unit, sampleTime } },
      numDecimal: 1, showMiniChart: miniChart, color: 'blue', ignoreZones: false,
    },
  });
}

export function radialGaugeWidget({ path = 'self.navigation.speedOverGround', unit = 'knots', sampleTime = 500 } = {}) {
  const uuid = uid('rad');
  return (x, y) => node(4, 6, x, y, {
    type: 'widget-gauge-ng-radial', uuid,
    config: {
      displayName: 'G', filterSelfPaths: true,
      paths: { gaugePath: { description: 'Gauge', path, source: 'default', pathType: 'number', isPathConfigurable: true, convertUnitTo: unit, sampleTime } },
      gauge: { type: 'ngRadial', subType: 'measuring' }, minValue: 0, maxValue: 30, numInt: 2, numDecimal: 1,
      color: 'blue',
    },
  });
}

export function aisRadarWidget({ w = 24, h = 24 } = {}) {
  const uuid = uid('ais');
  return (x, y) => node(w, h, x, y, {
    type: 'widget-ais-radar', uuid,
    config: {
      filterSelfPaths: false, color: 'grey',
      ais: {
        filters: { anchoredMoored: false, noCollisionRisk: false, allAton: false, allButSar: false, allVessels: false, vesselTypes: [] },
        viewMode: 'course-up', rangeRings: [1, 3, 6, 12, 24, 48], rangeIndex: '3',
        showCogVectors: true, cogVectorsMinutes: 10, showLostTargets: true, showUnconfirmedTargets: true, showSelf: true,
      },
    },
  });
}

/** Lay out widget factories in a grid and wrap them in one dashboard. */
export function buildDashboards(factories, cols = 24) {
  let x = 0, y = 0, rowH = 0;
  const configuration = factories.map((make) => {
    const probe = make(0, 0);
    const w = probe.w, h = probe.h;
    if (x + w > cols) { x = 0; y += rowH; rowH = 0; }
    const n = make(x, y);
    x += w; rowH = Math.max(rowH, h);
    return n;
  });
  return [{ id: uid('dash'), name: 'Perf', icon: 'dashboard-dashboard', collapseSplitShell: false, configuration }];
}

/**
 * The saved datasets of the Numeric mini-charts on these dashboards, as KIP persists them: they
 * start with the app, whichever dashboard is shown.
 */
export function miniChartDataSets(dashboards) {
  return dashboards.flatMap((dash) => dash.configuration)
    .filter((n) => n.props?.widgetProperties?.type === 'widget-numeric' && n.props.widgetProperties.config.showMiniChart)
    .map((n) => ({
      uuid: n.id, path: n.props.widgetProperties.config.paths.numericPath.path, pathSource: 'default', baseUnit: 'm/s',
      timeScaleFormat: 'minute', period: 0.2, label: `simple-chart-${n.id}`, editable: false, sampleTime: 500,
    }));
}

/** App configVersion the builders above produce. */
export const CURRENT_CONFIG_VERSION = 13;

/**
 * Rewrite dashboards built for the current app config version into the shape an
 * older build expects. configVersion 12 (before the GridStack 14 upgrade) stores
 * grid items as `{ selector, input }` and widget configs carry the data timeout fields.
 */
export function dashboardsForConfigVersion(dashboards, configVersion = CURRENT_CONFIG_VERSION) {
  if (configVersion >= CURRENT_CONFIG_VERSION) return dashboards;
  return dashboards.map((dash) => ({
    ...dash,
    configuration: dash.configuration.map(({ component, props, ...item }) => ({
      ...item,
      selector: component,
      input: {
        ...props,
        widgetProperties: {
          ...props.widgetProperties,
          config: { ...props.widgetProperties.config, enableTimeout: false, dataTimeout: 5 },
        },
      },
    })),
  }));
}

/**
 * The full localStorage bundle as {key: jsonString}. signalKUrl is patched to `origin` at inject time.
 * `configVersion` selects the config shape of the build under test (12 for builds before the
 * GridStack 14 upgrade, 13 after it).
 */
export function localStorageBundle({ origin, subscribeAll, dashboards, configVersion = CURRENT_CONFIG_VERSION, dataSets = [], app = appConfig({ configVersion, dataSets }) }) {
  const cc = connectionConfig(subscribeAll);
  cc.signalKUrl = origin;
  return {
    connectionConfig: JSON.stringify(cc),
    appConfig: JSON.stringify(app),
    dashboardsConfig: JSON.stringify(dashboardsForConfigVersion(dashboards, configVersion)),
    themeConfig: JSON.stringify(themeConfig),
  };
}
