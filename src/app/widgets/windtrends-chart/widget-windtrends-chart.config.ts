import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  filterSelfPaths: true,
  color: 'contrast',
  timeScale: 'Last 30 Minutes'
};

export const OPTIONS: WidgetOptions<IWidgetSvcConfig> = [
  { kind: 'color', key: 'color', label: 'Color', wide: true },
  {
    kind: 'select', key: 'timeScale', label: 'Scale Span', wide: true,
    choices: [
      { value: 'Last Minute', label: '1 Minute' },
      { value: 'Last 5 Minutes', label: '5 Minutes' },
      { value: 'Last 30 Minutes', label: '30 Minutes' }
    ]
  },
  { kind: 'hint', text: 'Wind Trends can be pre-filled with historical data from the Signal K History API. See Help, History API.' }
];
