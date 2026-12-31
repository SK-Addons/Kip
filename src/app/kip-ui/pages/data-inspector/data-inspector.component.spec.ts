import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject } from 'rxjs';
import { formatNumber as n } from '../../../widget-kit/text/number-format.util';
import { DataInspectorComponent } from './data-inspector.component';
import { DataService } from '../../../core/data/data.service';
import { UnitsService } from '../../../core/data/units.service';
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

  it('masks the row of a path whose sources are all stale, not one with a fresh source', () => {
    const [path] = tree.value;
    tree.next([path, { ...path, path: 'self.electrical.batteries.start.current', sources: { bms: path.sources['bms'] } }]);
    fixture = TestBed.createComponent(DataInspectorComponent);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.expand-all') as HTMLElement).click();
    fixture.detectChanges();
    tree.next([path]);

    const rows = [...fixture.nativeElement.querySelectorAll('tr.path-row')] as HTMLElement[];
    const masked = (path: string) => rows.find(row => row.querySelector(`[aria-label$="${path}"]`))?.classList.contains('kip-stale-mask');
    expect([masked('start.voltage'), masked('start.current')]).toEqual([false, true]);
  });

  it('opens the details of the path chosen: its name, its sources in the display unit, a stale source marked', async () => {
    component().select(component().shown()[0]);
    fixture.detectChanges();
    await fixture.whenStable();
    const details: HTMLElement = fixture.nativeElement.querySelector('path-details');
    expect(details.querySelector('.title')?.textContent?.trim()).toBe('Start battery voltage');
    const sources = [...details.querySelectorAll('.source')] as HTMLElement[];
    expect(sources.map(s => s.querySelector('.source-value')?.textContent?.trim())).toEqual([`${n(12.7, 1)} V`, `${n(12.8, 1)} V`]);
    expect(sources[1].classList.contains('kip-stale-mask')).toBe(true);
    expect(details.querySelector('.stale-line')?.textContent).toContain('1 of 2 sources stale');

    component().setUnit('mV');
    fixture.detectChanges();
    expect(details.querySelector('.source-value')?.textContent?.trim()).toBe(`${n(12700, 0)} mV`);
  });

  it('closes the details with a second click on the path', async () => {
    const [path] = component().shown();
    component().select(path);
    fixture.detectChanges();
    component().select(path);
    expect(component().selected()).toBeNull();
  });

  it('shows the zones of a path in the unit chosen, with a marker only while it has a value', async () => {
    const [path] = tree.value;
    const meta = { ...path.meta, zones: [{ state: States.Alarm, upper: 11 }] } as ISkMetadata;
    const details = async (change: Partial<ISkPathData>) => {
      tree.next([{ ...path, meta, ...change }]);
      fixture = TestBed.createComponent(DataInspectorComponent);
      fixture.detectChanges();
      component().select(component().shown()[0]);
      component().setUnit('mV');
      fixture.detectChanges();
      await fixture.whenStable();
      return fixture.nativeElement.querySelector('path-details') as HTMLElement;
    };

    const live = await details({});
    expect(live.querySelector('zones-bar .marker')).not.toBeNull();
    expect(live.querySelector('.zone-lines')?.textContent?.trim()).toBe(`Alarm … – ${n(11000, 0)} mV`);

    const empty = await details({ pathValue: null });
    expect(empty.querySelector('zones-bar .bar')).not.toBeNull();
    expect(empty.querySelector('zones-bar .marker')).toBeNull();
    tree.next([path]);
  });

  /** The width of the table, as its resize observer gives it. */
  const setTableWidth = (width: number) => {
    (fixture.componentInstance as unknown as { tableWidth: { set(width: number): void } }).tableWidth.set(width);
    fixture.detectChanges();
  };

  it('hides columns for the names when the table is narrow, and shows them again', () => {
    const table: HTMLElement = fixture.nativeElement.querySelector('table.paths');
    const hidden = () => ['no-sources', 'no-type', 'no-copy', 'no-put', 'narrow'].filter(name => table.classList.contains(name));
    const groupSpan = () => table.querySelector('.group-row td')?.getAttribute('colspan');
    expect(hidden()).toEqual([]);

    setTableWidth(700);
    expect(hidden()).toEqual(['no-sources']);
    expect(groupSpan()).toBe('8');

    setTableWidth(460);
    expect(hidden()).toEqual(['no-sources', 'no-type', 'no-copy', 'no-put', 'narrow']);
    expect(groupSpan()).toBe('5');

    setTableWidth(1200);
    expect(hidden()).toEqual([]);
  });

  describe('with the keyboard', () => {
    const query = (selector: string) => fixture.nativeElement.querySelector(selector) as HTMLElement | null;
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      await vi.waitFor(() => expect(query('mat-drawer')?.classList.contains('mat-drawer-animating')).toBe(false));
      fixture.detectChanges();
    };

    beforeEach(() => {
      document.body.appendChild(fixture.nativeElement);
      query('button.fold')?.click(); // the group of the path opens
      fixture.detectChanges();
    });
    afterEach(() => fixture.nativeElement.remove());

    it('moves the focus to the details it opens, and back to the button that opened them', async () => {
      const open = query('button.open')!;
      open.focus();
      open.click();
      await settle();
      await vi.waitFor(() => expect(document.activeElement).toBe(query('path-details .title')));

      query('path-details button')!.click();
      await settle();

      expect(component().selected()).toBeNull();
      expect(document.activeElement).toBe(query('button.open'));
    });

    it('gives the focus back when the details took room from the table', async () => {
      setTableWidth(1200);
      const open = query('button.open')!;
      open.focus();
      open.click();
      await settle();
      setTableWidth(744);
      await vi.waitFor(() => expect(document.activeElement).toBe(query('path-details .title')));

      query('path-details button')!.click();
      await settle();

      expect(open.isConnected).toBe(true);
      expect(document.activeElement).toBe(open);
    });

    it('closes the details with Escape', async () => {
      query('button.open')!.click();
      await settle();

      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
      Object.defineProperty(escape, 'keyCode', { value: 27 }); // what the drawer reads
      query('path-details .title')!.dispatchEvent(escape);

      await vi.waitFor(() => expect(component().selected()).toBeNull());
      await settle();
      expect(query('button.open')?.getAttribute('aria-expanded')).toBe('false');
    });
  });
});
