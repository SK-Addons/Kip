import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { WidgetGaugeNgRadialComponent } from './widget-gauge-ng-radial.component';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { WidgetMetadataDirective } from '../../core/directives/widget-metadata.directive';
import { UnitsService } from '../../core/services/units.service';
import type { IPathArray, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { IPathUpdate } from '../../core/services/data.service';
import { States, type TState } from '../../core/interfaces/signalk-interfaces';

const THEME = {
  blue: '#0000aa',
  blueDim: '#0000aab6',
  blueDimmer: '#0000aa78',
  zoneNominal: '#00ff00',
  zoneWarn: '#ffff00',
  zoneAlarm: '#ff0000',
  zoneAlert: '#ff00ff',
  zoneEmergency: '#0000ff'
};

function configWith(subType: string, needleStyle: 'cursor' | 'floating' | 'pointer', ignoreZones = false): IWidgetSvcConfig {
  const base = WidgetGaugeNgRadialComponent.DEFAULT_CONFIG;
  const paths = base.paths as IPathArray;
  return {
    ...base,
    color: 'blue',
    ignoreZones,
    paths: { gaugePath: { ...paths['gaugePath'], path: 'self.test.path' } },
    gauge: { ...base.gauge!, subType, needleStyle }
  };
}

describe('WidgetGaugeNgRadialComponent', () => {
  let fixture: ComponentFixture<WidgetGaugeNgRadialComponent>;

  function render(config: IWidgetSvcConfig, state: TState): void {
    let send: (update: IPathUpdate) => void = () => undefined;
    TestBed.configureTestingModule({
      imports: [WidgetGaugeNgRadialComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options: signal(config) } },
        { provide: WidgetMetadataDirective, useValue: { zones: signal([]), observe: () => undefined } },
        { provide: UnitsService, useValue: { getSymbol: () => '%' } },
        {
          provide: WidgetStreamsDirective,
          useValue: { observe: (_key: string, cb: (update: IPathUpdate) => void) => { send = cb; } }
        }
      ]
    });
    fixture = TestBed.createComponent(WidgetGaugeNgRadialComponent);
    fixture.componentRef.setInput('id', 'test-id');
    fixture.componentRef.setInput('type', 'widget-gauge-ng-radial');
    fixture.componentRef.setInput('theme', THEME);
    fixture.detectChanges();
    send({ data: { value: 40, timestamp: new Date() }, state } as IPathUpdate);
    fixture.detectChanges();
  }

  /** Colours of the bar, the needle and the value, as drawn. */
  function colors(): (string | null | undefined)[] {
    const el = fixture.nativeElement as HTMLElement;
    const needle = el.querySelector('.needle-shape')?.getAttribute('fill') ?? el.querySelector('.needle')?.getAttribute('stroke');
    return [el.querySelector('.bar')?.getAttribute('fill'), needle, el.querySelector('.value')?.getAttribute('fill')];
  }

  for (const subType of ['measuring', 'capacity']) {
    for (const needleStyle of ['cursor', 'floating', 'pointer'] as const) {
      it(`draws the bar, ${needleStyle} needle and value in the solid widget colour (${subType})`, () => {
        render(configWith(subType, needleStyle), States.Normal);
        expect(colors()).toEqual([THEME.blue, THEME.blue, THEME.blue]);
      });
    }

    it(`draws them in the zone colour during an alarm (${subType})`, () => {
      render(configWith(subType, 'floating'), States.Alarm);
      expect(colors()).toEqual([THEME.zoneAlarm, THEME.zoneAlarm, THEME.zoneAlarm]);
    });

    it(`keeps the solid widget colour when zones are ignored (${subType})`, () => {
      render(configWith(subType, 'floating', true), States.Alarm);
      expect(colors()).toEqual([THEME.blue, THEME.blue, THEME.blue]);
    });
  }
});
