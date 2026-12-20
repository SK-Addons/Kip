/**
 * SelectAutopilotComponent
 *
 * Manages Signal K autopilot API detection, instance selection, and configuration.
 *
 * Features:
 * - Detects available autopilot API version (prefers V2, falls back to V1 plugin).
 * - Discovers autopilot instances and supported modes.
 * - Updates the provided reactive form group with API version, plugin ID, and supported modes.
 * - Handles UI state for discovery progress and error overlays.
 * - Provides selection UI for autopilot instance and configuration options.
 *
 * State Management:
 * - Uses Angular signals for API version, available autopilots, plugin ID, discovery progress, and errors.
 * - Updates the reactive form group (`autopilotFormGroup`) with detected values.
 *
 * Methods:
 * - ngOnInit: Initializes the form group and starts API detection.
 * - detectAutopilotApi: Orchestrates API version detection and instance discovery.
 * - checkV2Api: Checks if the V2 API endpoint is available.
 * - discoverV2AutopilotModes: Gets the steering modes of a selected instance (its modes, or its engaged states).
 * - onAutopilotInstanceIdChange: Handles instance selection and updates modes in the form.
 *
 * Usage:
 * - Used in widget configuration to allow users to select and configure autopilot options.
 * - Integrates with Angular Reactive Forms and Material
 */
import { Component, computed, effect, inject, input, OnInit, signal } from '@angular/core';
import { PluginConfigClientService } from '../../core/services/plugin-config-client.service';
import { AutopilotApiClientService, steeringModes, TAutopilotDevices } from '../../core/services/autopilot-api-client.service';
import { FormGroupDirective, UntypedFormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatSelectChange, MatSelectModule } from '@angular/material/select';
import { TitleCasePipe } from '@angular/common';
import { MatInputModule } from '@angular/material/input';
import { MatCard, MatCardContent } from '@angular/material/card';

// Shared constants for API paths and configuration
const API_PATHS = {
  V1_PLUGIN: 'autopilot'
} as const;

@Component({
  selector: 'select-autopilot',
  imports: [ReactiveFormsModule, MatCard, MatCardContent, MatFormFieldModule, MatCheckboxModule, MatSelectModule, MatInputModule, TitleCasePipe],
  templateUrl: './select-autopilot.component.html',
  styleUrl: './select-autopilot.component.scss'
})
export class SelectAutopilotComponent implements OnInit {
readonly formGroupName = input.required<string>();
private readonly _pluginConfig = inject(PluginConfigClientService);
private readonly autopilot = inject(AutopilotApiClientService);

private rootFormGroup = inject(FormGroupDirective);
protected autopilotFormGroup!: UntypedFormGroup;

// API Version Detection
protected apiVersion = signal<'v1' | 'v2' | null>(null);
protected availableAutopilots = signal<TAutopilotDevices>({});
protected autopilotPlugin = signal<string | null>(null);
protected discoveryInProgress = signal<boolean>(false);
protected apiDetectionError = signal<string | null>(null);
protected apInstances = computed(() => {
  const autopilots = this.availableAutopilots();
  return autopilots ? Object.keys(autopilots) : [];
});
protected readonly modes = signal<string | null>(null);
protected readonly pluginId = signal<string | null>(null);

constructor() {
  effect(() => {
    this.autopilotFormGroup?.get('apiVersion')?.setValue(this.apiVersion(), { emitEvent: false });
  });
}

ngOnInit(): void {
  this.autopilotFormGroup = this.rootFormGroup.control.get(this.formGroupName()) as UntypedFormGroup;
  this.modes.set(this.autopilotFormGroup.value.modes || null);
  // Keep the saved version when detection finds nothing (provider restarting, server unreachable).
  this.apiVersion.set(this.autopilotFormGroup.value.apiVersion ?? null);
  this.detectAutopilotApi();
}

/**
   * Detects available autopilot API version and configures endpoints
   *
   * Detection Logic:
   * 1. First attempts V2 API detection via /signalk/v2/api/vessels/self/autopilots
   * 2. If V2 available, discovers autopilot instances and capabilities
   * 3. Falls back to V1 plugin detection (signalk-autopilot)
   * 4. Sets persistent error state if no API found
   *
   * State Management:
   * - Sets discoveryInProgress during detection
   * - Updates apiVersion signal with detected version
   * - Configures v2Endpoints for discovered instances
   * - Handles error overlays for offline state
   *
   * @returns Promise<void> Resolves when detection complete
   * @throws Never throws - all errors handled internally
   */
  private async detectAutopilotApi(): Promise<void> {
    this.discoveryInProgress.set(true);
    console.log('[Autopilot Options] Starting API detection...');

    try {
      // Try V2 API first - check for autopilots endpoint
      const v2Available = await this.checkV2Api();
      // V2 only with at least one autopilot provider; otherwise look for the V1 plugin
      if (v2Available) {
        if (this.availableAutopilots() && Object.keys(this.availableAutopilots()).length > 0) {
          this.apiVersion.set('v2');
          this.autopilotFormGroup.get('apiVersion')?.setValue('v2', { emitEvent: false });
          this.pluginId.set(Object.values(this.availableAutopilots())[0]?.provider ?? null);
          this.autopilotFormGroup.get('pluginId')?.setValue(this.pluginId(), { emitEvent: false });
          this.discoveryInProgress.set(false);
          return;
        } else {
          console.warn('[Autopilot Options] No V2 autopilot provider found');
        }
      }
    } catch (error) {
      console.error('[Autopilot Options] Error checking V2 API, checking V1...', error);
    }

    try {
      // Fall back to V1 plugin detection
      const v1Result = await this._pluginConfig.getPlugin(API_PATHS.V1_PLUGIN);
      const v1Enabled = v1Result.ok && v1Result.data.state.enabled;
      if (v1Enabled) {
        this.apiVersion.set('v1');
        this.autopilotFormGroup.get('apiVersion')?.setValue("v1", { emitEvent: false });
        this.availableAutopilots.set({"Default Autopilot":{"provider":"Signal K Autopilot","isDefault":true}});
        this.pluginId.set("Signal K Autopilot");
        this.autopilotFormGroup.get('pluginId')?.setValue("Signal K Autopilot", { emitEvent: false });
        console.log('[Autopilot Options] V1 API Signal K Autopilot plugin detected');
        this.discoveryInProgress.set(false);
        return;
      }
      console.log('[Autopilot Options] V1 API plugin (signalk-autopilot) not found')
    } catch (error) {
      console.error('[Autopilot Options] V1 plugin detection failed:', error);
    }

    // No API available
    console.warn('[Autopilot Options] No Autopilot detected');
    this.discoveryInProgress.set(false);
  }

