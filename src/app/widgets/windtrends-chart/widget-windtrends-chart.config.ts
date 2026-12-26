import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  filterSelfPaths: true,
  color: 'blue',
  directionStyle: 'wave' as 'wave' | 'bars',
  timeScale: 'Last 30 Minutes'
} satisfies WidgetConfig;

export type WindtrendsChartConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<WindtrendsChartConfig> = [
  {
    kind: 'group', section: 'layout', hint: 'Wind Trends can be pre-filled with historical data from the Signal K History API. See Help, History API.', options: [
      {
        kind: 'select', key: 'directionStyle', label: 'Wind Direction Style', wide: true,
        choices: [{ value: 'wave', label: 'Wave' }, { value: 'bars', label: 'Bars' }]
      },
      {
        kind: 'select', key: 'timeScale', label: 'Scale Span', wide: true,
        choices: [
          { value: 'Last Minute', label: '1 Minute' },
          { value: 'Last 5 Minutes', label: '5 Minutes' },
          { value: 'Last 30 Minutes', label: '30 Minutes' }
        ]
      }
    ]
  }
];
