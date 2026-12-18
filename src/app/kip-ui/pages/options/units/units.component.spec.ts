import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsUnitsComponent } from './units.component';
import { IUnitDefaults, UnitsService } from '../../../../core/services/units.service';
import { SettingsService } from '../../../../core/services/settings.service';
import { ToastService } from '../../../../core/services/toast.service';

describe('SettingsUnitsComponent', () => {
  let defaults: Partial<IUnitDefaults>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SettingsUnitsComponent],
      providers: [
        {
          provide: UnitsService,
          useValue: {
            getConversions: () => [
              { group: 'Speed', units: [{ measure: 'knots', description: 'Knots' }] },
              { group: 'Position', units: [] }
            ],
          },
        },
        { provide: SettingsService, useValue: { getDefaultUnits: () => defaults, setDefaultUnits: vi.fn() } },
        { provide: ToastService, useValue: { show: vi.fn() } },
      ],
    });
  });

  const saveButton = (element: HTMLElement) => element.querySelector<HTMLButtonElement>('button[type="submit"]');

  it('enables Save when every group has a default', () => {
    defaults = { Speed: 'knots' };
    const fixture = TestBed.createComponent(SettingsUnitsComponent);
    fixture.detectChanges();

    expect(saveButton(fixture.nativeElement)?.disabled).toBe(false);
  });

  it('disables Save from the first check when a group has no saved default', () => {
    defaults = {};
    const fixture = TestBed.createComponent(SettingsUnitsComponent);

    expect(() => fixture.detectChanges()).not.toThrow();
    expect(saveButton(fixture.nativeElement)?.disabled).toBe(true);
  });
});
