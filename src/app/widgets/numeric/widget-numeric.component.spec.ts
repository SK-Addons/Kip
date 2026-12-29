import { Component, input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetRuntimeDirective } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import type { WidgetConfig } from '../../core/widget/widget-config';
import type { ITheme } from '../../core/theme/theme.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import { formatNumber } from '../../widget-kit/text/number-format.util';
import { DatasetStreamService, IDatasetServiceDatasetConfig } from '../../core/history/dataset-stream.service';
import { FakeWidgetData } from '../../../test-helpers/fake-widget-data';
import { MinichartComponent } from '../../widget-kit/charts/minichart/minichart.component';
import { WidgetNumericComponent } from './widget-numeric.component';
import { DEFAULT_CONFIG } from './widget-numeric.config';

const startChart = vi.fn();

@Component({ selector: 'minichart', template: '', providers: [{ provide: MinichartComponent, useExisting: MinichartStubComponent }] })
class MinichartStubComponent {
  public readonly theme = input<ITheme>();
  public readonly startChart = startChart;
}

describe('WidgetNumericComponent', () => {
  let fixture: ComponentFixture<WidgetNumericComponent>;
  let data: FakeWidgetData;
  const options = signal<WidgetConfig>({});
  const running = signal<ReadonlyMap<string, IDatasetServiceDatasetConfig>>(new Map());
  const records = () => running.set(new Map([['numeric', { uuid: 'numeric' } as IDatasetServiceDatasetConfig]]));
  const symbols: Record<string, string> = { deg: '°', celsius: '°C', knots: 'kn', percent: '%' };
  const value = (): string | undefined => text('widget-fit-text');
  const text = (selector: string): string | undefined => fixture.nativeElement.querySelector(selector)?.textContent.trim();

  const read = (reading: Parameters<FakeWidgetData['setReading']>[1]): void => {
    data.setReading('numericPath', reading);
    fixture.detectChanges();
  };

  const show = (convertUnitTo: string, config: WidgetConfig = {}, path = 'self.test'): void => {
    data.setReading('numericPath', { value: 12.34, state: States.Normal, unit: symbols[convertUnitTo] });
    const { numericPath } = DEFAULT_CONFIG.paths;
    options.set({
      ...DEFAULT_CONFIG,
      ...config,
      paths: { numericPath: { ...numericPath, path, convertUnitTo } }
    });
    fixture.detectChanges();
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    running.set(new Map());
    data = new FakeWidgetData({});
    await TestBed.configureTestingModule({
      imports: [WidgetNumericComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options } },
        { provide: WidgetDataDirective, useValue: data },
        { provide: DatasetStreamService, useValue: { datasets: running } }
      ]
    }).overrideComponent(WidgetNumericComponent, {
      remove: { imports: [MinichartComponent] },
      add: { imports: [MinichartStubComponent] }
    }).compileComponents();

    fixture = TestBed.createComponent(WidgetNumericComponent);
    fixture.componentRef.setInput('id', 'numeric');
    fixture.componentRef.setInput('type', 'widget-numeric');
    fixture.componentRef.setInput('theme', {} as ITheme);
  });

  it('shows the degree sign beside the value, and keeps the row under it for the same height as with other units', () => {
    show('deg');

    expect(text('widget-fit-text')).toBe(`${formatNumber(12.34, 1)}°`);
    expect(text('widget-fit-text .kip-degree')).toBe('°');
    expect(fixture.nativeElement.querySelector('.foot .unit.hidden')).not.toBeNull();
  });

  it.each([['knots', 'kn'], ['celsius', '°C']])('shows any other unit under the value: %s', (unit, symbol) => {
    show(unit);

    expect(text('widget-fit-text')).toBe(formatNumber(12.34, 1));
    expect(text('.unit:not(.hidden)')).toBe(symbol);
  });

  it('writes the number as the browser does, and a text as it is', () => {
    show('knots', { numDecimal: 2 });
    read({ value: 1234.5, unit: 'kn' });
    expect(value()).toBe(formatNumber(1234.5, 2));

    read({ value: '1 02:03:04' });
    expect(value()).toBe('1 02:03:04');

    read({ value: null });
    expect(value()).toBe('--');
  });

  it('writes the percent sign after the value and not under it', () => {
    show('percent', { showMax: true });

    expect(value()).toBe(`${formatNumber(12.34, 1)}%`);
    expect(text('.unit:not(.hidden)')).toBeFalsy();
    expect(fixture.nativeElement.textContent).toContain(`Max: ${formatNumber(12.34, 1)}%`);
  });

  it('takes the colour of the zone, but the one of the widget in a nominal zone', () => {
    const color = () => fixture.nativeElement.querySelector('widget-fit-text .value').style.color;
    show('knots', { color: 'blue' });
    expect(color()).toBe('var(--kip-blue-color)');

    read({ value: 12, state: States.Alarm });
    expect(color()).toBe('var(--kip-zone-alarm-color)');

    read({ value: 12, state: States.Nominal });
    expect(color()).toBe('var(--kip-blue-color)');
  });

  it('records the lowest and highest value, stale ones left out, until the path changes', () => {
    const recorded = (min: number, max: number) => `Min: ${formatNumber(min, 1)} Max: ${formatNumber(max, 1)}`;
    const both = { showMin: true, showMax: true };
    show('knots', both);
    read({ value: 20 });
    read({ value: 5 });
    read({ value: null });
    read({ value: 99, staleness: { stale: true, since: null, lastValue: 99 } });
    expect(fixture.nativeElement.textContent).toContain(recorded(5, 20));

    show('knots', both, 'self.other');
    expect(fixture.nativeElement.textContent).toContain(recorded(12.34, 12.34));
  });

  it('records them while they are not shown', () => {
    show('knots');
    read({ value: 20 });
    show('knots', { showMax: true });

    expect(fixture.nativeElement.textContent).toContain(`Max: ${formatNumber(20, 1)}`);
  });

  it('shows and hides the minichart as soon as its option changes, with the same path', () => {
    const minichart = () => fixture.nativeElement.querySelector('minichart');
    show('knots', { showMiniChart: false });
    expect(minichart()).toBeNull();

    records();
    show('knots', { showMiniChart: true });
    expect(minichart()).not.toBeNull();
    expect(startChart).toHaveBeenCalled();

    show('knots', { showMiniChart: false });
    expect(minichart()).toBeNull();
    expect(text('widget-fit-text')).toBe(formatNumber(12.34, 1));
  });

  it('starts the minichart once its dataset records', () => {
    show('knots', { showMiniChart: true });
    expect(startChart).not.toHaveBeenCalled();

    records();
    fixture.detectChanges();

    expect(startChart).toHaveBeenCalled();
  });

  it('masks its last value while stale, where no card does it', () => {
    show('knots');
    data.setReading('numericPath', { value: 12, staleness: { stale: true, since: null, lastValue: 12 } });
    fixture.detectChanges();

    const masked = fixture.nativeElement.querySelector('.kip-stale-mask');
    expect(masked).not.toBeNull();
    expect(masked.textContent).not.toContain('--');
  });
});
