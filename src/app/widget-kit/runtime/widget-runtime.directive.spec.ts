import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { WidgetRuntimeDirective } from './widget-runtime.directive';
import type { WidgetConfigFile } from '../../core/widget/widget-definition';

const WIDGET: WidgetConfigFile = {
  DEFAULT_CONFIG: { color: 'contrast', paths: { speed: { path: 'self.navigation.speedOverGround', source: 'default', sampleTime: 500 } } },
  PATHS: {
    speed: { description: 'Speed', pathType: 'number' },
    devices: { description: 'Engines', pathType: null, path: 'self.propulsion.*', source: 'default', sampleTime: 500 }
  }
};

describe('WidgetRuntimeDirective', () => {
  const runtime = () => {
    TestBed.configureTestingModule({ providers: [WidgetRuntimeDirective] });
    return TestBed.inject(WidgetRuntimeDirective);
  };

  it('gives the saved config over the defaults, each path described by the widget', () => {
    const directive = runtime();
    directive.initialize(WIDGET, { color: 'blue', paths: { speed: { path: 'self.navigation.speedThroughWater', source: 'default', sampleTime: 500 } } });

    expect(directive.options()).toMatchObject({
      color: 'blue',
      paths: {
        speed: { path: 'self.navigation.speedThroughWater', description: 'Speed', isPathConfigurable: true },
        devices: { path: 'self.propulsion.*', isPathConfigurable: false }
      }
    });
  });

  it('gives the config as it is saved, and the one the live data follows', () => {
    const directive = runtime();
    directive.initialize(WIDGET, { color: 'blue' });

    expect(directive.saved()).toEqual({ color: 'blue', paths: { speed: { path: 'self.navigation.speedOverGround', source: 'default', sampleTime: 500 } } });
    expect(directive.followed()?.paths?.['devices']).toMatchObject({ path: 'self.propulsion.*', isPathConfigurable: false });
  });

  it('follows the config the user sets', () => {
    const directive = runtime();
    directive.initialize(WIDGET, {});

    directive.setRuntimeConfig({ color: 'red' });

    expect(directive.options()?.color).toBe('red');
    expect(directive.options()?.paths?.['speed']?.path).toBe('self.navigation.speedOverGround');
  });
});
