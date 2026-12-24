import { Component, computed, effect, inject, input, signal } from '@angular/core';
import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { ITheme } from '../../core/services/app-service';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';

export interface TankWidgetConfig extends IWidgetSvcConfig {
  displayName: string;
  liquidColor: string;
  liquidPreset: 'water' | 'fuel' | 'waste' | 'custom';
  tankCapacity: number;
  volumeUnit: 'L' | 'gal';
  showPercentage: boolean;
  showVolume: boolean;
}

@Component({
  selector: 'widget-tank',
  templateUrl: './widget-tank.component.html',
  styleUrl: './widget-tank.component.scss'
})
export class WidgetTankComponent {
  protected readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetStreamsDirective);

  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme | null>();

  public static readonly DEFAULT_CONFIG: TankWidgetConfig = {
    displayName: 'Tank Level',
    filterSelfPaths: true,
    liquidColor: '#0288d1',
    liquidPreset: 'water',
    tankCapacity: 200,
    volumeUnit: 'L',
    showPercentage: true,
    showVolume: true,
    paths: {
      levelPath: {
        description: 'Tank Level (ratio 0 to 1)',
        path: null,
        source: null,
        pathType: 'number',
        isPathConfigurable: true,
        pathRequired: true,
        showPathSkUnitsFilter: true,
        convertUnitTo: 'ratio',
        sampleTime: 1000
      },
      volumePath: {
        description: 'Current Volume (optional)',
        path: null,
        source: null,
        pathType: 'number',
        isPathConfigurable: true,
        pathRequired: false,
        showPathSkUnitsFilter: true,
        convertUnitTo: 'L',
        sampleTime: 1000
      }
    },
    enableTimeout: false,
    dataTimeout: 5
  };

  public activeConfig = computed<TankWidgetConfig>(() => {
    return (this.runtime.options() as TankWidgetConfig) ?? WidgetTankComponent.DEFAULT_CONFIG;
  });

  public currentLevelRatio = signal<number>(0);
  public currentVolumeLiters = signal<number | null>(null);

  constructor() {
    effect(() => {
      const cfg = this.activeConfig();
      if (!cfg?.paths) {
        return;
      }

      this.streams.observe('levelPath', (update) => {
        if (typeof update?.data?.value === 'number') {
          this.currentLevelRatio.set(update.data.value);
        }
      });

      this.streams.observe('volumePath', (update) => {
        if (typeof update?.data?.value === 'number') {
          this.currentVolumeLiters.set(update.data.value);
        } else {
          this.currentVolumeLiters.set(null);
        }
      });
    });
  }

  public activeColor = computed<string>(() => {
    const cfg = this.activeConfig();
    switch (cfg.liquidPreset) {
      case 'water':
        return '#0288d1';
      case 'fuel':
        return '#f57c00';
      case 'waste':
        return '#5d4037';
      default:
        return cfg.liquidColor || '#0288d1';
    }
  });

  public levelPercentage = computed<number>(() => {
    const clamped = Math.max(0, Math.min(1, this.currentLevelRatio()));
    return Math.round(clamped * 100);
  });

  public liquidHeight = computed<number>(() => {
    return (this.levelPercentage() / 100) * 160;
  });

  public liquidY = computed<number>(() => {
    return 180 - this.liquidHeight();
  });

  public formattedVolume = computed<string>(() => {
    const cfg = this.activeConfig();
    const skVol = this.currentVolumeLiters();

    const liters = skVol !== null
      ? skVol
      : (this.levelPercentage() / 100) * (cfg.tankCapacity || 0);

    if (cfg.volumeUnit === 'gal') {
      return `${(liters * 0.264172).toFixed(1)} gal`;
    }
    return `${Math.round(liters)} L`;
  });
}

