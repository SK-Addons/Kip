import { afterNextRender, Component, computed, DestroyRef, type ElementRef, inject, input, signal, OnInit, viewChild } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule, MatIconRegistry } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { KipResizeObserverDirective } from '../../../core/utils/kip-resize-observer.directive';
import { PluginConfigClientService } from '../../../core/plugin/plugin-config-client.service';
import { turnOnPlugins } from '../../../core/plugin/turn-on-plugins';
import { SignalKConnectionService } from '../../../core/signalk/signalk-connection.service';
import { ToastService } from '../../../core/ui/toast.service';
import { WidgetWithPluginStatus, WidgetService } from '../../../core/widget/widget.service';
import type { WidgetDefinition } from '../../../core/widget/widget-definition';
import { type CardWork, WidgetListCardComponent } from '../widget-list-card/widget-list-card.component';

/** An administrator's action on plugins, and the step it is at: every card that needs one of them shows it. */
interface PluginWork {
  plugins: string[];
  steps: string[];
  /** Index in `steps`. */
  step: number;
}

/** How long the end of an action shows before the cards come back. */
const DONE_MS = 1500;

const delay = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

@Component({
  selector: 'widgets-list',
  imports: [MatButtonModule, MatChipsModule, MatFormFieldModule, MatIconModule, MatInputModule, KipResizeObserverDirective, WidgetListCardComponent],
  templateUrl: './widgets-list.component.html',
  styleUrl: './widgets-list.component.scss',
  // Back from the App Store, maybe with a plugin installed: the cards are read again.
  host: { '(window:focus)': 'onReturn()' }
})
export class WidgetsListComponent implements OnInit {
  /** Handles the chosen widget. The list stays open: whoever opened it moves on or closes it. */
  public readonly choose = input.required<(widget: WidgetDefinition) => Promise<void>>();
  private readonly iconRegistry = inject(MatIconRegistry);
  private readonly sanitizer = inject(DomSanitizer);
  private _chosen = false;
  private readonly _widgets = inject(WidgetService);
  private readonly plugins = inject(PluginConfigClientService);
  private readonly toast = inject(ToastService);
  protected readonly work = signal<PluginWork | null>(null);
  private readonly connection = inject(SignalKConnectionService);
  /** The App Store of the server's admin, searched for a plugin by its id (it is in the name of its package). */
  protected readonly appStore = (plugin: string): string =>
    `${this.connection.serverUrl}/admin/#/apps/store?q=${encodeURIComponent(plugin)}`;
  private readonly destroyRef = inject(DestroyRef);
  /** The widgets with their plugins' states; null until read. */
  private readonly widgets = signal<WidgetWithPluginStatus[] | null>(null);
  protected readonly loaded = computed(() => this.widgets() !== null);
  protected readonly categories = this._widgets.categories;
  /** The category chosen; none shows every widget. */
  protected readonly category = signal<string | null>(null);
  protected readonly query = signal('');
  protected readonly shownWidgets = computed(() => {
    const category = this.category();
    const words = this.query().trim().toLowerCase();
    return (this.widgets() ?? []).filter(widget => (!category || widget.category === category)
      && (!words || [widget.name, widget.description, widget.category].some(text => text.toLowerCase().includes(words))));
  });
  private readonly row = viewChild.required<ElementRef<HTMLElement>>('row');
  /** Chips hidden on the left of the row, or on its right: their arrow shows. */
  protected readonly moreLeft = signal(false);
  protected readonly moreRight = signal(false);

  constructor() {
    // Its scroll is listened to outside the template: a scroll event would otherwise check the list at every frame, while
    // the arrows change only when a side starts or stops hiding chips.
    afterNextRender(() => {
      const row = this.row().nativeElement;
      const measure = (): void => this.measure();
      row.addEventListener('scroll', measure, { passive: true });
      this.destroyRef.onDestroy(() => row.removeEventListener('scroll', measure));
    });
  }

