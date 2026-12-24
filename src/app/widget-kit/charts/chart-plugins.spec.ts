import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Chart, LineController, LineElement, LinearScale, PointElement, registry } from 'chart.js';
import annotationPlugin from 'chartjs-plugin-annotation';
import { registerChartPlugins } from './chart-plugins';

/** The functions the streaming plugin wraps to follow the annotations. All charts share them. */
const sharedFunctions = (): unknown[] => [
  annotationPlugin.afterUpdate,
  ...['boxAnnotation', 'lineAnnotation', 'pointAnnotation'].map(id =>
    (registry.getElement(id) as unknown as { prototype: { resolveElementProperties: unknown } }).prototype.resolveElementProperties)
];

/** A drawing context that draws nothing: jsdom has none. */
const blankContext = (canvas: HTMLCanvasElement): object => new Proxy({ canvas, measureText: () => ({ width: 0 }) }, {
  get: (known: Record<string, unknown>, name: string) => known[name] ?? (() => undefined)
});

describe('registerChartPlugins', () => {
  const charts: Chart[] = [];

  const openChart = (): Chart => {
    const chart = new Chart(document.createElement('canvas'), {
      type: 'line',
      data: { datasets: [{ data: [{ x: 0, y: 1 }, { x: 1, y: 2 }] }] },
      options: {
        animation: false, responsive: false, scales: { x: { type: 'linear' }, y: { type: 'linear' } },
        plugins: { annotation: { annotations: { limit: { type: 'line', scaleID: 'y', value: 1 } } } }
      }
    });
    charts.push(chart);
    return chart;
  };

  beforeAll(() => {
    Chart.register(LineController, LineElement, LinearScale, PointElement);
    registerChartPlugins();
  });

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return blankContext(this) as never;
    });
  });

  afterEach(() => {
    charts.splice(0).forEach(chart => chart.destroy());
    vi.restoreAllMocks();
  });

  it('adds nothing to the shared annotation plugin when charts open, update and close', () => {
    const before = sharedFunctions();

    for (let i = 0; i < 3; i++) {
      const chart = openChart();
      chart.update();
      chart.destroy();
    }

    expect(before).not.toContain(undefined);

    sharedFunctions().forEach((shared, i) => expect(shared).toBe(before[i]));
  });

  it('keeps each chart linked to its annotations, which the streaming plugin moves with the data', () => {
    const chart = openChart();
    chart.update();

    const [limit] = annotationPlugin.getAnnotations(chart) as unknown as { $streaming?: object }[];

    expect((chart as unknown as { $streaming: { annotationPlugin: unknown } }).$streaming.annotationPlugin).toBe(annotationPlugin);
    expect(limit.$streaming).toEqual({ y: { axisId: 'y' }, y2: { axisId: 'y' } });
  });

  it("gives the charts the app's font", () => {
    const before = Chart.defaults.font.family;
    document.documentElement.style.setProperty('--mat-sys-body-medium-font', 'Trial');

    openChart();
    expect(Chart.defaults.font.family).toBe('Trial, sans-serif');

    document.documentElement.style.removeProperty('--mat-sys-body-medium-font');
    Chart.defaults.font.family = before;
  });
});
