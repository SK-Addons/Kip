import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Subject } from 'rxjs';
import { FormGroupDirective, UntypedFormArray, UntypedFormControl, UntypedFormGroup } from '@angular/forms';
import { ElectricalFamilySetupComponent } from './electrical-family-setup.component';
import { PathDiscoveryService } from '../../core/services/path-discovery.service';
import { DataService } from '../../core/services/data.service';

interface FamilyCase {
  formGroupName: 'charger' | 'inverter' | 'alternator' | 'ac';
  setupLabel: string;
  discoveryId: string;
  discoveryPattern: string;
  familyRegex: string;
  pathPrefix: string;
  path: string;
  deviceId: string;
}

describe('ElectricalFamilySetupComponent', () => {
  let fixture: ComponentFixture<ElectricalFamilySetupComponent>;
  let component: ElectricalFamilySetupComponent;
  let root: UntypedFormGroup;

  const discoveryChanges$ = new Subject<{ type: 'add' | 'remove'; path: string }>();
  const activePaths = new Set<string>();

  const familyCases: FamilyCase[] = [
    {
      formGroupName: 'charger', setupLabel: 'Charger', discoveryId: 'electrical-chargers',
      discoveryPattern: 'self.electrical.charger*', familyRegex: 'self\\.electrical\\.chargers?\\.([^.]+)(?:\\.|$)',
      pathPrefix: 'electrical.charger', path: 'self.electrical.chargers.house.dc.voltage', deviceId: 'house'
    },
    {
      formGroupName: 'inverter', setupLabel: 'Inverter', discoveryId: 'electrical-inverters',
      discoveryPattern: 'self.electrical.inverter*', familyRegex: 'self\\.electrical\\.inverters?\\.([^.]+)(?:\\.|$)',
      pathPrefix: 'electrical.inverter', path: 'self.electrical.inverters.house.dc.voltage', deviceId: 'house'
    },
    {
      formGroupName: 'alternator', setupLabel: 'Alternator', discoveryId: 'electrical-alternators',
      discoveryPattern: 'self.electrical.alternator*', familyRegex: 'self\\.electrical\\.alternators?\\.([^.]+)(?:\\.|$)',
      pathPrefix: 'electrical.alternator', path: 'self.electrical.alternators.main.output.voltage', deviceId: 'main'
    },
    {
      formGroupName: 'ac', setupLabel: 'AC', discoveryId: 'electrical-ac',
      discoveryPattern: 'self.electrical.ac*', familyRegex: 'self\\.electrical\\.ac\\.([^.]+)(?:\\.|$)',
      pathPrefix: 'electrical.ac.', path: 'self.electrical.ac.grid.voltage', deviceId: 'grid'
    }
  ];

  const discoveryMock = {
    register: vi.fn(() => 'token'),
    unregister: vi.fn(),
    changes: vi.fn(() => discoveryChanges$.asObservable()),
    activePaths: vi.fn(() => activePaths)
  };
  const dataMock = { getCachedPaths: vi.fn(() => Array.from(activePaths)) };

  /** A KIP 4.8 selection: one entry per device and source. */
  const kip48Selection = (id: string) => [
    { id, source: 'venus.1', key: `${id}||venus.1` },
    { id, source: 'n2k.42', key: `${id}||n2k.42` }
  ];

  beforeEach(async () => {
    activePaths.clear();
    const family = (id: string) => new UntypedFormGroup({
      trackedDevices: new UntypedFormControl(kip48Selection(id)),
      groups: new UntypedFormArray([])
    });
    root = new UntypedFormGroup({
      charger: family('house'),
      inverter: family('house'),
      alternator: family('main'),
      ac: family('grid')
    });

    await TestBed.configureTestingModule({
      imports: [ElectricalFamilySetupComponent],
      providers: [
        { provide: FormGroupDirective, useValue: { control: root } as Partial<FormGroupDirective> },
        { provide: PathDiscoveryService, useValue: discoveryMock },
        { provide: DataService, useValue: dataMock }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ElectricalFamilySetupComponent);
    component = fixture.componentInstance;
  });

  const configureFamily = (familyCase: FamilyCase) => {
    activePaths.add(familyCase.path);
    fixture.componentRef.setInput('formGroupName', familyCase.formGroupName);
    fixture.componentRef.setInput('setupLabel', familyCase.setupLabel);
    fixture.componentRef.setInput('discoveryId', familyCase.discoveryId);
    fixture.componentRef.setInput('discoveryPattern', familyCase.discoveryPattern);
    fixture.componentRef.setInput('familyRegex', familyCase.familyRegex);
    fixture.componentRef.setInput('pathPrefix', familyCase.pathPrefix);
    fixture.detectChanges();
  };
  const discovered = () => (component as unknown as { discoveredTrackedDevices: () => { id: string }[] }).discoveredTrackedDevices();

  familyCases.forEach(familyCase => {
    it(`lists ${familyCase.formGroupName} devices by id, and reads a KIP 4.8 selection as one entry per id`, () => {
      configureFamily(familyCase);

      expect(discovered()).toEqual([{ id: familyCase.deviceId }]);
      expect(root.get([familyCase.formGroupName, 'trackedDevices'])?.value).toEqual([{ id: familyCase.deviceId }]);
    });
  });

  it('lists a device found later, once', () => {
    configureFamily(familyCases[0]);
    activePaths.add('self.electrical.chargers.house.dc.current');
    activePaths.add('self.electrical.chargers.shore.dc.voltage');
    discoveryChanges$.next({ type: 'add', path: 'self.electrical.chargers.shore.dc.voltage' });

    expect(discovered()).toEqual([{ id: 'house' }, { id: 'shore' }]);
  });

  it('reads a KIP 4.8 group of id||source members as device ids', () => {
    (root.get('charger') as UntypedFormGroup).setControl('groups', new UntypedFormControl([
      { id: 'g', name: 'All', memberIds: ['house||venus.1', 'house||n2k.42'], connectionMode: 'parallel' }
    ]));
    configureFamily(familyCases[0]);

    expect(root.get(['charger', 'groups'])?.value).toEqual([{ id: 'g', name: 'All', memberIds: ['house'], connectionMode: 'parallel' }]);
  });
});
