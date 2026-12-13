import { Component, inject, effect, signal, untracked, input, computed } from '@angular/core';
import { getColors } from '../../core/utils/themeColors.utils';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import type { IWidgetPath, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { ITheme } from '../../core/services/app-service';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';
import { textWidthEm } from '../../core/utils/widget-text.util';

@Component({
  selector: 'widget-position',
  templateUrl: './widget-position.component.html',
  styleUrls: ['./widget-position.component.scss'],
  imports: [WidgetTitleComponent]
})
export class WidgetPositionComponent {
  // Functional Host2 inputs provided by dashboard container
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  // Directives/services
  protected readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetStreamsDirective);

  // Value state
  protected readonly latPos = signal('');
  protected readonly longPos = signal('');
  private readonly normalizedConfig = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetPositionComponent.DEFAULT_CONFIG);
  private readonly positionPaths = computed<Record<string, IWidgetPath>>(() => (this.normalizedConfig().paths as Record<string, IWidgetPath> | undefined) ?? {});

  // Static default config cloned from legacy implementation
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    supportAutomaticHistoricalSeries: false,
    displayName: 'Position',
    filterSelfPaths: true,
    paths: {
      longPath: {
        description: 'Longitude',
        path: 'self.navigation.position.longitude',
        source: 'default',
        pathType: 'number',
        isPathConfigurable: true,
        convertUnitTo: 'longitudeMin',
        showPathSkUnitsFilter: true,
        pathSkUnitsFilter: null,
        sampleTime: 500
      },
      latPath: {
        description: 'Latitude',
        path: 'self.navigation.position.latitude',
        source: 'default',
        pathType: 'number',
        isPathConfigurable: true,
        convertUnitTo: 'latitudeMin',
        showPathSkUnitsFilter: true,
        pathSkUnitsFilter: null,
        sampleTime: 500
      }
    },
    color: 'contrast',
    enableTimeout: false,
    dataTimeout: 5
  };

  protected readonly displayName = computed(() => this.normalizedConfig().displayName || 'Position');
  private readonly palette = computed(() => getColors(this.normalizedConfig().color ?? 'contrast', this.theme()));
  protected readonly labelColor = computed(() => this.palette().dim);
  protected readonly valueColor = computed(() => this.palette().color);
  /** Widest line in em (digits measured as 8, so the size doesn't jump), for the fit-to-width size. */
  protected readonly valueEm = computed(() => Math.max(1,
    ...[this.latPos() || '--', this.longPos() || '--'].map(text => textWidthEm(text.replace(/\d/g, '8'), 'bold'))));

  constructor() {
    // Observe longitude path
    effect(() => {
      const pathCfg = this.positionPaths()['longPath'];
      if (!pathCfg?.path) return;
      untracked(() => this.streams.observe('longPath', pkt => {
        const val = pkt?.data?.value as number | null;
        if (val === null || val === undefined) this.longPos.set('');
        else if (pathCfg.convertUnitTo === 'pdeg') this.longPos.set((val as number).toFixed(6) + '°');
        else this.longPos.set(String(val));
      }));
    });

    // Observe latitude path
    effect(() => {
      const pathCfg = this.positionPaths()['latPath'];
      if (!pathCfg?.path) return;
      untracked(() => this.streams.observe('latPath', pkt => {
        const val = pkt?.data?.value as number | null;
        if (val === null || val === undefined) this.latPos.set('');
        else if (pathCfg.convertUnitTo === 'pdeg') this.latPos.set((val as number).toFixed(7) + '°');
        else this.latPos.set(String(val));
      }));
    });
  }
}
