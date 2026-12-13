import { AfterViewInit, Component, computed, ElementRef, inject, input, OnDestroy, signal, viewChild } from '@angular/core';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { ITheme } from '../../core/services/app-service';
import { getColors } from '../../core/utils/themeColors.utils';
import { textWidthEm } from '../../core/utils/widget-text.util';

@Component({
  selector: 'widget-label',
  templateUrl: './widget-label.component.html',
  styleUrl: './widget-label.component.scss'
})
export class WidgetLabelComponent implements AfterViewInit, OnDestroy {
  // Functional inputs
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  // Runtime directive
  protected readonly runtime = inject(WidgetRuntimeDirective);

  // Static default config (legacy parity)
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    displayName: 'Static Label',
    color: 'green',
    bgColor: 'grey',
    noColor: false,
    noBgColor: true,
    wordWrap: false
  };

  private readonly area = viewChild.required<ElementRef<HTMLElement>>('area');
  /** Size of the text area, in px. */
  private readonly areaSize = signal({ width: 0, height: 0 });
  private resizeObserver: ResizeObserver | null = null;

  // Text and colours follow the configuration and the theme as they change.
  protected readonly text = computed(() => this.runtime.options()?.displayName || '');
  protected readonly fgColor = computed(() => getColors(this.runtime.options()?.color ?? 'contrast', this.theme()).color);
  protected readonly bgColor = computed(() => getColors(this.runtime.options()?.bgColor ?? 'grey', this.theme()).color);
  protected readonly showBackground = computed(() => !this.runtime.options()?.noBgColor);

  protected readonly wordWrap = computed(() => !!this.runtime.options()?.wordWrap);

  /**
   * Lines and font size: the largest text that fits the area. One line, or with Word wrap, the
   * words split into the number of lines that gives the largest text. The lines are built here
   * (not left to the browser's wrapping), so a given tile size always gives the same layout.
   */
  private readonly layout = computed(() => {
    const { width, height } = this.areaSize();
    const text = this.text().trim();
    if (!width || !height || !text) return { lines: [text], size: 0 };
    const words = text.split(/\s+/);
    const space = textWidthEm(' ', 'bold');
    const widths = words.map(w => textWidthEm(w, 'bold'));
    const total = widths.reduce((a, b) => a + b, 0) + space * (words.length - 1);
    // Split into about `count` lines of equal width, filling each line up to its share.
    const split = (count: number): string[] => {
      const target = total / count;
      const lines: string[][] = [[]];
      let lineEm = 0;
      words.forEach((word, i) => {
        const add = (lines[lines.length - 1].length ? space : 0) + widths[i];
        if (lines[lines.length - 1].length && lineEm + add / 2 > target && lines.length < count) {
          lines.push([]);
          lineEm = 0;
        }
        lineEm += (lines[lines.length - 1].length ? space : 0) + widths[i];
        lines[lines.length - 1].push(word);
      });
      return lines.map(line => line.join(' '));
    };
    let best = { lines: [text], size: 0 };
    const maxLines = this.wordWrap() ? words.length : 1;
    for (let count = 1; count <= maxLines; count++) {
      const lines = split(count);
      // 2% margin so the measured width never exceeds the area.
      const lineEm = Math.max(...lines.map(line => textWidthEm(line, 'bold'))) * 1.02;
      const size = Math.min(height / (lines.length * 1.15), width / lineEm);
      if (size > best.size) best = { lines, size };
    }
    return { lines: best.lines, size: Math.floor(best.size) };
  });
  protected readonly lines = computed(() => this.layout().lines);
  protected readonly fontSize = computed(() => this.layout().size);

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
