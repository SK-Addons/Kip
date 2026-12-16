import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import type { IWidgetPath, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { ITheme } from '../../core/services/app-service';
import { IPathUpdate } from '../../core/services/data.service';
import { UnitsService } from '../../core/services/units.service';
import { WidgetDatasetOrchestratorService } from '../../core/services/widget-dataset-orchestrator.service';
import { WidgetNumericComponent } from './widget-numeric.component';

describe('WidgetNumericComponent', () => {
  let fixture: ComponentFixture<WidgetNumericComponent>;
  const options = signal<IWidgetSvcConfig>({});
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
    await TestBed.configureTestingModule({
      imports: [WidgetNumericComponent],
      providers: [
        { provide: WidgetRuntimeDirective, useValue: { options } },
        {
          provide: WidgetStreamsDirective,
          useValue: { observe: (_path: string, next: (update: IPathUpdate) => void) => next({ data: { value: 12.34, timestamp: null }, state: 'normal' } as IPathUpdate) }
        },
        { provide: UnitsService, useValue: { getSymbol: (unit: string) => symbols[unit] ?? unit } },
        { provide: WidgetDatasetOrchestratorService, useValue: { removeDatasetIfExists: vi.fn(), syncNumericMiniChartDataset: vi.fn() } }
      ]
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
});
