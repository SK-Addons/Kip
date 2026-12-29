import { groupWidget } from '../kip-ui/widget-host/group-widget/group-widget.definition';
import type { WidgetDefinition } from '../core/widget/widget-definition';
import { acWidget } from './ac/widget-ac.definition';
import { aisRadarWidget } from './ais-radar/widget-ais-radar.definition';
import { alternatorWidget } from './alternator/widget-alternator.definition';
import { anchorAlarmWidget } from './anchor-alarm/widget-anchor-alarm.definition';
import { autopilotWidget } from './autopilot/widget-autopilot.definition';
import { bmsWidget } from './bms/widget-bms.definition';
import { booleanSwitchWidget } from './boolean-switch/widget-boolean-switch.definition';
import { chargerWidget } from './charger/widget-charger.definition';
import { dataChartWidget } from './data-chart/widget-data-chart.definition';
import { datetimeWidget } from './datetime/widget-datetime.definition';
import { engineWidget } from './engine/widget-engine.definition';
import { freeboardskWidget } from './freeboardsk/widget-freeboardsk.definition';
import { gaugeNgCompassWidget } from './gauge-ng-compass/widget-gauge-ng-compass.definition';
import { gaugeNgLinearWidget } from './gauge-ng-linear/widget-gauge-ng-linear.definition';
import { gaugeNgRadialWidget } from './gauge-ng-radial/widget-gauge-ng-radial.definition';
import { gaugeSteelWidget } from './gauge-steel/widget-gauge-steel.definition';
import { heelGaugeWidget } from './heel-gauge/widget-heel-gauge.definition';
import { hoekensAnchorAlarmWidget } from './hoekens-anchor-alarm/widget-hoekens-anchor-alarm.definition';
import { horizonWidget } from './horizon/widget-horizon.definition';
import { iframeWidget } from './iframe/widget-iframe.definition';
import { inverterWidget } from './inverter/widget-inverter.definition';
import { labelWidget } from './label/widget-label.definition';
import { multiStateSwitchWidget } from './multi-state-switch/widget-multi-state-switch.definition';
import { numericWidget } from './numeric/widget-numeric.definition';
import { positionWidget } from './position/widget-position.definition';
import { raceTimerWidget } from './race-timer/widget-race-timer.definition';
import { racerLineWidget } from './racer-line/widget-racer-line.definition';
import { racerTimerWidget } from './racer-timer/widget-racer-timer.definition';
import { racesteerWidget } from './racesteer/widget-racesteer.definition';
import { simpleLinearWidget } from './simple-linear/widget-simple-linear.definition';
import { sliderWidget } from './slider/widget-slider.definition';
import { solarChargerWidget } from './solar-charger/widget-solar-charger.definition';
import { tanksWidget } from './tanks/widget-tanks.definition';
import { textWidget } from './text/widget-text.definition';
import { tutorialWidget } from './tutorial/widget-tutorial.definition';
import { windsteerWidget } from './windsteer/widget-windsteer.definition';
import { windtrendsChartWidget } from './windtrends-chart/widget-windtrends-chart.definition';
import { zonesStatePanelWidget } from './zones-state-panel/widget-zones-state-panel.definition';

/**
 * Every widget of KIP. A widget's folder describes it (its `.definition.ts`); a new one is added here: its import and
 * its entry. The Add Widget dialog lists each category in this order.
 */
export const WIDGET_REGISTRY: readonly WidgetDefinition[] = [
  numericWidget,
  textWidget,
  datetimeWidget,
  positionWidget,
  labelWidget,
  groupWidget,
  booleanSwitchWidget,
  multiStateSwitchWidget,
  zonesStatePanelWidget,
  sliderWidget,
  simpleLinearWidget,
  gaugeNgLinearWidget,
  tanksWidget,
  gaugeNgRadialWidget,
  gaugeNgCompassWidget,
  heelGaugeWidget,
  horizonWidget,
  gaugeSteelWidget,
  engineWidget,
  bmsWidget,
  solarChargerWidget,
  chargerWidget,
  alternatorWidget,
  inverterWidget,
  acWidget,
  windsteerWidget,
  freeboardskWidget,
  autopilotWidget,
  dataChartWidget,
  hoekensAnchorAlarmWidget,
  anchorAlarmWidget,
  aisRadarWidget,
  iframeWidget,
  tutorialWidget,
  racesteerWidget,
  racerLineWidget,
  racerTimerWidget,
  raceTimerWidget,
  windtrendsChartWidget,
];
