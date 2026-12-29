import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { SignalkRequestsService } from '../../core/signalk/signalk-requests.service';
import { ITheme } from '../../core/theme/theme.service';
import { WidgetLayoutComponent } from '../../widget-kit/layout/layout.component';
import { type BooleanControl, BooleanControlComponent } from '../../widget-kit/controls/boolean-control/boolean-control.component';
import { widgetConfig } from '../../widget-kit/runtime/widget-runtime.directive';
import { WidgetDataDirective } from '../../widget-kit/runtime/widget-data.directive';
import { shownValue } from '../../widget-kit/runtime/widget-reading';
import { DEFAULT_CONFIG, type SwitchControl } from './widget-boolean-switch.config';

/** On or off (the last known while stale), or null for no value. */
type ControlReading = Required<Pick<BooleanControl, 'value' | 'stale'>>;

@Component({
  selector: 'widget-boolean-switch',
  templateUrl: './widget-boolean-switch.component.html',
  styleUrls: ['./widget-boolean-switch.component.scss'],
  imports: [BooleanControlComponent, WidgetLayoutComponent]
})
export class WidgetBooleanSwitchComponent {
  // Host2 functional inputs (provided by widget-host2 wrapper)
  public id = input.required<string>();
  public type = input.required<string>();
  public theme = input.required<ITheme>();

  private readonly streams = inject(WidgetDataDirective);

  // Services / directives
  private readonly signalkRequestsService = inject(SignalkRequestsService);

  private readonly config = widgetConfig(DEFAULT_CONFIG);
  /** The reading of each control that has one, by its id. */
  private readonly readings = signal<ReadonlyMap<string, ControlReading>>(new Map());
  protected readonly controls = computed(() =>
    (this.config()?.controls ?? []).map(control => ({ ...control, ...this.readings().get(control.id) })));
  /** Name of the widget's colour. */
  protected readonly colorRole = computed(() => this.config()?.color ?? 'contrast');
  protected readonly title = computed(() => this.config()?.title ?? '');
  protected readonly showTitle = computed(() => this.config()?.showTitle !== false);

  constructor() {
    effect(() => {
      const controls = this.config()?.controls ?? [];
      untracked(() => {
        this.readings.set(new Map());
        for (const control of controls) this.follow(control);
      });
    });
  }

  private follow({ id, numeric }: SwitchControl): void {
    // Not a reading: the user makes the paths, and a value that says nothing leaves the last one.
    this.streams.observe(id, update => {
      const shown = shownValue(update);
      const last = this.readings().get(id);
      // A numeric path that holds neither 1 nor 0 says nothing: the last value stays.
      const saysNothing = numeric && shown != null && shown !== 0 && shown !== 1;
      const known = shown == null ? null : Boolean(shown);
      const value = saysNothing ? last?.value ?? null : known;
      const { stale } = update.staleness;
      if (last?.value !== value || last.stale !== stale) this.readings.update(readings => new Map(readings).set(id, { value, stale }));
    });
  }

  protected operate({ numeric, path }: SwitchControl, value: boolean): void {
    if (!this.config()?.putEnable || !path.path) return;
    const command = numeric ? Number(value) : value;
    this.signalkRequestsService.putRequest(path.path, command, this.id(), `Toggle Widget ${this.title() || 'Switch Panel'}`);
  }
}
