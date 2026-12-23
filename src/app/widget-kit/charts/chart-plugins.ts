import { Chart, type Plugin } from 'chart.js';
import annotationPlugin from 'chartjs-plugin-annotation';
import ChartStreaming, { StreamingPlugin } from '@aziham/chartjs-plugin-streaming';

/** What the streaming plugin keeps on a chart, as far as KIP needs it. */
interface IStreamedChart {
  $streaming?: { annotationPlugin?: unknown };
}

/**
 * Tells the streaming plugin that a new chart already has its link to the annotation plugin.
 *
 * The streaming plugin makes that link by wrapping functions of the annotation plugin, which all charts share. It
 * does so again for each chart and never undoes it, and each wrapper holds its chart: a destroyed chart would stay in
 * memory with its page elements, and each update would cross one more wrapper per chart ever opened.
 */
const sharedAnnotationLink: Plugin = {
  id: 'kipSharedAnnotationLink',
  beforeInit: chart => linkToAnnotations(chart as IStreamedChart)
};

function linkToAnnotations({ $streaming }: IStreamedChart): void {
  if ($streaming) $streaming.annotationPlugin = annotationPlugin;
}

/**
 * Registers the annotation and streaming plugins for all charts, linked together once. Call it once, before any
 * chart is created.
 */
export function registerChartPlugins(): void {
  // In this order: the streaming plugin's beforeInit creates the $streaming that the last one completes.
  Chart.register(annotationPlugin, ChartStreaming, sharedAnnotationLink);
  // The one link, made with an empty chart, so it holds no real one.
  StreamingPlugin.beforeUpdate?.({ options: {}, $streaming: {} } as unknown as Chart, { mode: 'none', cancelable: true }, {});
}
