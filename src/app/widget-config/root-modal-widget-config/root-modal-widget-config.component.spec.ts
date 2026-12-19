import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { UntypedFormControl, UntypedFormGroup } from '@angular/forms';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RootModalWidgetConfigComponent } from './root-modal-widget-config.component';
import { IConversionPathList, UnitsService } from '../../core/services/units.service';
import { AppService } from '../../core/services/app-service';
import { DatasetStreamService } from '../../core/services/dataset-stream.service';
import { ensureTestIconsReady } from '../../../test-helpers/icon-test-utils';
import type { IWidgetSvcConfig } from '../../core/interfaces/widgets-interface';

describe('ModalWidgetComponent', () => {
  let component: RootModalWidgetConfigComponent;
  let fixture: ComponentFixture<RootModalWidgetConfigComponent>;
  const dialogRefSpy = { close: vi.fn() };
  const widgetConfig: IWidgetSvcConfig = {
    charger: { trackedDevices: [], optionsById: {} },
    inverter: { trackedDevices: [], optionsById: {} },
    alternator: { trackedDevices: [], optionsById: {} },
    ac: { trackedDevices: [], optionsById: {} }
  };
  const unitsServiceStub: Pick<UnitsService, 'getConversionsForPath'> = {
    getConversionsForPath: (): IConversionPathList => ({ base: 'unitless', conversions: [] }),
  };
  const datasetStreamStub: Pick<DatasetStreamService, 'list'> = {
    list: () => []
  };
  const appServiceStub: Pick<AppService, 'configurableThemeColors'> = {
    configurableThemeColors: []
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RootModalWidgetConfigComponent],
      providers: [
        { provide: UnitsService, useValue: unitsServiceStub },
        { provide: DatasetStreamService, useValue: datasetStreamStub },
        { provide: AppService, useValue: appServiceStub },
        { provide: MAT_DIALOG_DATA, useValue: widgetConfig },
        { provide: MatDialogRef, useValue: dialogRefSpy },
      ],
    })
      .compileComponents();
  });

  beforeEach(() => {
    dialogRefSpy.close.mockReset();
    ensureTestIconsReady();
    fixture = TestBed.createComponent(RootModalWidgetConfigComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should be created', () => {
    expect(component).toBeTruthy();
  });

  it('shows the Paths tab only when a path is configurable', () => {
    const fixed = { description: 'Engines', path: 'self.propulsion.*', source: 'default', pathType: null, isPathConfigurable: false, sampleTime: 500 };
    const shows = (paths: IWidgetSvcConfig['paths']) => {
      (component as unknown as { widgetConfig: IWidgetSvcConfig }).widgetConfig = { paths };
      return component.hasConfigurablePaths;
    };

    expect(shows(undefined)).toBe(false);
    expect(shows({ devices: fixed })).toBe(false);
    expect(shows({ devices: fixed, acPvPower: { ...fixed, isPathConfigurable: true } })).toBe(true);
    expect(shows([])).toBe(true); // a path list: paths are added from another tab
  });

  it('rejects a tachometer maximum below 1000 rpm', () => {
    const generate = (component as unknown as { generateFormGroups: (data: object) => UntypedFormGroup }).generateFormGroups.bind(component);
    const form = generate({ engineMaxRpm: 500 });
    expect(form.get('engineMaxRpm')!.hasError('min')).toBe(true);
    form.get('engineMaxRpm')!.setValue(3500);
    expect(form.valid).toBe(true);
  });

  it('saves each tracked device once by id, and group members by id, on submit', () => {
    component.formMaster = new UntypedFormGroup({
      charger: new UntypedFormGroup({
        // As KIP 4.8 saved it: one entry per device and source.
        trackedDevices: new UntypedFormControl([
          { id: 'c1', source: 'venus.1', key: 'c1||venus.1' },
          { id: 'c1', source: 'n2k.42', key: 'c1||n2k.42' }
        ]),
        groups: new UntypedFormControl([{ id: 'g', name: 'All', memberIds: ['c1||venus.1', 'c1||n2k.42'], connectionMode: 'parallel' }]),
        optionsById: new UntypedFormControl({})
      }),
      inverter: new UntypedFormGroup({
        trackedDevices: new UntypedFormControl([{ id: 'i2' }, { id: 'i1' }, { id: 'i1' }]),
        optionsById: new UntypedFormControl({})
      }),
      ac: new UntypedFormGroup({
        trackedDevices: new UntypedFormControl([]),
        optionsById: new UntypedFormControl({})
      })
    });

    component.submitConfig();

    expect(dialogRefSpy.close).toHaveBeenCalledTimes(1);
    const submitted = dialogRefSpy.close.mock.calls[0][0] as IWidgetSvcConfig;
    expect(submitted.charger?.trackedDevices).toEqual([{ id: 'c1' }]);
    expect(submitted.charger?.groups?.[0].memberIds).toEqual(['c1']);
    expect(submitted.inverter?.trackedDevices).toEqual([{ id: 'i1' }, { id: 'i2' }]);
    expect(submitted.ac?.trackedDevices).toEqual([]);
  });
});
