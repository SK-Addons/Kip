import { Component, computed, DestroyRef, inject, input, signal, OnInit } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { MatIconRegistry } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { PluginConfigClientService } from '../../../core/plugin/plugin-config-client.service';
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

/** How long the end of an action shows before the cards come back; how often and how long a plugin is waited for. */
const DONE_MS = 1500;
const WAIT_MS = 1000;
const WAIT_TRIES = 10;

const delay = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

@Component({
  selector: 'widgets-list',
  imports: [MatTabsModule, WidgetListCardComponent],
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
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => { this.destroyed = true; });
  }
  private readonly widgets = signal<WidgetWithPluginStatus[]>([]);
  protected readonly categories = ['All', ...this._widgets.categories];
  protected readonly selectedCategory = signal('All');
  protected readonly shownWidgets = computed(() => {
    const category = this.selectedCategory();
    return category === 'All' ? this.widgets() : this.widgets().filter(widget => widget.category === category);
  });

  ngOnInit(): void {
    void this.loadWidgets();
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
    const them = plugins.length > 1 ? 'them' : 'it';
    this.work.set({ plugins, steps: [`Turning on ${named}…`, `Waiting for ${named} to start…`, `${named} is on`], step: 0 });
    try {
      const failed = await this.plugins.enablePlugins(plugins);
      if (this.destroyed) return;
      if (failed.length) {
        this.toast.show(`${failed.join(', ')} could not be turned on. Check ${failed.length > 1 ? 'them' : 'it'} in the Signal K server.`, 0, false, 'problem');
        return;
      }
      this.work.update(work => work && { ...work, step: 1 });
      const started = await this.waitUntilOn(plugins);
      if (this.destroyed) return;
      await this.refresh();
      if (this.destroyed) return;
      if (!started) {
        this.toast.show(`${named} did not start. Check ${them} in the Signal K server.`, 0, false, 'problem');
        return;
      }
      this.work.update(work => work && { ...work, step: 2 });
      await delay(DONE_MS);
    } catch (error) {
      console.error('[WidgetsList] Failed to turn plugins on', error);
      if (!this.destroyed) this.toast.show(`${named} could not be turned on. Please try again.`, 0, false, 'problem');
    } finally {
      this.work.set(null);
    }
  }

  private async waitUntilOn(plugins: string[]): Promise<boolean> {
    for (let attempt = 0; attempt < WAIT_TRIES && !this.destroyed; attempt++) {
      const states = await this.plugins.getPluginStates();
      if (plugins.every(plugin => states?.get(plugin) === true)) return true;
      await delay(WAIT_MS);
    }
    return false;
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
