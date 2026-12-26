import { TitleCasePipe } from '@angular/common';
import { Component, computed, inject, input, type OnInit, signal } from '@angular/core';
import { FormField, type FieldTree, required, type SchemaPathTree } from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatListModule } from '@angular/material/list';
import { MatSelectModule } from '@angular/material/select';
import { PluginConfigClientService } from '../../../core/plugin/plugin-config-client.service';
import { AutopilotApiClientService, steeringModes } from '../../../core/signalk/autopilot-api-client.service';
import type { OwnControl } from '../../../core/widget/widget-options';
import { OptionsGridComponent } from '../../../widget-kit/options/layout/options-grid/options-grid.component';
import type { IAutopilotConfig } from '../widget-autopilot.config';

const V1_PLUGIN = 'autopilot';
const V1_PROVIDER = 'Signal K Autopilot';
const V1_MODES = 'standby, auto, wind, route';

/**
 * The autopilot that the widget controls, in its options. It finds which API the server offers, V2 before the V1
 * plugin, and the autopilots there. With the one the user picks, it saves its API, its plugin and its modes.
 */
@Component({
  selector: 'autopilot-option',
  templateUrl: './autopilot-option.component.html',
  styleUrl: './autopilot-option.component.scss',
  imports: [FormField, MatFormFieldModule, MatListModule, MatSelectModule, OptionsGridComponent, TitleCasePipe]
})
export class AutopilotOptionComponent implements OnInit {
  private readonly plugins = inject(PluginConfigClientService);
  private readonly autopilot = inject(AutopilotApiClientService);

  public readonly field = input.required<FieldTree<IAutopilotConfig>>();

  protected readonly config = computed(() => this.field()().value());
  protected readonly instanceField = computed(() => this.field().instanceId as FieldTree<string>);
  protected readonly instances = signal<string[]>([]);
  protected readonly modes = computed(() => {
    const modes = this.config().modes;
    return Array.isArray(modes) ? modes.join(', ') : modes;
  });

  ngOnInit(): void {
    void this.detect();
  }

  /** Finds the API. When none answers (plugin restarting, server unreachable), what was saved stays. */
  private async detect(): Promise<void> {
    const listed = await this.autopilot.listDevices();
    const providers = listed.ok ? Object.values(listed.data) : [];
    if (listed.ok && providers.length) {
      this.instances.set(Object.keys(listed.data));
      this.change({ apiVersion: 'v2', pluginId: providers[0].provider ?? null });
      return;
    }
    const plugin = await this.plugins.getPlugin(V1_PLUGIN);
    if (plugin.ok && plugin.data.state.enabled) {
      this.instances.set(['Default Autopilot']);
      this.change({ apiVersion: 'v1', pluginId: V1_PROVIDER });
      return;
    }
    console.warn('[Autopilot Options] No autopilot detected');
  }

  /** Takes the modes of the autopilot chosen. */
  protected async useModesOf(instance: string): Promise<void> {
    if (!instance) {
      this.change({ modes: '' });
    } else if (this.config().apiVersion === 'v1') {
      this.change({ modes: V1_MODES });
    } else if (this.config().apiVersion === 'v2') {
      const info = await this.autopilot.getInfo(instance);
      if (!info.ok) console.warn(`[Autopilot Options] Could not read the modes of '${instance}': ${info.error.message}`);
      // The user may have chosen another one meanwhile.
      if (this.config().instanceId === instance) this.change({ modes: info.ok ? steeringModes(info.data) : [] });
    }
  }

  private change(change: Partial<IAutopilotConfig>): void {
    this.field()().value.update(config => ({ ...config, ...change }));
  }
}

export const AUTOPILOT: OwnControl = {
  control: AutopilotOptionComponent,
  rules: (field: SchemaPathTree<IAutopilotConfig>) => required(field.instanceId, { message: 'Target Autopilot is required.' })
};
