import { Component, OnDestroy, ElementRef, AfterViewInit, effect, inject, viewChild, signal, input, untracked, computed } from '@angular/core';
import type { IWidgetPath, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { getColors } from '../../core/utils/themeColors.utils';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { IPathUpdate } from '../../core/services/data.service';
import { ITheme } from '../../core/services/app-service';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';
import { textWidthEm } from '../../core/utils/widget-text.util';


@Component({
  selector: 'widget-text',
  templateUrl: './widget-text.component.html',
  styleUrls: ['./widget-text.component.scss'],
  imports: [WidgetTitleComponent]
})
export class WidgetTextComponent implements AfterViewInit, OnDestroy {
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

  private readonly area = viewChild.required<ElementRef<HTMLElement>>('area');
  /** Size of the text area under the title, in px. */
  private readonly areaSize = signal({ width: 0, height: 0 });
  private resizeObserver: ResizeObserver | null = null;
  private readonly dataValue = signal<string | null>(null);
  private streamRegistered = false;

  protected readonly displayName = computed(() => this.normalizedConfig().displayName ?? 'Gauge Label');
  protected readonly valueText = computed(() => this.dataValue() ?? '--');
  private readonly palette = computed(() => getColors(this.normalizedConfig().color ?? 'contrast', this.theme()));
  protected readonly labelColor = computed(() => this.palette().dim);
  protected readonly valueColor = computed(() => this.palette().color);

  /**
   * Line count and font size: the largest text that fits the area, on one line, or wrapped
   * onto two or three lines when that makes it larger (long texts). Each line holds about
   * an equal share of the text.
   */
  private readonly layout = computed(() => {
    const { width, height } = this.areaSize();
    const text = this.valueText();
    const em = textWidthEm(text, 'bold');
    if (!width || !height || !em) return { lines: 1, size: 0 };
    const words = text.trim().split(/\s+/);
    // Lines only break between words: the longest word must fit on a line.
    const longestEm = Math.max(...words.map(w => textWidthEm(w, 'bold')));
    let best = { lines: 1, size: 0 };
    for (let lines = 1; lines <= Math.min(3, words.length); lines++) {
      // Wrapped lines are uneven: allow 15% more width than an equal share.
      const lineEm = Math.max(longestEm, em / lines * (lines > 1 ? 1.15 : 1));
      const size = Math.min(height / (lines * 1.15), width / lineEm);
      if (size > best.size * 1.05) best = { lines, size };
    }
    return { lines: best.lines, size: Math.floor(best.size) };
  });
  protected readonly lines = computed(() => this.layout().lines);
  protected readonly fontSize = computed(() => this.layout().size);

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

  ngAfterViewInit(): void {
    if (typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      this.areaSize.set({ width, height });
    });
    this.resizeObserver.observe(this.area().nativeElement);
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
  }
}
