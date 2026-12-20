import { Component, input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetDataDirective } from '../../core/directives/widget-data.directive';
import type { IWidgetPath, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { ITheme } from '../../core/services/app-service';
import { IPathUpdate } from '../../core/services/data.service';
import { UnitsService } from '../../core/services/units.service';
import { WidgetDatasetOrchestratorService } from '../../core/services/widget-dataset-orchestrator.service';
import { MinichartComponent } from '../../widget-kit/charts/minichart/minichart.component';
import { WidgetNumericComponent } from './widget-numeric.component';

const startChart = vi.fn();

@Component({ selector: 'minichart', template: '', providers: [{ provide: MinichartComponent, useExisting: MinichartStubComponent }] })
class MinichartStubComponent {
  public readonly theme = input<ITheme>();
  public readonly startChart = startChart;
}

describe('WidgetNumericComponent', () => {
  let fixture: ComponentFixture<WidgetNumericComponent>;
  const options = signal<IWidgetSvcConfig>({});
  const datasets = { removeDatasetIfExists: vi.fn(), syncNumericMiniChartDataset: vi.fn() };
  const symbols: Record<string, string> = { deg: '°', celsius: '°C', knots: 'kn' };
  const text = (selector: string): string | undefined => fixture.nativeElement.querySelector(selector)?.textContent.trim();

  const show = (convertUnitTo: string, config: IWidgetSvcConfig = {}): void => {
    const { numericPath } = WidgetNumericComponent.DEFAULT_CONFIG.paths as Record<string, IWidgetPath>;
    options.set({
      ...WidgetNumericComponent.DEFAULT_CONFIG,
      ...config,
      paths: { numericPath: { ...numericPath, path: 'self.test', convertUnitTo } }
    });
    fixture.detectChanges();
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [WidgetNumericComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options } },
        {
          provide: WidgetDataDirective,
          useValue: { observe: (_path: string, next: (update: IPathUpdate) => void) => next({ data: { value: 12.34, timestamp: null }, state: 'normal' } as IPathUpdate) }
        },
        { provide: UnitsService, useValue: { getSymbol: (unit: string) => symbols[unit] ?? unit } },
        { provide: WidgetDatasetOrchestratorService, useValue: datasets }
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

    show('knots', { showMiniChart: true });
    expect(minichart()).not.toBeNull();
    expect(datasets.syncNumericMiniChartDataset).toHaveBeenCalledExactlyOnceWith('numeric', 'self.test', 'default');
    expect(startChart).toHaveBeenCalled();
    expect(datasets.syncNumericMiniChartDataset.mock.invocationCallOrder[0]).toBeLessThan(startChart.mock.invocationCallOrder[0]);

    datasets.removeDatasetIfExists.mockClear();
    show('knots', { showMiniChart: false });
    expect(minichart()).toBeNull();
    expect(datasets.removeDatasetIfExists).toHaveBeenCalledWith('numeric', true);
    expect(text('widget-fit-text')).toBe('12.3');
  });

  it('keeps the minichart dataset recording when the widget leaves the screen', () => {
    show('knots', { showMiniChart: true });
    datasets.removeDatasetIfExists.mockClear();

    fixture.destroy();

    expect(datasets.removeDatasetIfExists).not.toHaveBeenCalled();
  });
});
