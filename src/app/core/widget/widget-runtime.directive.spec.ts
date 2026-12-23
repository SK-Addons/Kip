import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { WidgetRuntimeDirective } from './widget-runtime.directive';
import type { IPathArray, IWidgetPath } from '../interfaces/widgets-interface';
import type { WidgetConfig } from './widget-config';

const path = (value: string, isPathConfigurable: boolean, sampleTime = 500): IWidgetPath =>
  ({ description: 'p', path: value, source: 'default', pathType: null, isPathConfigurable, sampleTime });

describe('WidgetRuntimeDirective', () => {
  const runtime = () => {
    TestBed.configureTestingModule({ providers: [WidgetRuntimeDirective] });
    return TestBed.inject(WidgetRuntimeDirective);
  };
  const pathOf = (directive: WidgetRuntimeDirective, key: string): IWidgetPath | undefined => (directive.options()?.paths as IPathArray)[key];

  it('takes a fixed path from the code over a saved config, and a configurable one from the saved config', () => {
    const directive = runtime();
    const defaults: WidgetConfig = {
      paths: { devices: path('self.propulsion.*', false, 500), speed: path('self.navigation.speedOverGround', true) }
    };
    const saved: WidgetConfig = {
      paths: { devices: path('self.engines.*', false, 1000), speed: path('self.navigation.speedThroughWater', true) }
    };

    directive.initialize(defaults, saved);

    expect(pathOf(directive, 'devices')).toMatchObject({ path: 'self.propulsion.*', sampleTime: 500 });
    expect(pathOf(directive, 'speed')?.path).toBe('self.navigation.speedThroughWater');
  });

  it('adds the default paths to a config saved without any', () => {
    const directive = runtime();
    directive.initialize({ paths: { devices: path('self.tanks.*', false) } }, { color: 'blue' });

    expect(pathOf(directive, 'devices')?.path).toBe('self.tanks.*');
    expect(directive.options()?.color).toBe('blue');
  });
});
