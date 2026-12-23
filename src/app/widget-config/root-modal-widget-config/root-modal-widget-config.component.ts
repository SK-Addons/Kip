import { Component, OnInit, inject, signal, DestroyRef } from '@angular/core';
import { UntypedFormGroup, UntypedFormControl, Validators, UntypedFormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatDialogRef, MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatInputModule } from '@angular/material/input';
import { MatFormFieldModule } from '@angular/material/form-field';

import { DisplayChartOptionsComponent } from '../display-chart-options/display-chart-options.component';
import { DatasetChartOptionsComponent } from '../dataset-chart-options/dataset-chart-options.component';
import { IUnitGroup, UnitsService } from '../../core/data/units.service';
import { ThemeService } from '../../core/theme/theme.service';
import type { IWidgetPath, IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';
import { PathsOptionsComponent } from '../paths-options/paths-options.component';
import { DisplayDatetimeComponent } from '../display-datetime/display-datetime.component';
import { SelectAutopilotComponent } from '../select-autopilot/select-autopilot.component';
import { BmsBankSetupComponent } from '../bms-bank-setup/bms-bank-setup.component';
import { AisTargetOptionsComponent } from '../ais-target-options/ais-target-options.component';
import { SolarChargerSetupComponent } from '../solar-charger-setup/solar-charger-setup.component';
import { ElectricalFamilySetupComponent } from '../electrical-family-setup/electrical-family-setup.component';
import { MatTabsModule } from '@angular/material/tabs';
import { ColorLabelComponent } from '../../widget-kit/options/color-label/color-label.component';
import { normalizeDeviceSelections } from '../../core/utils/tracked-devices.util';
import { MatIconModule } from '@angular/material/icon';
import { ErrorStateMatcher } from '@angular/material/core';
import { InvalidErrorStateMatcher } from '../../widget-kit/options/invalid-error-state-matcher';

@Component({
  selector: 'modal-widget-config',
  templateUrl: './root-modal-widget-config.component.html',
  styleUrls: ['./root-modal-widget-config.component.scss'],
  // Errors show at once: see InvalidErrorStateMatcher.
  providers: [{ provide: ErrorStateMatcher, useClass: InvalidErrorStateMatcher }],
  imports: [FormsModule, ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatTabsModule, MatCheckboxModule, MatSelectModule, MatDividerModule, MatButtonModule, MatIconModule, DisplayDatetimeComponent, DisplayChartOptionsComponent, DatasetChartOptionsComponent, PathsOptionsComponent, SelectAutopilotComponent, AisTargetOptionsComponent, BmsBankSetupComponent, SolarChargerSetupComponent, ElectricalFamilySetupComponent, ColorLabelComponent]
})
export class RootModalWidgetConfigComponent implements OnInit {
  // Property name constants to avoid magic strings
  private static readonly KEY_DISPLAY_SCALE = 'displayScale';
  private static readonly KEY_GAUGE = 'gauge';
  private static readonly KEY_AUTOPILOT = 'autopilot';
  private static readonly KEY_PATHS = 'paths';
  private static readonly KEY_AIS = 'ais';
  private static readonly KEY_CONVERT_UNIT_TO = 'convertUnitTo';
  private dialogRef = inject<MatDialogRef<RootModalWidgetConfigComponent>>(MatDialogRef);
  private fb = inject(UntypedFormBuilder);
  private units = inject(UnitsService);
  private themeService = inject(ThemeService);
  private readonly destroyRef = inject(DestroyRef);
  protected widgetConfig = inject<IWidgetSvcConfig>(MAT_DIALOG_DATA);
  /**
   * Racesteer shares the Wind Steer options but has no compass mode: its laylines follow the
   * polar target angle, it has no course over ground marker, and its only optional corner is TWS.
   */
  protected readonly raceSteerOptions = this.widgetConfig?.laylineEnable !== undefined && this.widgetConfig?.compassModeEnabled === undefined;

  /** Title of the dialog; `DialogService.openWidgetOptions` can set another one. */
  public readonly titleDialog = signal('Widget Options');
  public formMaster!: UntypedFormGroup;
  public unitList: { default?: string, conversions?: IUnitGroup[] } = {};
  public colors: readonly { label: string; value: string }[] = [];
  protected readonly saveDisabled = signal(true);

  ngOnInit() {
    // Defensive guard: if dialog opened without required data, close early to avoid runtime errors.
    if (!this.widgetConfig) {
      console.error("Widget configuration data is missing. Closing dialog.");
      this.dialogRef.close();
      return;
    }
    this.unitList = this.units.getConversionsForPath(''); // array of Group or Groups: "angle", "speed", etc...
    this.formMaster = this.generateFormGroups(this.widgetConfig);
    this.setupWindsteerControlState();
    this.setupWaypointVmgControlState();
    this.setupNeedleStyleControlState();
    this.setupSliderDecimalsControlState();
    this.setupPitchRollControlState();
    this.formMaster.statusChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.saveDisabled.set(this.formMaster.invalid));
    queueMicrotask(() => this.saveDisabled.set(this.formMaster.invalid));
    this.colors = this.themeService.configurableThemeColors;
  }

  /** Racesteer: the waypoint VMG readout needs Next Waypoint. */
  private setupWaypointVmgControlState(): void {
    const waypointEnableControl = this.formMaster.get('waypointEnable') as UntypedFormControl | null;
    const waypointVmgControl = this.formMaster.get('waypointVmgEnable') as UntypedFormControl | null;
    if (!waypointEnableControl || !waypointVmgControl) {
      return;
    }
    const sync = (waypointEnabled: unknown): void => {
      if (waypointEnabled === true) {
        waypointVmgControl.enable({ emitEvent: false });
      } else {
        waypointVmgControl.disable({ emitEvent: false });
      }
    };
    sync(waypointEnableControl.value);
    waypointEnableControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(value => sync(value));
  }

  private setupWindsteerControlState(): void {
    const compassModeControl = this.formMaster.get('compassModeEnabled') as UntypedFormControl | null;
    const courseOverGroundControl = this.formMaster.get('courseOverGroundEnable') as UntypedFormControl | null;
    const waypointEnableControl = this.formMaster.get('waypointEnable') as UntypedFormControl | null;
    const driftEnableControl = this.formMaster.get('driftEnable') as UntypedFormControl | null;

    if (!compassModeControl || !courseOverGroundControl || !waypointEnableControl || !driftEnableControl) {
      return;
    }

    const syncCourseOverGroundDisabledState = (isCompassModeEnabled: unknown): void => {
      if (isCompassModeEnabled === true) {
        courseOverGroundControl.enable({ emitEvent: false });
        waypointEnableControl.enable({ emitEvent: false });
        driftEnableControl.enable({ emitEvent: false });
        return;
      }
      courseOverGroundControl.disable({ emitEvent: false });
      waypointEnableControl.disable({ emitEvent: false });
      driftEnableControl.disable({ emitEvent: false });
    };

    syncCourseOverGroundDisabledState(compassModeControl.value);
    compassModeControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(value => syncCourseOverGroundDisabledState(value));
  }

  /** Needle Style stays visible, disabled while the needle is off (value kept in getRawValue()). */
  private setupNeedleStyleControlState(): void {
    this.linkEnabled('gauge.enableNeedle', 'gauge.needleStyle', v => v === true);
  }

  /** Pitch & Heel: each Reverse Axis option stays visible, disabled while its axis is hidden. */
  private setupPitchRollControlState(): void {
    this.linkEnabled('gauge.showPitch', 'gauge.invertPitch', v => v === true);
    this.linkEnabled('gauge.showRoll', 'gauge.invertRoll', v => v === true);
  }

  /** Slider: decimal places only apply when the value itself is shown; kept (disabled) for percentage or none. */
  private setupSliderDecimalsControlState(): void {
    this.linkEnabled('sliderValueDisplay', 'numDecimal', v => v === 'value');
  }

  /** Enables `targetPath` while `isEnabled` holds for the value of `sourcePath`, and disables it otherwise. */
  private linkEnabled(sourcePath: string, targetPath: string, isEnabled: (value: unknown) => boolean): void {
    const source = this.formMaster.get(sourcePath) as UntypedFormControl | null;
    const target = this.formMaster.get(targetPath) as UntypedFormControl | null;
    if (!source || !target) return;
    const sync = (value: unknown): void => {
      if (isEnabled(value)) {
        target.enable({ emitEvent: false });
      } else {
        target.disable({ emitEvent: false });
      }
    };
    sync(source.value);
    source.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(value => sync(value));
  }

  // Helper to ensure we only treat plain object literals as nested groups and not arrays, dates, etc.
  private isPlainObject(val: unknown): val is Record<string, unknown> {
    return Object.prototype.toString.call(val) === '[object Object]';
  }

  private generateFormGroups(formData: object, parent?: string): UntypedFormGroup {
    const groups = this.fb.group({});

    Object.keys(formData).forEach(key => {
      const value = (formData as Record<string, unknown>)[key];
      // handle Objects (plain objects or arrays explicitly handled below)
      if (value !== null && (Array.isArray(value) || this.isPlainObject(value))) {
        if (key === RootModalWidgetConfigComponent.KEY_DISPLAY_SCALE) {
          groups.addControl(key, this.generateFormGroups(value, key));
        } else if (key === RootModalWidgetConfigComponent.KEY_GAUGE) {
          groups.addControl(key, this.generateFormGroups(value, key));
        } else if (key === RootModalWidgetConfigComponent.KEY_AUTOPILOT) {
          groups.addControl(key, this.generateFormGroups(value, key));
        } else if (key === RootModalWidgetConfigComponent.KEY_AIS) {
          groups.addControl(key, this.generateFormGroups(value, key));
        } else if (key === RootModalWidgetConfigComponent.KEY_PATHS) {
          const pathsValue = value as Record<string, unknown>;
          const pathsGroup = this.fb.group({});
          Object.keys(pathsValue).forEach(pathKey => {
            const pathObj = pathsValue[pathKey] as IWidgetPath;
            if (pathObj) {
              const pathGroup = this.generateFormGroups(pathObj, pathKey);
              if (pathObj.isPathConfigurable === false) {
                pathGroup.disable(); // disables validation,
              }
              pathsGroup.addControl(pathKey, pathGroup);
            }
          });
          groups.addControl(key, pathsGroup);
        } else if (Array.isArray(value)) {
          groups.addControl(key, new UntypedFormControl(value));
        } else {
          groups.addControl(key, this.generateFormGroups(value, key));
        }

        if (parent === RootModalWidgetConfigComponent.KEY_PATHS) {
          groups.addControl(key, this.generateFormGroups(value, key));
        }

      } else {
        // Handle Primitives - property values
        if (parent === RootModalWidgetConfigComponent.KEY_CONVERT_UNIT_TO) {
          // If we are building units list
          const unitConfig = (formData as Record<string, unknown>)[key] as IWidgetPath;
          if (unitConfig && (unitConfig as IWidgetPath).pathType == "number" || ('datasetUUID' in this.widgetConfig)) {
            groups.addControl(key, new UntypedFormControl(value)); //only add control if it's a number or historical graph. Strings and booleans don't have units and conversions yet...
          }
        } else {
          // not building Units list
          // Use switch in case we will need more Required form validator at some point.
          switch (key) {
            case "path": groups.addControl(key, new UntypedFormControl(value));
              break;

            case "datasetUUID": groups.addControl(key, new UntypedFormControl(value, Validators.required));
              break;

            case "engineMaxRpm": groups.addControl(key, new UntypedFormControl(value, Validators.min(1000)));
              break;

            default: groups.addControl(key, new UntypedFormControl(value));
              break;
          }
        }
      }
    });
    return groups;
  }

  get datachartPathControl(): UntypedFormControl {
    return this.formMaster.get('datachartPath') as UntypedFormControl;
  }

  get datachartSourceControl(): UntypedFormControl {
    return this.formMaster.get('datachartSource') as UntypedFormControl;
  }

  get convertUnitToControl(): UntypedFormControl {
    return this.formMaster.get('convertUnitTo') as UntypedFormControl;
  }

  get timeScaleControl(): UntypedFormControl {
    return this.formMaster.get('timeScale') as UntypedFormControl;
  }

  get periodControl(): UntypedFormControl {
    return this.formMaster.get('period') as UntypedFormControl;
  }

  get datasetUUIDToControl(): UntypedFormControl {
    return this.formMaster.get('datasetUUID') as UntypedFormControl;
  }

  get filterSelfPathsToControl(): UntypedFormControl {
    return this.formMaster.get('filterSelfPaths') as UntypedFormControl;
  }

  /**
   * Whether the Paths tab has something to set: at least one configurable path. A widget whose paths are all fixed, such as a device widget's
   * discovery path, has no Paths tab.
   */
  get hasConfigurablePaths(): boolean {
    const paths = this.widgetConfig?.paths;
    if (!paths) return false;
    return Object.values(paths).some(path => path?.isPathConfigurable !== false);
  }

  get dateTimezoneToControl(): UntypedFormControl {
    return this.formMaster.get('dateTimezone') as UntypedFormControl;
  }

  get yScaleSuggestedMaxToControl(): UntypedFormControl {
    return this.formMaster.get('yScaleSuggestedMax') as UntypedFormControl;
  }

  get enableMinMaxScaleLimitToControl(): UntypedFormControl {
    return this.formMaster.get('enableMinMaxScaleLimit') as UntypedFormControl;
  }

  get showDatasetMinimumValueLineToControl(): UntypedFormControl {
    return this.formMaster.get('showDatasetMinimumValueLine') as UntypedFormControl;
  }

  get showDatasetMaximumValueLineToControl(): UntypedFormControl {
    return this.formMaster.get('showDatasetMaximumValueLine') as UntypedFormControl;
  }

  get showDatasetAverageValueLineToControl(): UntypedFormControl {
    return this.formMaster.get('showDatasetAverageValueLine') as UntypedFormControl;
  }

  get startScaleAtZeroToControl(): UntypedFormControl {
    return this.formMaster.get('startScaleAtZero') as UntypedFormControl;
  }

  get showLabelToControl(): UntypedFormControl {
    return this.formMaster.get('showLabel') as UntypedFormControl;
  }

  get showTimeScaleToControl(): UntypedFormControl {
    return this.formMaster.get('showTimeScale') as UntypedFormControl;
  }

  get showYScaleToControl(): UntypedFormControl {
    return this.formMaster.get('showYScale') as UntypedFormControl;
  }

  get yScaleSuggestedMinToControl(): UntypedFormControl {
    return this.formMaster.get('yScaleSuggestedMin') as UntypedFormControl;
  }

  get yScaleMinToControl(): UntypedFormControl {
    return this.formMaster.get('yScaleMin') as UntypedFormControl;
  }

  get yScaleMaxToControl(): UntypedFormControl {
    return this.formMaster.get('yScaleMax') as UntypedFormControl;
  }

  get datasetAverageArrayToControl(): UntypedFormControl {
    return this.formMaster.get('datasetAverageArray') as UntypedFormControl;
  }

  get trackAgainstAverageToControl(): UntypedFormControl {
    return this.formMaster.get('trackAgainstAverage') as UntypedFormControl;
  }

  get showDataPointsToControl(): UntypedFormControl {
    return this.formMaster.get('showDataPoints') as UntypedFormControl;
  }

  get showAverageDataToControl(): UntypedFormControl {
    return this.formMaster.get('showAverageData') as UntypedFormControl;
  }
  get displayNameToControl(): UntypedFormControl {
    return this.formMaster.get('displayName') as UntypedFormControl;
  }

  get numDecimalToControl(): UntypedFormControl {
    return this.formMaster.get('numDecimal') as UntypedFormControl;
  }

  get verticalChartToControl(): UntypedFormControl {
    return this.formMaster.get('verticalChart') as UntypedFormControl;
  }

  get inverseYAxisToControl(): UntypedFormControl {
    return this.formMaster.get('inverseYAxis') as UntypedFormControl;
  }

  get colorToControl(): UntypedFormControl {
    return this.formMaster.get('color') as UntypedFormControl;
  }

  get dateFormatToControl(): UntypedFormControl {
    return this.formMaster.get('dateFormat') as UntypedFormControl;
  }

  submitConfig() {
    const nextConfig = this.formMaster.getRawValue() as IWidgetSvcConfig;
    normalizeDeviceSelections(nextConfig);
    this.dialogRef.close(nextConfig);
  }
}
