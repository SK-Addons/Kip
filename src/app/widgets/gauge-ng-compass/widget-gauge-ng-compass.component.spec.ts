import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { WidgetGaugeNgCompassComponent } from './widget-gauge-ng-compass.component';
import { DEFAULT_CONFIG } from './widget-gauge-ng-compass.config';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { UnitsService } from '../../core/data/units.service';
import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { IPathUpdate } from '../../core/data/data.service';
import { States, type TState } from '../../core/interfaces/signalk-interfaces';

const THEME = {
  contrast: '#ffffff',
  contrastDim: '#cccccc',
  contrastDimmer: '#999999',
  zoneNominal: '#00ff00',
  zoneWarn: '#ffff00',
  zoneAlarm: '#ff0000',
  zoneAlert: '#ff00ff',
  zoneEmergency: '#0000ff'
};

function configWith(overrides: Partial<IWidgetSvcConfig> = {}): IWidgetSvcConfig {
  const base = DEFAULT_CONFIG;
  const paths = base.paths as Record<string, object>;
  return {
    ...base,
    paths: { gaugePath: { ...paths['gaugePath'], path: 'self.navigation.headingTrue' } },
    gauge: { ...base.gauge, showValueBox: true },
    ...overrides
  } as IWidgetSvcConfig;
}

describe('WidgetGaugeNgCompassComponent', () => {
  let fixture: ComponentFixture<WidgetGaugeNgCompassComponent>;
  let options: ReturnType<typeof signal<IWidgetSvcConfig>>;
  let send: (value: number, state: TState) => void;

  function render(config: IWidgetSvcConfig): void {
    options = signal(config);
    TestBed.configureTestingModule({
      imports: [WidgetGaugeNgCompassComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options } },
        { provide: UnitsService, useValue: { getSymbol: () => '°' } },
        {
          provide: WidgetDataDirective,
          useValue: {
            observe: (_key: string, cb: (update: IPathUpdate) => void) => {
              send = (value, state) => cb({ data: { value, timestamp: new Date() }, state } as IPathUpdate);
            }
          }
        }
      ]
    });
    fixture = TestBed.createComponent(WidgetGaugeNgCompassComponent);
    fixture.componentRef.setInput('id', 'test-id');
    fixture.componentRef.setInput('type', 'widget-gauge-ng-compass');
    fixture.componentRef.setInput('theme', THEME);
    fixture.detectChanges();
  }

  function valueColor(): string | null | undefined {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('.value')?.getAttribute('fill');
  }

  it('colours the value by zone state, and leaves the unit symbol alone', () => {
    render(configWith());
    send(214, States.Normal);
    expect(valueColor()).toBe(THEME.contrast);
    send(214, States.Alarm);
    expect(valueColor()).toBe(THEME.zoneAlarm);
    expect((fixture.nativeElement as HTMLElement).querySelector('.value-unit')?.getAttribute('fill')).toBeNull();
  });

  it('keeps the widget colour when zones are ignored, and follows the option when it changes', () => {
    render(configWith({ ignoreZones: true }));
    send(214, States.Alarm);
    expect(valueColor()).toBe(THEME.contrast);
    options.set(configWith({ ignoreZones: false }));
    expect(valueColor()).toBe(THEME.zoneAlarm);
  });

  it('applies zones when the config has no ignoreZones key', () => {
    render(configWith({ ignoreZones: undefined }));
    send(214, States.Alarm);
    expect(valueColor()).toBe(THEME.zoneAlarm);
  });
});
