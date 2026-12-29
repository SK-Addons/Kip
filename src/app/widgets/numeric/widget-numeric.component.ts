import { Component, computed, effect, inject, input, linkedSignal, viewChild } from '@angular/core';
import { DatasetStreamService } from '../../core/history/dataset-stream.service';
import { States } from '../../core/interfaces/signalk-interfaces';
import { paletteColorVar, zoneColorVar } from '../../core/theme/theme-colors.util';
import { ITheme } from '../../core/theme/theme.service';
import { fontsVersion, readingPattern, textWidthEm } from '../../core/utils/widget-text.util';
import { widgetConfig } from '../../core/widget/widget-config';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import { readingText } from '../../core/widget/widget-reading';
import { MinichartComponent } from '../../widget-kit/charts/minichart/minichart.component';
import { StaleReadingDirective } from '../../widget-kit/stale/stale-reading.directive';
import { WidgetFitTextComponent } from '../../widget-kit/layout/widget-fit-text/widget-fit-text.component';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import { DEFAULT_CONFIG } from './widget-numeric.config';

/** The lowest and highest value seen, and the path and unit they are of. */
interface Extremes {
  of: string;
  min: number | null;
  max: number | null;
}

@Component({
  selector: 'widget-numeric',
  templateUrl: './widget-numeric.component.html',
  styleUrls: ['./widget-numeric.component.scss'],
  imports: [StaleReadingDirective, MinichartComponent, WidgetLayoutComponent, WidgetFitTextComponent],
  host: {
    '[style.--unit-em]': 'unitEm()',
    '[style.--minmax-em]': 'minMaxEm()'
  }
})
export class WidgetNumericComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();
  private readonly config = widgetConfig(DEFAULT_CONFIG);
  protected readonly reading = inject(WidgetDataDirective).reading('numericPath');
  private readonly datasetStream = inject(DatasetStreamService);
  /**
   * The mini-chart's dataset, as `WidgetDatasetOrchestratorService` derives it while the mini-chart is shown. It outlives
   * the component: it keeps recording while another dashboard is shown, and is removed with the widget (dashboard) or
   * when the mini-chart is turned off.
   */
  private readonly miniChartDataset = computed(() => this.datasetStream.datasets().get(this.id()));
  protected miniChart = viewChild(MinichartComponent);

  private readonly numericPathConfig = computed(() => this.config().paths?.numericPath);
  protected readonly showMiniChart = computed(() => !!this.config().showMiniChart);

  protected readonly title = computed(() => this.config().title ?? '');
  /** Name of the widget's colour. */
  protected readonly colorRole = computed(() => this.config().color ?? 'contrast');
  /** Value: zone colour for alert states; nominal keeps the widget colour, as in KIP. */
  protected readonly valueColor = computed(() => {
    const { state } = this.reading();
    return (state === States.Nominal ? null : zoneColorVar(state)) ?? paletteColorVar(this.colorRole());
  });

  /** The percent sign is part of the value's text: it has no place under it. */
  private readonly isPercent = computed(() => this.reading().unit === '%');
  protected readonly unit = computed(() => this.isPercent() ? '' : this.reading().unit);
  /** The degree sign is shown beside the value, as in the other widgets, not under it. */
  protected readonly isDegree = computed(() => this.unit() === '°');

  protected readonly valueText = computed(() => this.textOf(this.reading().value));

  /** They start again with another path, source or unit. A stale value is not a new one to record. */
  private readonly extremes = linkedSignal<{ of: string; value: number | string | null }, Extremes>({
    source: () => {
      const path = this.numericPathConfig();
      const { value, staleness } = this.reading();
      return {
        of: [path?.path, path?.source?.trim() || 'default', path?.convertUnitTo].join('|'),
        value: staleness.stale ? null : value
      };
    },
    computation: ({ of, value }, previous) => {
      const seen = previous?.value.of === of ? previous.value : { of, min: null, max: null };
      if (typeof value !== 'number') return seen;
      return { of, min: Math.min(seen.min ?? value, value), max: Math.max(seen.max ?? value, value) };
    }
  });
  protected readonly minMaxText = computed(() => {
    const { showMin, showMax } = this.config();
    const { min, max } = this.extremes();
    return [showMin && `Min: ${this.textOf(min)}`, showMax && `Max: ${this.textOf(max)}`].filter(Boolean).join(' ');
  });

  /**
   * Text widths in em, for the CSS font sizes of the unit and of min / max (digits
   * as 8, so the size doesn't jump with each value).
   */
  protected readonly unitEm = computed(() => { fontsVersion(); return textWidthEm(this.unit(), 'bold'); });
  protected readonly minMaxEm = computed(() => { fontsVersion(); return textWidthEm(readingPattern(this.minMaxText()), 'normal'); });

  constructor() {
    // Recorded even while they are not shown.
    effect(() => void this.extremes());

    // The chart starts once its dataset records, and again when it starts again.
    effect(() => {
      const dataset = this.miniChartDataset();
      const show = this.showMiniChart();
      const chart = this.miniChart();
      const cfg = this.config();
      const pathInfo = this.numericPathConfig();
      const miniChartSignature = [
        cfg?.showMiniChart ? '1' : '0',
        pathInfo?.path ?? '',
        pathInfo?.source ?? 'default',
        pathInfo?.convertUnitTo ?? '',
        cfg?.numDecimal ?? '',
        cfg?.yScaleMin ?? '',
        cfg?.yScaleMax ?? '',
        cfg?.inverseYAxis ? '1' : '0',
        cfg?.verticalChart ? '1' : '0',
        cfg?.color ?? ''
      ].join('|');
      if (!miniChartSignature) return;
      if (!show || !dataset) return;
      if (!chart) return; // will re-run when present
      this.setMiniChart();
      chart.startChart();
    });
  }

  private setMiniChart(): void {
    const chart = this.miniChart();
    const cfg = this.config();
    const pathInfo = this.numericPathConfig();
    if (!chart) return;

    chart.dataPath = pathInfo?.path ?? null;
    chart.dataSource = pathInfo?.source ?? 'default';
    chart.color = cfg.color ?? 'contrast';
    chart.convertUnitTo = pathInfo?.convertUnitTo ?? null;
    chart.numDecimal = cfg.numDecimal ?? null;
    chart.yScaleMin = cfg.yScaleMin ?? null;
    chart.yScaleMax = cfg.yScaleMax ?? null;
    chart.inverseYAxis = cfg.inverseYAxis ?? false;
    chart.verticalChart = cfg.verticalChart ?? null;
    chart.datasetUUID = this.id();
  }

  private textOf(value: number | string | null): string {
    const text = readingText(value, this.config().numDecimal ?? 1);
    return typeof value === 'number' && this.isPercent() ? `${text}%` : text;
  }
}
