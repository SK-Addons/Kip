import { Component, computed, effect, ElementRef, inject, OnDestroy, untracked, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Chart, type ChartDataset, type ChartOptions, type Plugin } from 'chart.js';
import 'chartjs-adapter-date-fns';
import { LocalConfigService } from '../../../../../core/config/local-config.service';
import { SignalKTrafficService, TRAFFIC_KINDS, type TTrafficKind } from '../../../../../core/signalk/signalk-traffic.service';
import { type ITheme, ThemeService } from '../../../../../core/theme/theme.service';
import { currentPoint } from '../../../../../widget-kit/charts/current-point';
import { gradientFill, withAlpha } from '../../../../../widget-kit/charts/gradient-fill';
import { formatNumber } from '../../../../../widget-kit/text/number-format.util';
import { fillBetween } from './layer-gradient';

interface IPoint { x: number, y: number }

const LABELS: Record<TTrafficKind, string> = {
  own: 'This boat', notifications: 'Notifications', metadata: 'Metadata', others: 'Other vessels', api: 'API requests'
};

/** Characters in a second, as the kilobits a network is rated in. */
const kilobits = (size: number): number => size * 8 / 1000;

function rate(size: number): { value: string, unit: string } {
  const kbits = kilobits(size);
  return kbits >= 1000
    ? { value: formatNumber(kbits / 1000, 1), unit: 'Mbit/s' }
    : { value: formatNumber(kbits, kbits > 0 && kbits < 10 ? 1 : 0), unit: 'kbit/s' };
}

/** The label under a line of the chart's grid, in the unit of the top one. The bottom one is empty. */
function gridLabel(kbits: number, top: number): string {
  if (!kbits) return '';
  return top >= 1000 ? `${formatNumber(kbits / 1000, 3, { trim: true })} Mbit/s` : `${formatNumber(kbits, 3, { trim: true })} kbit/s`;
}

const WINDOW_MS = 60_000;

/**
 * Options › Connection: how much of the network Signal K's data takes, over the last minute. One layer per kind of
 * data, on top of each other: the top line is the total.
 */
@Component({
  selector: 'settings-signalk-traffic',
  templateUrl: './traffic.component.html',
  styleUrl: './traffic.component.scss'
})
export class SettingsSignalkTrafficComponent implements OnDestroy {
  private readonly samples = inject(SignalKTrafficService).samples;
  private readonly unsubscribeRemoteSources = inject(LocalConfigService).unsubscribeRemoteSources;
  private readonly theme = toSignal(inject(ThemeService).cssThemeColorRoles$, { requireSync: true });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  /** What the chart and the list show, from the bottom: the other vessels only when this display receives them. */
  private readonly shown = computed(() => {
    const ownOnly = this.unsubscribeRemoteSources();
    return TRAFFIC_KINDS.filter(kind => kind !== 'others' || !ownOnly);
  });
  private readonly latest = computed(() => this.samples().at(-1));
  private readonly totalSize = computed(() => this.shown().reduce((sum, kind) => sum + (this.latest()?.size[kind] ?? 0), 0));
  protected readonly total = computed(() => rate(this.totalSize()));
  /** From the top, as the layers of the chart. */
  protected readonly kinds = computed(() => this.shown().map(name => {
    const size = this.latest()?.size[name] ?? 0;
    return { name, label: LABELS[name], rate: rate(size), share: Math.round(100 * size / (this.totalSize() || 1)) };
  }).reverse());
  protected readonly details = computed(() => `${this.latest()?.messages ?? 0} messages/s, ${this.latest()?.items ?? 0} updates/s`);

  /** One layer per kind, from the bottom. Lower lines are drawn last: an empty layer does not hide the one under it. */
  private readonly allLayers = TRAFFIC_KINDS.map((_, index): ChartDataset<'line', IPoint[]> => ({
    data: [], parsing: false, order: index, cubicInterpolationMode: 'monotone', borderJoinStyle: 'round',
    borderWidth: index ? 2 : 3.5, fill: index ? false : 'origin', pointRadius: 0
  }));
  private readonly layers = computed(() => this.shown().map(kind => this.allLayers[TRAFFIC_KINDS.indexOf(kind)]));
  private chart: Chart<'line', IPoint[]> | null = null;
  private dotColor = '';
  private gridColor = '';