  ngOnInit(): void {
    void this.loadWidgets();
  }

  /** Which sides of the row of categories hide chips. */
  protected measure(): void {
    const { scrollLeft, clientWidth, scrollWidth } = this.row().nativeElement;
    this.moreLeft.set(scrollLeft > 1);
    this.moreRight.set(scrollLeft + clientWidth < scrollWidth - 1);
  }

  /** Scrolls the row of categories by most of its width. */
  protected scrollCategories(direction: -1 | 1): void {
    const row = this.row().nativeElement;
    row.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: 'smooth' });
  }

  private async loadWidgets(): Promise<void> {
    const widgets = await this._widgets.getKipWidgetsWithStatus();
    // The icons are in the definitions, part of KIP's own code: safe to show as they are.
    for (const { selector, icon } of widgets) {
      this.iconRegistry.addSvgIconLiteral(selector, this.sanitizer.bypassSecurityTrustHtml(icon));
    }
    this.widgets.set(widgets);
  }

  /** The step of the action that a card shows: when the card needs one of its plugins. */
  protected workOf(widget: WidgetWithPluginStatus): CardWork | null {
    const work = this.work();
    if (!work || !widget.pluginsStatus.some(plugin => work.plugins.includes(plugin.name))) return null;
    const last = work.step === work.steps.length - 1;
    // The end: ready to add only once nothing else blocks the widget, which can need more than these plugins.
    const text = last && widget.isDependencyValid ? `${work.steps[work.step]} · ready to add` : work.steps[work.step];
    return { text, step: work.step + 1, steps: work.steps.length };
  }

  /**
   * Turns plugins on for an administrator, then waits for them to start. Every card that needs one of them shows the
   * steps; other actions wait. Once they are on, the cards come back, read again. Closing the list stops it.
   */
  protected async turnOn(plugins: string[]): Promise<void> {
    if (this.work()) return;
    const named = plugins.join(', ');
    this.work.set({ plugins, steps: [`Turning on ${named}…`, `Waiting for ${named} to start…`, `${named} is on`], step: 0 });
    const gone = (): boolean => this.destroyRef.destroyed;
    try {
      const result = await turnOnPlugins(this.plugins, plugins, { onEnabled: () => this.work.update(work => work && { ...work, step: 1 }), cancelled: gone });
      if (gone()) return;
      if ('failed' in result) {
        this.toast.show(`${result.failed.join(', ')} could not be turned on. Check ${result.failed.length > 1 ? 'them' : 'it'} in the Signal K server.`, 0, false, 'problem');
        return;
      }
      await this.refresh();
      if (gone()) return;
      if (!result.started) {
        this.toast.show(`${named} did not start. Check ${plugins.length > 1 ? 'them' : 'it'} in the Signal K server.`, 0, false, 'problem');
        return;
      }
      this.work.update(work => work && { ...work, step: 2 });
      await delay(DONE_MS);
    } catch (error) {
      console.error('[WidgetsList] Failed to turn plugins on', error);
      if (!gone()) this.toast.show(`${named} could not be turned on. Please try again.`, 0, false, 'problem');
    } finally {
      this.work.set(null);
    }
  }

  protected onReturn(): void {
    if (!this.work()) void this.refresh();
  }

  /** The plugins' states read again. */
  private async refresh(): Promise<void> {
    this.widgets.set(await this._widgets.getKipWidgetsWithStatus());
  }

  protected async onSelectWidget(selectedWidget: WidgetWithPluginStatus): Promise<void> {
    // A disabled card can be activated with the keyboard; a second choice can come while the first is handled; an action
    // on plugins makes the choices wait.
    if (!selectedWidget.isDependencyValid || this._chosen || this.work()) return;
    this._chosen = true;
    try {
      await this.choose()(selectedWidget);
    } finally {
      this._chosen = false;
    }
  }
}