  /** V2 is there when the server lists autopilot devices; `{}` means no provider plugin is running. */
  private async checkV2Api(): Promise<boolean> {
    const result = await this.autopilot.listDevices();
    if (!result.ok) {
      console.log(`[Autopilot Options] V2 Autopilot API not available: ${result.error.reason} ${result.error.message}`);
      return false;
    }
    this.availableAutopilots.set(result.data);
    if (Object.keys(result.data).length > 0) {
      console.log('[Autopilot Options] Discovered V2 API autopilot providers:', JSON.stringify(result.data));
    } else {
      console.warn('[Autopilot Options] No V2 autopilot provider plugin found.');
    }
    return true;
  }

  /** The instance's steering modes: its modes, or its engaged states for providers without modes. */
  private async discoverV2AutopilotModes(targetInstance: string): Promise<string[]> {
    this.discoveryInProgress.set(true);
    const info = await this.autopilot.getInfo(targetInstance);
    this.discoveryInProgress.set(false);
    if (!info.ok) {
      console.log(`[Autopilot Options] Could not read the modes of instance '${targetInstance}': ${info.error.message}`);
      return [];
    }
    return steeringModes(info.data);
  }

  protected onAutopilotInstanceIdChange(e: MatSelectChange): void {
    const selectedInstanceId = e.value;
    if (e.value === "") {
      this.modes.set("");
      this.autopilotFormGroup.get('modes')?.setValue("", { emitEvent: false });
      return;
    }
    console.log('[Autopilot Options] Selected Autopilot Instance ID:', selectedInstanceId);
    if (this.apiVersion() === 'v2') {
      this.discoverV2AutopilotModes(selectedInstanceId)
        .then((apModes) => {
          this.modes.set(apModes.join(', '));
          this.autopilotFormGroup.get('modes')?.setValue(apModes, { emitEvent: false });
          console.log('[Autopilot Options] Autopilot plugin supported modes :', apModes.join(', '));
        })
        .catch(error => {
          console.error('[Autopilot Options] Error requesting autopilot modes:', error);
          this.autopilotFormGroup.get('modes')?.setValue([], { emitEvent: false });
        });
    } else if (this.apiVersion() === 'v1') {
      this.modes.set("standby, auto, wind, route");
      this.autopilotFormGroup.get('modes')?.setValue("standby, auto, wind, route", { emitEvent: false });
      console.log("[Autopilot Options] Autopilot mode set to Raymarine v1 API modes: standby, auto, wind, route");
    }
  }
}
