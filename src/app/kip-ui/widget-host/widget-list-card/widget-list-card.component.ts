import { Component, computed, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import type { IWidgetPluginStatus, TPluginState, WidgetWithPluginStatus } from '../../../core/widget/widget.service';

/** A line of a card's plugin block: what the plugin is for the widget, its name and its state. */
interface PluginRow {
  role: string;
  name: string;
  /** The full name, or the names that a summed-up line counts. */
  title: string;
  state: TPluginState;
  stateText: string;
}

const STATE_TEXT: Record<TPluginState, string> = { on: 'On', off: 'Off', missing: 'Not installed', unknown: 'Unknown' };

/**
 * A widget in the Add Widget list: its icon, name and description, the plugins it needs and, when it cannot be chosen,
 * why. A widget whose plugins are all set sums them up in one line.
 *
 * @example <widget-list-card [widget]="widget" (chosen)="add(widget)" />
 */
@Component({
  selector: 'widget-list-card',
  imports: [MatIconModule],
  templateUrl: './widget-list-card.component.html',
  styleUrl: './widget-list-card.component.scss',
  // A press anywhere on the card chooses it; the button in its head is for the keyboard, and its click comes here too.
  host: { '[class.blocked]': '!widget().isDependencyValid', '(click)': 'choose()' }
})
export class WidgetListCardComponent {
  public readonly widget = input.required<WidgetWithPluginStatus>();
  /** The user chose the widget. A widget that cannot be chosen gives nothing. */
  public readonly chosen = output();

  protected readonly rows = computed(() => pluginRows(this.widget().pluginsStatus));

  protected choose(): void {
    if (this.widget().isDependencyValid) this.chosen.emit();
  }
}

function pluginRows(plugins: IWidgetPluginStatus[]): PluginRow[] {
  const required = plugins.filter(plugin => plugin.required);
  const anyOf = plugins.filter(plugin => !plugin.required);
  const allSet = required.every(plugin => plugin.state === 'on') && (!anyOf.length || anyOf.some(plugin => plugin.state === 'on'));
  if (!plugins.length || !allSet) return [...rowsOf(required, 'Needs'), ...rowsOf(anyOf, 'One of')];
  const on = plugins.filter(plugin => plugin.state === 'on').map(plugin => plugin.name);
  return [{
    role: required.length ? 'Needs' : 'One of',
    name: on.length > 1 ? `${on.length} plugins` : on[0],
    title: on.join(', '),
    state: 'on',
    stateText: on.length > 1 ? 'All on' : 'On'
  }];
}

function rowsOf(plugins: IWidgetPluginStatus[], role: string): PluginRow[] {
  return plugins.map((plugin, index) => ({
    role: index ? '' : role, name: plugin.name, title: plugin.name, state: plugin.state, stateText: STATE_TEXT[plugin.state]
  }));
}
