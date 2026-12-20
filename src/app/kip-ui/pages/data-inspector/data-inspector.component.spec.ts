import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { BehaviorSubject } from 'rxjs';
import { DataInspectorComponent } from './data-inspector.component';
import { DataService } from '../../../core/services/data.service';
import { UnitsService } from '../../../core/services/units.service';
import { States, type ISkMetadata } from '../../../core/interfaces/signalk-interfaces';
import type { ISkPathData } from '../../../core/interfaces/app-interfaces';
import type { InspectorPath } from './data-inspector.model';

describe('DataInspectorComponent', () => {
  let fixture: ComponentFixture<DataInspectorComponent>;
  const tree = new BehaviorSubject<ISkPathData[]>([
    {
      path: 'self.electrical.batteries.start.voltage', pathValue: 12.7, pathTimestamp: undefined, type: 'number', state: States.Normal,
      meta: { units: 'V', displayName: 'Start battery voltage' } as ISkMetadata,
      sources: {
        n2k: { sourceTimestamp: '', sourceValue: 12.7 },
        bms: { sourceTimestamp: '', sourceValue: null, sourceStaleSince: '2026-04-01T10:02:00Z', sourceLastValue: 12.8 }
      }
    },
  ]);
  const component = () => fixture.componentInstance as unknown as {
    shown: () => InspectorPath[]; select(entry: InspectorPath): void; selected: () => InspectorPath | null; setUnit(unit: string): void;
  };

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [DataInspectorComponent],
      providers: [
        { provide: DataService, useValue: { startSkDataFullTree: () => tree, stopSkDataFullTree: () => undefined } },
        {
          provide: UnitsService, useValue: {
            getConversionsForPath: () => ({ base: 'V', conversions: [{ group: 'Electrical', units: [{ measure: 'V', description: 'Volts' }, { measure: 'mV', description: 'Millivolts' }] }] }),
            convertToUnit: (unit: string, value: number) => unit === 'mV' ? value * 1000 : value,
            getSymbol: (unit: string) => unit,
          }
        },
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(DataInspectorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('opens the details of the path chosen: its name, its sources in the display unit, a stale source marked', async () => {
    component().select(component().shown()[0]);
    fixture.detectChanges();
    await fixture.whenStable();
    const details: HTMLElement = fixture.nativeElement.querySelector('path-details');
    expect(details.querySelector('.title')?.textContent?.trim()).toBe('Start battery voltage');
    const sources = [...details.querySelectorAll('.source')] as HTMLElement[];
    expect(sources.map(s => s.querySelector('.source-value')?.textContent?.trim())).toEqual(['12.7 V', '12.8 V']);
    expect(sources[1].classList.contains('kip-stale-mark')).toBe(true);
    expect(details.querySelector('.stale-line')?.textContent).toContain('1 of 2 sources stale');

    component().setUnit('mV');
    fixture.detectChanges();
    expect(details.querySelector('.source-value')?.textContent?.trim()).toBe(`${(12700).toLocaleString()} mV`);
  });
});
