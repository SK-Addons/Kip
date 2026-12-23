import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { SignalkRequestsService } from '../../core/signalk/signalk-requests.service';
import { ITheme } from '../../core/theme/theme.service';
import { WidgetLayoutComponent } from '../../widget-kit/layout/widget-layout/widget-layout.component';
import { BooleanControlComponent } from '../../widget-kit/controls/boolean-control/boolean-control.component';
import { WidgetRuntimeDirective } from '../../core/widget/widget-runtime.directive';
import { WidgetDataDirective } from '../../core/widget/widget-data.directive';
import type { SwitchControl, SwitchPanelConfig } from './widget-boolean-switch.config';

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

  protected readonly runtime = inject(WidgetRuntimeDirective, { optional: true });
  private readonly streams = inject(WidgetDataDirective, { optional: true });

  // Services / directives
  private readonly signalkRequestsService = inject(SignalkRequestsService);

  private readonly config = computed(() => this.runtime?.options() as SwitchPanelConfig | undefined);
  /** The reading of each control that has one, by its id. */
  private readonly readings = signal<ReadonlyMap<string, boolean | null>>(new Map());
  protected readonly controls = computed(() =>
    (this.config()?.controls ?? []).map(control => ({ ...control, value: this.readings().get(control.id) })));
  /** Name of the widget's colour. */
  protected readonly colorRole = computed(() => this.config()?.color ?? 'contrast');
  protected readonly displayName = computed(() => this.config()?.displayName ?? '');
  protected readonly showTitle = computed(() => this.config()?.showLabel !== false);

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
    this.streams?.observe(id, ({ data: { value } }) => {
      // A numeric path that holds neither 1 nor 0 says nothing: the last reading stays.
      if (numeric && value != null && value !== 0 && value !== 1) return;
      // A path known only by its metadata has an undefined value: no reading either.
      const reading = value == null ? null : Boolean(value);
      if (this.readings().get(id) !== reading) this.readings.update(readings => new Map(readings).set(id, reading));
    });
  }

  protected operate({ numeric, path }: SwitchControl, value: boolean): void {
    if (!this.config()?.putEnable || !path.path) return;
    const command = numeric ? Number(value) : value;
    this.signalkRequestsService.putRequest(path.path, command, this.id(), `Toggle Widget ${this.displayName() || 'Switch Panel'}`);
  }
}
