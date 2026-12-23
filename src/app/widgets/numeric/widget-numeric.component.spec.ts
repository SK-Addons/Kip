import { Component, input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import type { IWidgetPath } from '../../core/interfaces/widgets-interface';
import type { WidgetConfig } from '../../core/widget/widget-config';
import type { ITheme } from '../../core/theme/theme.service';
import { IPathUpdate } from '../../core/data/data.service';
import { UnitsService } from '../../core/data/units.service';
import { DatasetStreamService, IDatasetServiceDatasetConfig } from '../../core/history/dataset-stream.service';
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
  const options = signal<WidgetConfig>({});
  const running = signal<ReadonlyMap<string, IDatasetServiceDatasetConfig>>(new Map());
  const records = () => running.set(new Map([['numeric', { uuid: 'numeric' } as IDatasetServiceDatasetConfig]]));
  const symbols: Record<string, string> = { deg: '°', celsius: '°C', knots: 'kn' };
  const text = (selector: string): string | undefined => fixture.nativeElement.querySelector(selector)?.textContent.trim();

  const show = (convertUnitTo: string, config: WidgetConfig = {}): void => {
    const { numericPath } = DEFAULT_CONFIG.paths as Record<string, IWidgetPath>;
    options.set({
      ...DEFAULT_CONFIG,
      ...config,
      paths: { numericPath: { ...numericPath, path: 'self.test', convertUnitTo } }
    });
    fixture.detectChanges();
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    running.set(new Map());
    await TestBed.configureTestingModule({
      imports: [WidgetNumericComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options } },
        {
          provide: WidgetDataDirective,
          useValue: { observe: (_path: string, next: (update: IPathUpdate) => void) => next({ data: { value: 12.34, timestamp: null }, state: 'normal' } as IPathUpdate) }
        },
        { provide: UnitsService, useValue: { getSymbol: (unit: string) => symbols[unit] ?? unit } },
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

    expect(text('widget-fit-text')).toBe('12.3°');
    expect(text('widget-fit-text .kip-degree')).toBe('°');
    expect(fixture.nativeElement.querySelector('.foot .unit.hidden')).not.toBeNull();
  });

  it.each([['knots', 'kn'], ['celsius', '°C']])('shows any other unit under the value: %s', (unit, symbol) => {
    show(unit);

    expect(text('widget-fit-text')).toBe('12.3');
    expect(text('.unit:not(.hidden)')).toBe(symbol);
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
    expect(text('widget-fit-text')).toBe('12.3');
  });

  it('starts the minichart once its dataset records', () => {
    show('knots', { showMiniChart: true });
    expect(startChart).not.toHaveBeenCalled();

    records();
    fixture.detectChanges();

    expect(startChart).toHaveBeenCalled();
  });
});
