import { Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import type { IWidgetPluginStatus, TPluginState, WidgetWithPluginStatus } from '../../../core/widget/widget.service';

/** A line of a card's plugin block: what the plugin is for the widget, its name and its state. */
interface PluginRow {
  role: string;
  name: string;
  /** The full name, or the names that a summed-up line counts. */
  title: string;
  state: TPluginState;
  stateText: string;
  /** The plugins its Turn on button turns on; none when there is no button. */
  turnOn: string[] | null;
  /** The page of the server's App Store that its Install link opens; none when there is no link. */
  install: string | null;
}

/** An administrator's action on plugins that a card needs: the step it is at. */
export interface CardWork {
  text: string;
  /** From 1; the last step is the end, where the plugins are on. */
  step: number;
  steps: number;
}

const STATE_TEXT: Record<TPluginState, string> = { on: 'On', off: 'Off', missing: 'Not installed', unknown: 'Unknown' };

/**
 * A widget in the Add Widget list: its icon, name and description, the plugins it needs and, when it cannot be chosen,
 * why. A widget whose plugins are all set sums them up in one line. An administrator turns a plugin on from its line,
 * or opens the server's App Store to install it; while a plugin is turned on, the card shows the steps instead.
 *
 * @example <widget-list-card [widget]="widget" [work]="workOf(widget)" (chosen)="add(widget)" (turnOn)="turnOn($event)" />
 */
@Component({
  selector: 'widget-list-card',
  imports: [MatButtonModule, MatIconModule, MatProgressBarModule],
  templateUrl: './widget-list-card.component.html',
  styleUrl: './widget-list-card.component.scss',
  // A press anywhere on the card chooses it; the button in its head is for the keyboard, and its click comes here too.
  host: { class: 'kip-tappable', '[class.blocked]': '!widget().isDependencyValid', '[class.busy]': '!!work()', '(click)': 'choose()' }
})
export class WidgetListCardComponent {
  public readonly widget = input.required<WidgetWithPluginStatus>();
  /** An action on the plugins this card needs, while it runs. */
  public readonly work = input<CardWork | null>(null);
  /** An action on other plugins runs: this card's buttons wait. */
  public readonly waiting = input(false);
  /** The server's App Store, searched for a plugin by its id: where an administrator installs it. */
  public readonly appStore = input<((plugin: string) => string) | null>(null);
  /** The user chose the widget. A widget that cannot be chosen gives nothing. */
  public readonly chosen = output();
  /** An administrator asks to turn these plugins on. */
  public readonly turnOn = output<string[]>();

  protected readonly rows = computed(() => {
    const { pluginsStatus, verdict, isDependencyValid } = this.widget();
    // Only this session's own steps get a button: an administrator's.
    return pluginRows(pluginsStatus, isDependencyValid, verdict?.kind === 'action' ? this.appStore() ?? (() => null) : null);
  });
  protected readonly canChoose = computed(() => this.widget().isDependencyValid && !this.work());
  protected readonly progress = computed(() => {
    const work = this.work();
    return work ? Math.round((work.step / work.steps) * 100) : 0;
  });

  protected choose(): void {
    if (this.canChoose()) this.chosen.emit();
  }

  protected askTurnOn(event: Event, plugins: string[]): void {
    // The card behind the button would take the press as a choice.
    event.stopPropagation();
    this.turnOn.emit(plugins);
  }

  /** The card behind the link would take the press as a choice. */
  protected keepChoice(event: Event): void {
    event.stopPropagation();
  }
}

/**
 * The lines of the plugin block: one per plugin, or one that sums them up once all are set.
 *
 * @param actions With the App Store's page of a plugin, when this session can turn plugins on and install them; null
 *   when it cannot: no buttons.
 */
function pluginRows(plugins: IWidgetPluginStatus[], allSet: boolean, actions: ((plugin: string) => string | null) | null): PluginRow[] {
  if (plugins.length && allSet) {
    const on = plugins.filter(plugin => plugin.state === 'on').map(plugin => plugin.name);
    return [{
      role: plugins.some(plugin => plugin.required) ? 'Needs' : 'One of',
      name: on.length > 1 ? `${on.length} plugins` : on[0],
      title: on.join(', '),
      state: 'on',
      stateText: on.length > 1 ? 'All on' : 'On',
      turnOn: null,
      install: null
    }];
  }
  const required = plugins.filter(plugin => plugin.required);
  const anyOf = plugins.filter(plugin => !plugin.required);
  // Required plugins are turned on together; an any-of one alone.
  const requiredOff = required.filter(plugin => plugin.state === 'off').map(plugin => plugin.name);
  const row = (plugin: IWidgetPluginStatus, role: string, turnOn: string[]): PluginRow => ({
    role, name: plugin.name, title: plugin.name, state: plugin.state, stateText: STATE_TEXT[plugin.state],
    turnOn: actions && plugin.state === 'off' ? turnOn : null,
    install: actions && plugin.state === 'missing' ? actions(plugin.name) : null
  });
  return [
    ...required.map((plugin, index) => row(plugin, index ? '' : 'Needs', requiredOff)),
    ...anyOf.map((plugin, index) => row(plugin, index ? '' : 'One of', [plugin.name]))
  ];
}
