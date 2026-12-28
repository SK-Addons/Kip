import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, input, linkedSignal, signal, untracked } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { dashboardLabel } from '../../../core/config/config-dashboards';
import { Dashboard } from '../../../core/dashboard/dashboard.service';
import { afterPaint } from '../after-paint.util';
import { KipResizeObserverDirective } from '../../../core/utils/kip-resize-observer.directive';

/** How long (ms) the indicator stays before it fades out, the time to fade in included. */
const SHOWN_MS = 700;
/** Height (px) of an icon's place in the bar. */
const CELL_HEIGHT = 36;
/** Height (px) kept free: a margin of 24 over and under the bar, which never touches the edges, and the bar's own 3 + 3. */
const FREE_HEIGHT = 54;
const MIN_CELLS = 3;
/** The longest slide (in icons) that leaves no hole in the bar: a longer one, in a long list, may. */
const MAX_SLIDE = 6;

/**
 * Shows for a moment, on each change of dashboard, where the active one is in the list: a bar of the dashboards' icons
 * that turns as an endless wheel, behind a pill with the active one's name and icon. Touches pass through it.
 *
 * It stays in the page while hidden, so that the icons slide from the previous dashboard to the new one.
 */
@Component({
  selector: 'dashboard-scroller',
  imports: [MatIconModule, NgTemplateOutlet, KipResizeObserverDirective],
  templateUrl: './dashboard-scroller.component.html',
  styleUrl: './dashboard-scroller.component.scss',
  host: {
    '[style.--cell-height.px]': 'cellHeight',
    '[style.--cells]': 'cells()'
  }
})
export class DashboardScrollerComponent {
  public readonly activePage = input<number | null>();
  public readonly dashboards = input<Dashboard[] | null>();
  /** The change of dashboard does not show: the user has just picked it in a list. */
  public readonly silent = input(false);

  protected readonly cellHeight = CELL_HEIGHT;
  protected readonly visible = signal(false);
  protected readonly height = signal(0);

  private readonly items = computed(() => (this.dashboards() ?? []).map(dashboardLabel));
  protected readonly activeItem = computed(() => this.items()[this.activePage() ?? -1]);
  /** With one dashboard, there is no position to show. Before its height is known, the bar would change size once shown. */
  protected readonly canShow = computed(() => this.height() > 0 && this.items().length > 1 && !!this.activeItem());

  private readonly fitting = computed(() => Math.floor((this.height() - FREE_HEIGHT) / CELL_HEIGHT));

  /**
   * How many icons show at once: as many as the height allows, but no dashboard twice. An odd number, so that the active
   * one is in the middle.
   */
  protected readonly cells = computed(() => {
    const cells = Math.min(this.items().length, this.fitting());
    return Math.max(MIN_CELLS, cells % 2 ? cells : cells - 1);
  });

  /** The height is too small for all the icons: those at the ends fade, as the list goes on. */
  protected readonly cut = computed(() => this.items().length > Math.max(MIN_CELLS, this.fitting()));

  /**
   * The active dashboard's place on the wheel. It has no limits: from the last dashboard to the first, it goes on to the
   * next place instead of back to 0. It takes the shortest way.
   */
  protected readonly place = linkedSignal<{ page: number; count: number }, number>({
    source: () => ({ page: this.activePage() ?? 0, count: this.items().length }),
    computation: ({ page, count }, previous) => {
      if (!previous || previous.source.count !== count) return page;
      const steps = page - previous.source.page;
      return previous.value + (Math.abs(steps) > count / 2 ? steps - Math.sign(steps) * count : steps);
    }
  });

  /** The icons to draw: those that show, and those that show while the wheel turns. */
  protected readonly wheel = computed(() => {
    const items = this.items();
    const reach = Math.floor(this.cells() / 2) + Math.min(MAX_SLIDE, Math.floor(items.length / 2)) + 1;
    return Array.from({ length: 2 * reach + 1 }, (_, i) => {
      const place = this.place() - reach + i;
      const index = ((place % items.length) + items.length) % items.length;
      return { place, icon: items[index].icon };
    });
  });

  constructor() {
    effect(onCleanup => {
      this.activePage(); // each change of dashboard starts its time again
      if (!this.canShow() || untracked(this.silent)) {
        this.visible.set(false);
        return;
      }

      // On a new change before the end, it stays and its time starts again.
      this.visible.set(true);
      // From the frame that draws it, as that can come late on a slow device.
      onCleanup(afterPaint(() => this.visible.set(false), SHOWN_MS));
    });
  }
}
