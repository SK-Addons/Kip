import { Component, effect, inject, signal, input, computed, untracked } from '@angular/core';
import { formatDate } from '@angular/common';
import type { IWidgetPath, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { getColors } from '../../core/utils/themeColors.utils';
import { WidgetRuntimeDirective } from '../../core/directives/widget-runtime.directive';
import { WidgetStreamsDirective } from '../../core/directives/widget-streams.directive';
import { ITheme } from '../../core/services/app-service';
import { WidgetTitleComponent } from '../../core/components/widget-title/widget-title.component';
import { fitLines, textWidthEm } from '../../core/utils/widget-text.util';
import { KipResizeObserverDirective } from '../../core/directives/kip-resize-observer.directive';

@Component({
  selector: 'widget-datetime',
  templateUrl: './widget-datetime.component.html',
  styleUrls: ['./widget-datetime.component.scss'],
  imports: [WidgetTitleComponent, KipResizeObserverDirective]
})
export class WidgetDatetimeComponent {
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private readonly runtime = inject(WidgetRuntimeDirective);
  private readonly streams = inject(WidgetStreamsDirective);

  // Static DEFAULT_CONFIG for Host2
  public static readonly DEFAULT_CONFIG: IWidgetSvcConfig = {
    displayName: 'Time Label',
    filterSelfPaths: true,
    paths: {
      gaugePath: {
        description: 'Date / Time',
        path: null,
        source: null,
        pathType: 'Date',
        isPathConfigurable: true,
        sampleTime: 1000
      }
    },
    dateFormat: 'dd/MM/yyyy HH:mm:ss',
    dateTimezone: 'Atlantic/Azores',
    color: 'contrast',
    enableTimeout: false,
    dataTimeout: 5
  };

  /** Size of the text area under the title, in px. */
  protected readonly areaSize = signal({ width: 0, height: 0 });
  protected dataValue = signal<string | null>(null);

  protected displayName = computed(() => this.runtime.options()?.displayName ?? 'Time Label');
  protected dateFormat = computed(() => this.runtime.options()?.dateFormat ?? 'dd/MM/yyyy HH:mm:ss');
  protected dateTimezone = computed(() => this.runtime.options()?.dateTimezone ?? 'System Timezone -');
  /** Timezone for formatDate: the configured zone's abbreviation or GMT offset ('' for the system zone). */
  private readonly timeZoneGMT = computed(() => this.getGMTOffset(this.dateTimezone()));
  private readonly palette = computed(() => getColors(this.runtime.options()?.color ?? 'contrast', this.theme()));
  protected readonly labelColor = computed(() => this.palette().dim);
  protected readonly valueColor = computed(() => this.palette().color);

  /** The date / time in the configured format and timezone. */
  protected readonly valueText = computed(() => {
    const cur = this.dataValue();
    if (!cur || isNaN(Date.parse(cur))) return '--';
    try {
      return formatDate(cur, this.dateFormat(), 'en-US', this.timeZoneGMT());
    } catch (error) {
      console.log('[Date Time Widget]: ' + String(error));
      return String(error);
    }
  });

  /**
   * Lines and font size: the reading on one line, or split at a space onto two lines (a date over
   * a time) when that makes the text larger; as large as the area allows.
   */
  protected readonly layout = computed(() => {
    const { width, height } = this.areaSize();
    const text = this.valueText();
    const fit = (lines: string[]) => fitLines(lines, width, height, 'bold');
    // Break before the time (the first word with a colon), so the date sits over the time;
    // without one, at the space that best balances the two lines.
    const words = text.split(' ');
    let at = words.findIndex((word, i) => i > 0 && /\d:\d/.test(word));
    if (at < 0) {
      let gap = Infinity;
      for (let i = 1; i < words.length; i++) {
        const g = Math.abs(textWidthEm(words.slice(0, i).join(' ')) - textWidthEm(words.slice(i).join(' ')));
        if (g < gap) { gap = g; at = i; }
      }
    }
    const lines = at > 0 ? [words.slice(0, at).join(' '), words.slice(at).join(' ')] : [text];
    const split = { lines, size: lines.length > 1 ? fit(lines) : 0 };
    const single = { lines: [text], size: fit([text]) };
    const best = split.size > single.size * 1.05 ? split : single;
    return { lines: best.lines, size: width && height ? Math.floor(best.size) : 0 };
  });

  constructor() {
    effect(() => {
      const cfg = this.runtime.options();
      const theme = this.theme();
      if (!cfg || !theme) return;
      untracked(() => {
        const pathCfg = (cfg.paths as Record<string, IWidgetPath> | undefined)?.['gaugePath'];
        if (!pathCfg?.path) return; // wait for path
        // Subscribe once per config change
        this.streams.observe('gaugePath', pkt => this.dataValue.set(pkt?.data?.value as string ?? null));
      });
    });
  }

  private getGMTOffset(timeZone: string): string {
    try {
      if (timeZone === 'System Timezone -') return '';
      const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone,
        timeZoneName: 'short'
      });
      const parts = formatter.formatToParts(new Date());
      const timeZonePart = parts.find(part => part.type === 'timeZoneName');
      return timeZonePart ? timeZonePart.value : 'GMT';
    } catch (error) {
      console.error(`Error getting GMT offset for timezone "${timeZone}":`, error);
      return 'GMT';
    }
  }
}
