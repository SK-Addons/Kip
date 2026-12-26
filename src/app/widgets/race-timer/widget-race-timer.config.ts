import type { ConfigOf, WidgetConfig } from '../../core/widget/widget-config';
import type { WidgetOptions } from '../../core/widget/widget-options';

export const DEFAULT_CONFIG = {
  timerLength: -300,
  color: 'contrast',
  playBeeps: true
} satisfies WidgetConfig;

export type RaceTimerConfig = ConfigOf<typeof DEFAULT_CONFIG>;

export const OPTIONS: WidgetOptions<RaceTimerConfig> = [
  {
    kind: 'group', label: 'Sound', options: [
      { kind: 'toggle', key: 'playBeeps', label: 'Enable beeps on count down' }
    ]
  }
];
