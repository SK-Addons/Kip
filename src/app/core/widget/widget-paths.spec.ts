import { describe, expect, it } from 'vitest';
import type { WidgetConfigFile } from './widget-definition';
import { resolvedConfig, savedConfig } from './widget-paths';

const WIDGET: WidgetConfigFile = {
  DEFAULT_CONFIG: {
    color: 'contrast',
    paths: {
      speed: { path: 'self.navigation.speedOverGround', source: 'default', sampleTime: 500, convertUnitTo: 'knots' },
      heading: { path: null, source: 'default', sampleTime: 500 }
    }
  },
  PATHS: {
    speed: { description: 'Speed', pathType: 'number', showPathSkUnitsFilter: true },
    heading: { description: 'Heading', pathType: 'number', convertUnitTo: 'deg', pathRequired: false },
    devices: { description: 'Engines', pathType: null, path: 'self.propulsion.*', source: 'default', sampleTime: 500 }
  }
};

describe('resolvedConfig', () => {
  it('describes each path by the code, over what a saved config holds', () => {
    const config = resolvedConfig(WIDGET, { paths: { speed: { path: 'self.navigation.speedThroughWater', source: 'n2k.1', sampleTime: 1000, description: 'Old', pathType: 'string' } } });

    expect(config.paths?.['speed']).toEqual({
      path: 'self.navigation.speedThroughWater', source: 'n2k.1', sampleTime: 1000, convertUnitTo: 'knots',
      description: 'Speed', pathType: 'number', showPathSkUnitsFilter: true, isPathConfigurable: true
    });
  });

  it('takes a fixed path and an imposed unit from the code, over a saved config', () => {
    const config = resolvedConfig(WIDGET, {
      paths: { devices: { path: 'self.engines.*', source: 'default', sampleTime: 1000 }, heading: { path: 'self.navigation.headingTrue', source: 'default', sampleTime: 500, convertUnitTo: 'rad' } }
    });

    expect(config.paths?.['devices']).toMatchObject({ path: 'self.propulsion.*', sampleTime: 500, isPathConfigurable: false });
    expect(config.paths?.['heading']).toMatchObject({ path: 'self.navigation.headingTrue', convertUnitTo: 'deg', showConvertUnitTo: false });
  });

  it('adds the default paths to a config saved without any, and leaves out those the code does not name', () => {
    const config = resolvedConfig(WIDGET, { color: 'blue', paths: { gone: { path: 'self.old', source: 'default', sampleTime: 500 } } });

    expect(Object.keys(config.paths ?? {})).toEqual(['speed', 'heading', 'devices']);
    expect(config.paths?.['speed']?.path).toBe('self.navigation.speedOverGround');
    expect(config.color).toBe('blue');
  });

  it('keeps the saved config as it is for a widget without PATHS', () => {
    const saved = { paths: { numericPath: { path: 'self.a', source: 'default', sampleTime: 500, pathType: 'number' as const } } };

    expect(resolvedConfig(undefined, saved)).toEqual(saved);
    expect(resolvedConfig(undefined, saved)).not.toBe(saved);
  });
});

describe('savedConfig', () => {
  it('keeps of each path only what the user chooses', () => {
    const config = resolvedConfig(WIDGET, { paths: { heading: { path: 'self.navigation.headingTrue', source: 'n2k.2', sampleTime: 250 } } });

    expect(savedConfig(WIDGET, config)).toEqual({
      color: 'contrast',
      paths: {
        speed: { path: 'self.navigation.speedOverGround', source: 'default', sampleTime: 500, convertUnitTo: 'knots' },
        heading: { path: 'self.navigation.headingTrue', source: 'n2k.2', sampleTime: 250 }
      }
    });
  });

  it('saves no paths for a widget whose paths are all fixed', () => {
    const fixedOnly: WidgetConfigFile = { DEFAULT_CONFIG: { color: 'contrast' }, PATHS: { devices: WIDGET.PATHS!['devices'] } };

    expect(savedConfig(fixedOnly, resolvedConfig(fixedOnly, {}))).toEqual({ color: 'contrast' });
  });

  it('saves the config as it is for a widget without PATHS', () => {
    const config = { displayName: 'Group' };

    expect(savedConfig({ DEFAULT_CONFIG: {} }, config)).toBe(config);
  });
});