  /** The sides that close the grid into a box, the fade of each layer down to the one under it, and the dot on the current total. */
  private readonly drawing: Plugin<'line'> = {
    id: 'kipTraffic',
    beforeDatasetsDraw: chart => {
      const { ctx, chartArea: { left, right, top, bottom } } = chart;
      ctx.save();
      ctx.strokeStyle = this.gridColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const x of [Math.round(left) + 0.5, Math.round(right) - 0.5]) {
        ctx.moveTo(x, top);
        ctx.lineTo(x, bottom);
      }
      ctx.stroke();
      ctx.restore();
      for (let layer = 1; layer < chart.data.datasets.length; layer++) fillBetween(chart, layer, layer - 1);
    },
    afterDatasetsDraw: chart => {
      const at = currentPoint(chart, chart.data.datasets.length - 1);
      if (!at) return;
      const { ctx } = chart;
      ctx.save();
      for (const [radius, color] of [[8, withAlpha(this.dotColor, 0.3)], [4, this.dotColor]] as const) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(at.x, at.y, radius, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.restore();
    }
  };

  constructor() {
    effect(() => {
      const context = this.canvas().nativeElement.getContext('2d');
      const options = this.applyColors(this.theme());
      if (!context) return;
      if (this.chart) {
        this.chart.options = options;
        this.chart.update('none');
      } else {
        this.chart = new Chart<'line', IPoint[]>(context, {
          type: 'line', data: { datasets: untracked(this.layers) }, options, plugins: [this.drawing]
        });
      }
    });

    effect(() => {
      const samples = this.samples();
      const tops = samples.map(({ timestamp }) => ({ x: timestamp, y: 0 }));
      const layers = this.layers();
      this.shown().forEach((kind, layer) => {
        layers[layer].data = samples.map(({ size }, i) => ({ ...tops[i], y: tops[i].y += kilobits(size[kind]) }));
      });
      if (!this.chart) return;
      this.chart.data.datasets = layers;
      this.chart.update('none');
    });
  }

  /** Gives the layers the colours of the theme shown now, and returns the chart's options with them. */
  private applyColors({ orange, pink, green, purple }: ITheme): ChartOptions<'line'> {
    const style = getComputedStyle(this.host.nativeElement);
    const color = (name: string) => style.getPropertyValue(`--mat-sys-${name}`).trim();
    const primary = color('primary');
    this.dotColor = color('on-surface');
    this.gridColor = color('outline-variant');
    const colors: Record<TTrafficKind, string> = { own: primary, notifications: pink, metadata: green, others: orange, api: purple };
    TRAFFIC_KINDS.forEach((kind, i) => this.allLayers[i].borderColor = colors[kind]);
    this.allLayers[0].backgroundColor = gradientFill(primary, { curve: 0.5, edge: 0.02 });
    return {
      maintainAspectRatio: false,
      animation: false,
      events: [],
      // The scale's labels are inside: no room is kept for them around the chart.
      layout: { autoPadding: false, padding: { top: 4, right: 8, bottom: 1 } },
      scales: {
        x: { type: 'realtime', display: false },
        y: {
          beginAtZero: true,
          suggestedMax: 10,
          afterFit: scale => { scale.width = scale.paddingTop = scale.paddingBottom = 0; },
          afterBuildTicks: scale => {
            scale.ticks = [scale.min, (scale.min + scale.max) / 2, scale.max].map(value => ({ value }));
          },
          border: { display: false },
          // Inside the chart, under their line and over the curves.
          ticks: {
            mirror: true, z: 1, padding: 4, labelOffset: 9, autoSkip: false, font: { size: 10 },
            color: color('outline'), showLabelBackdrop: true, backdropPadding: 1,
            backdropColor: withAlpha(color('surface-container-high'), 0.6),
            callback: (value, _, ticks) => gridLabel(Number(value), ticks[ticks.length - 1].value)
          },
          grid: { drawTicks: false, color: this.gridColor }
        }
      },
      plugins: {
        legend: { display: false },
        filler: { drawTime: 'beforeDatasetsDraw' },
        // One sample a second: the newest waits outside the chart, so the line comes in without a step.
        streaming: { duration: WINDOW_MS, delay: 1000, refresh: WINDOW_MS, frameRate: 20 }
      }
    };
  }

  ngOnDestroy(): void {
    this.chart?.destroy();
  }
}
