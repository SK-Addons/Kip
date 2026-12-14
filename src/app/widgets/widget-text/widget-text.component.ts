import { Component, effect, inject, signal, input, untracked, computed } from '@angular/core';
import type { IWidgetPath, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { getColors } from '../../core/utils/themeColors.utils';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { IPathUpdate } from '../../core/services/data.service';
import { ITheme } from '../../core/services/app-service';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';
import { wrapCandidates } from '../../core/utils/widget-text.util';
import { WidgetFitTextComponent } from '../../core/components/widget-fit-text/widget-fit-text.component';


@Component({
  selector: 'widget-text',
  templateUrl: './widget-text.component.html',
  styleUrls: ['./widget-text.component.scss'],
  imports: [WidgetTitleComponent, WidgetFitTextComponent]
})
export class WidgetTextComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    displayName: 'Gauge Label',
    filterSelfPaths: true,
    paths: {
      "stringPath": {
        description: "String Data",
        path: null,
        source: null,
        pathType: "string",
        isPathConfigurable: true,
        sampleTime: 500
      }
    },
    color: 'contrast',
    enableTimeout: false,
    dataTimeout: 5
  };
  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly stream = inject(WidgetStreamsDirective);
  private readonly normalizedConfig = computed<IWidgetSvcConfig>(() => this.runtime.options() ?? WidgetTextComponent.DEFAULT_CONFIG);
  private readonly stringPathConfig = computed<IWidgetPath | undefined>(() => {
    const paths = this.normalizedConfig().paths as Record<string, IWidgetPath> | undefined;
    return paths?.stringPath;
  });

  private readonly dataValue = signal<string | null>(null);
  private streamRegistered = false;

  protected readonly displayName = computed(() => this.normalizedConfig().displayName ?? 'Gauge Label');
  protected readonly valueText = computed(() => this.dataValue() ?? '--');
  private readonly palette = computed(() => getColors(this.normalizedConfig().color ?? 'contrast', this.theme()));
  protected readonly labelColor = computed(() => this.palette().dim);
  protected readonly valueColor = computed(() => this.palette().color);

  /**
   * Line arrangements for widget-fit-text: the text on one line, or spread over two or three
   * (long texts) when that makes it larger.
   */
  protected readonly candidates = computed(() => wrapCandidates(this.valueText(), 3));

  constructor() {
    effect(() => {
      const pathCfg = this.stringPathConfig();
      untracked(() => {
        if (this.streamRegistered || !pathCfg?.path) return;
        // Any value type is shown as text (numbers and booleans too), as the canvas version did.
        this.stream.observe('stringPath', (newValue: IPathUpdate) => {
          const v = newValue.data.value;
          this.dataValue.set(v == null ? null : String(v));
        });
        this.streamRegistered = true;
      });
    });
  }
}
