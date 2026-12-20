import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { BehaviorSubject } from 'rxjs';
import { DataService } from '../../../core/services/data.service';
import { UnitsService } from '../../../core/services/units.service';
import { DataInspectorComponent } from './data-inspector.component';
import { States } from '../../../core/interfaces/signalk-interfaces';
import type { ISkPathData } from '../../../core/interfaces/app-interfaces';

describe('DataBrowserComponent', () => {
  let component: DataInspectorComponent;
  let fixture: ComponentFixture<DataInspectorComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DataInspectorComponent]
    })
      .compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(DataInspectorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should snapshot source values before binding them into the template', () => {
    const livePath: ISkPathData = {
      path: 'self.test.frequency',
      pathValue: 59.906,
      pathTimestamp: '2026-04-01T00:00:00.000Z',
      type: 'number',
      state: States.Normal,
      sources: {
        sensorA: {
          sourceTimestamp: '2026-04-01T00:00:00.000Z',
          sourceValue: 59.906
        }
      }
    };

    const viewRow = (component as unknown as { toViewRow(path: ISkPathData): { sourceRows: { value: unknown }[] } }).toViewRow(livePath);
    livePath.sources.sensorA.sourceValue = 60.086;

    expect(viewRow.sourceRows[0]?.value).toBe(59.906);
  });
});

describe('DataInspectorComponent stale sources', () => {
  const source = (value: unknown, staleSince?: string, lastValue?: unknown) => ({
    sourceTimestamp: '2026-04-01T00:00:00.000Z', sourceValue: value, sourceStaleSince: staleSince, sourceLastValue: lastValue
  });
  const path = (name: string, sources: ISkPathData['sources']): ISkPathData => ({
    path: name, pathValue: null, pathTimestamp: undefined, type: 'number', state: States.Normal, sources
  });

  it('shows a stale source at its last good value, marked stale; all sources stale, the row carries the one marker', async () => {
    const tree = new BehaviorSubject<ISkPathData[]>([
      path('self.a.voltage', { victron: source(null, '2026-04-01T10:02:00.000Z', 12.8), n2k: source(12.7) }),
      path('self.b.oilPressure', { script: source(null, '2026-04-01T10:02:00.000Z', 380000) }),
    ]);
    await TestBed.configureTestingModule({
      imports: [DataInspectorComponent],
      providers: [
        { provide: DataService, useValue: { startSkDataFullTree: () => tree, stopSkDataFullTree: () => undefined } },
        { provide: UnitsService, useValue: { getConversionsForPath: () => ({ base: 'unitless', conversions: [] }), convertToUnit: (_unit: string, value: number) => value } },
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(DataInspectorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const rows = [...fixture.nativeElement.querySelectorAll('mat-row')] as HTMLElement[];
    const subRows = (row: HTMLElement) => [...row.querySelectorAll('data-inspector-row')] as HTMLElement[];
    const marked = (el: Element) => el.classList.contains('kip-stale-mark');

    // One stale source of two: only that source is marked, with its last value.
    const [victron, n2k] = subRows(rows[0]);
    expect(marked(victron)).toBe(true);
    expect(victron.querySelector('.value-lines > span:first-child')?.textContent?.trim()).toBe('12.8');
    expect(victron.querySelector('.stale-age')?.textContent).toMatch(/^Stale · /);
    expect(n2k.querySelector('.stale-age')).toBeNull();
    expect(n2k.classList.contains('kip-stale')).toBe(false);
    expect(rows[0].classList.contains('kip-stale')).toBe(false);

    // Every source stale, even a single one: the whole row carries the one marker.
    expect(marked(rows[1])).toBe(true);
    expect(subRows(rows[1]).some(marked)).toBe(false);
    expect(subRows(rows[1])[0].classList.contains('kip-stale')).toBe(true);
  });
});
