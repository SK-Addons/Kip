import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';
import { GaugeSteelComponent } from './gauge-steel.component';
import { States } from '../../../core/interfaces/signalk-interfaces';

describe('GaugeSteelComponent', () => {
  let component: GaugeSteelComponent;
  let fixture: ComponentFixture<GaugeSteelComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GaugeSteelComponent],
    })
      .compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(GaugeSteelComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should be created', () => {
    expect(component).toBeTruthy();
  });

  it('keeps latest measured size across rebuild', () => {
    vi.useFakeTimers();

    const resizeEntry = {
      contentRect: { width: 420, height: 180 },
    } as ResizeObserverEntry;

    component.onResized(resizeEntry);
    vi.runAllTimers();

    const gaugeOptions = (component as unknown as { gaugeOptions: Record<string, unknown> }).gaugeOptions;
    expect(gaugeOptions.width).toBe(420);
    expect(gaugeOptions.height).toBe(180);
  });

  it('draws a zone without an upper limit up to the end of the scale, shows a steady value at once, and is made again for another unit', () => {
    vi.useFakeTimers();
    const library = (globalThis as unknown as { steelseries: Record<string, unknown> }).steelseries;
    const before = { ...library };
    const setValue = vi.fn();
    const Radial = vi.fn(function () { return { setValue }; });
    Object.assign(library, { Radial, Section: (from: number, to: number, color: string) => [from, to, color], GaugeType: {} });
    const inputs = {
      widgetUUID: 'gauge', subType: 'radial', minValue: 0, maxValue: 20, value: 12, themeColors: { zoneAlarm: 'red' }, zones: [{ state: States.Alarm, lower: 15 }]
    };
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    component.onResized({ contentRect: { width: 200, height: 200 } } as ResizeObserverEntry);
    vi.runAllTimers();

    expect(Radial).toHaveBeenCalledWith('gauge', expect.objectContaining({ section: [[15, 20, 'red']] }));
    expect(setValue).toHaveBeenCalledWith(12);

    fixture.componentRef.setInput('units', 'knots');
    fixture.detectChanges();
    expect(Radial).toHaveBeenLastCalledWith('gauge', expect.objectContaining({ unitString: 'knots' }));
    for (const name of ['Radial', 'Section', 'GaugeType']) if (!(name in before)) delete library[name];
    Object.assign(library, before);
  });
});
