import { Component, computed, DestroyRef, inject, input, signal, OnInit } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule, MatIconRegistry } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { InputInUseService } from '../../../core/input/input-in-use.service';
import { tapSeen } from '../../../core/input/tap-feedback.util';
import { PluginConfigClientService } from '../../../core/plugin/plugin-config-client.service';
import { turnOnPlugins } from '../../../core/plugin/turn-on-plugins';
import { SignalKConnectionService } from '../../../core/signalk/signalk-connection.service';
import { ToastService } from '../../../core/ui/toast.service';
import { WidgetWithPluginStatus, WidgetService } from '../../../core/widget/widget.service';
import type { WidgetDefinition } from '../../../core/widget/widget-definition';
import { ChipRowComponent } from '../../shared/chip-row/chip-row.component';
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
  imports: [ChipRowComponent, MatChipsModule, MatFormFieldModule, MatIconModule, MatInputModule, WidgetListCardComponent],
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
  private readonly input = inject(InputInUseService);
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
    this.work.set({ plugins, steps: [`Turning on ${named}…`, `Waiting for ${named} to start…`, `${named} is on`], step: 0 });
    const gone = (): boolean => this.destroyRef.destroyed;
    try {
      const result = await turnOnPlugins(this.plugins, plugins, { onEnabled: () => this.work.update(work => work && { ...work, step: 1 }), cancelled: gone });
      if (gone()) return;
      if ('failed' in result) {
        this.toast.error(`${result.failed.join(', ')} could not be turned on. Check ${result.failed.length > 1 ? 'them' : 'it'} on the server.`);
        return;
      }
      await this.refresh();
      if (gone()) return;
      if (!result.started) {
        this.toast.error(`${named} did not start. Check ${plugins.length > 1 ? 'them' : 'it'} on the server.`);
        return;
      }
      this.work.update(work => work && { ...work, step: 2 });
      await delay(DONE_MS);
    } catch (error) {
      console.error('[WidgetsList] Failed to turn plugins on', error);
      if (!gone()) this.toast.error(`${named} could not be turned on. Try again.`);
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
      if (this.input.isTouch()) await tapSeen();
      await this.choose()(selectedWidget);
    } finally {
      this._chosen = false;
    }
  }
}
