import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { WidgetGaugeNgRadialComponent } from './widget-gauge-ng-radial.component';
import * as radial from './widget-gauge-ng-radial.config';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { UnitsService } from '../../core/data/units.service';
import type { IWidgetPath } from '../../core/interfaces/widgets-interface';
import type { WidgetConfig } from '../../core/widget/widget-config';
import { resolvedConfig } from '../../core/widget/widget-paths';
import type { IPathUpdate } from '../../core/data/data.service';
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

function configWith(subType: string, needleStyle: 'cursor' | 'floating' | 'pointer', ignoreZones = false): WidgetConfig {
  const base = resolvedConfig(radial, {});
  const paths = base.paths as Record<string, IWidgetPath>;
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

  function render(config: WidgetConfig, state: TState): void {
    let send: (update: IPathUpdate) => void = () => undefined;
    TestBed.configureTestingModule({
      imports: [WidgetGaugeNgRadialComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options: signal(config) } },
        { provide: UnitsService, useValue: { getSymbol: () => '%' } },
        {
          provide: WidgetDataDirective,
          useValue: { observe: (_key: string, cb: (update: IPathUpdate) => void) => { send = cb; }, metaOf: () => signal(null) }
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
