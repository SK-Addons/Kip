import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG: IWidgetSvcConfig = {
  timerLength: -300,
  color: 'contrast',
  playBeeps: true
};

export const OPTIONS: WidgetOptions<IWidgetSvcConfig> = [
  { kind: 'toggle', key: 'playBeeps', label: 'Enable beeps on count down' },
  { kind: 'color', key: 'color', label: 'Color', wide: true }
];
