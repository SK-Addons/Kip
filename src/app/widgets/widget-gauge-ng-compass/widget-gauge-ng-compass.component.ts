import { Component, effect, input, inject, untracked, computed, signal } from '@angular/core';
import type { IWidgetPath, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { States } from '../../core/interfaces/signalk-interfaces';
import { getColors } from '../../core/utils/themeColors.utils';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { ITheme } from '../../core/services/app-service';
import { SvgCompassDialComponent } from '../svg-compass-dial/svg-compass-dial.component';
import { UnitsService } from '../../core/services/units.service';

function convertNegToPortDegree(degree: number) {
  if (degree < 0) {
      degree = 360 + degree;
  }
  return degree;
}

@Component({
  selector: 'widget-gauge-ng-compass',
  imports: [SvgCompassDialComponent],
  templateUrl: './widget-gauge-ng-compass.component.html',
  styleUrl: './widget-gauge-ng-compass.component.scss'
})
export class WidgetGaugeNgCompassComponent {
  // Functional Host2 inputs
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  // Inject directives/services
  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetStreamsDirective);
  private readonly units = inject(UnitsService);

  // Static DEFAULT_CONFIG for Host2
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    displayName: 'Gauge Label',
    filterSelfPaths: true,
    paths: {
      gaugePath: {
        description: 'Numeric Data',
        path: null,
        source: null,
        pathType: 'number',
        suppressBootstrapNull: true,
        isPathConfigurable: true,
        showPathSkUnitsFilter: false,
        pathSkUnitsFilter: 'rad',
        showConvertUnitTo: false,
        convertUnitTo: 'deg',
        sampleTime: 500
      }
    },
      supportAutomaticHistoricalSeries: true,
      gauge: {
      type: 'ngRadial',
      subType: 'baseplateCompass', // marineCompass, baseplateCompass
      enableTicks: true,
      compassUseNumbers: false,
      showValueBox: false
    },
    enableTimeout: false,
    color: "contrast",
    dataTimeout: 5
  };

  // Data/state
  /** Angle in degrees; undefined until the first datapoint arrives. */
  protected value = signal<number | null | undefined>(undefined);
  protected shouldRenderGauge = computed(() => this.value() !== undefined);
  private currentState = signal<States>(States.Normal);
  /** Animations start after the first value so the card doesn't spin in on load. */
  private hasFirstValue = signal(false);

  private readonly negToPortPaths = [
    "self.environment.wind.angleApparent",
    "self.environment.wind.angleTrueGround",
    "self.environment.wind.angleTrueWater",
    "self.environment.wind.angleTrueWaterDamped",
    "self.performance.beatAngle",
    "self.performance.gybeAngle",
    "self.performance.targetAngle",
    "self.performance.optimumWindAngle"
  ];

  protected cfg = computed(() => this.runtime.options() ?? WidgetGaugeNgCompassComponent.DEFAULT_CONFIG);
  protected displayName = computed(() => this.cfg().displayName ?? '');
  protected mode = computed(() => this.cfg().gauge?.subType === 'marineCompass' ? 'card' : 'needle');

  protected valueText = computed(() => {
    const v = this.value();
    return v == null ? '--' : v.toFixed(0);
  });

  protected unit = computed(() => {
    const pCfg = (this.cfg().paths as Record<string, IWidgetPath> | undefined)?.['gaugePath'];
    return this.units.getSymbol(pCfg?.convertUnitTo ?? 'deg');
  });

  protected needleColor = computed(() => {
    const theme = this.theme();
    return theme ? getColors(this.cfg().color ?? 'contrast', theme).color : '';
  });

  protected scaleColor = computed(() => {
    const theme = this.theme();
    return theme ? getColors(this.cfg().color ?? 'contrast', theme).dim : '';
  });

  protected valueColor = computed(() => {
    const theme = this.theme();
    if (!theme) return '';
    switch (this.currentState()) {
      case States.Emergency: return theme.zoneEmergency;
      case States.Alarm: return theme.zoneAlarm;
      case States.Warn: return theme.zoneWarn;
      case States.Alert: return theme.zoneAlert;
      default: return getColors(this.cfg().color ?? 'contrast', theme).color;
    }
  });

  protected animationMs = computed(() => {
    if (!this.hasFirstValue()) return 0;
    const pCfg = (this.cfg().paths as Record<string, IWidgetPath> | undefined)?.['gaugePath'];
    return Math.max(0, (pCfg?.sampleTime ?? 500) - 50);
  });

  constructor() {
    // Data effect
    effect(() => {
      const cfg = this.runtime.options();
      const theme = this.theme();
      if (!cfg || !theme) return;
      const pCfg = (cfg.paths as Record<string, IWidgetPath> | undefined)?.['gaugePath'];
      if (!pCfg?.path) return;
      untracked(() => this.streams.observe('gaugePath', pkt => {
        let raw = (pkt?.data?.value as number) ?? null;
        if (raw == null) {
          this.value.set(null);
        } else {
          const gaugePath = pCfg.path;
          if (gaugePath && this.negToPortPaths.includes(gaugePath)) raw = convertNegToPortDegree(raw);
          this.value.set(Math.min(Math.max(raw, 0), 360));
        }
        if (!this.hasFirstValue()) {
          requestAnimationFrame(() => this.hasFirstValue.set(true));
        }
        const newState = (pkt?.state ?? States.Normal) as States;
        if (newState !== this.currentState()) this.currentState.set(newState);
      }));
    });
  }
}
