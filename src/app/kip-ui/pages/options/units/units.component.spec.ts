import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SettingsUnitsComponent } from './units.component';
import { UnitsService } from '../../../../core/services/units.service';
import { ConfigService } from '../../../../core/config/config.service';
import { fakeConfigService, IFakeConfigService } from '../../../../../test-helpers/config.test-helper';

describe('SettingsUnitsComponent', () => {
  let config: IFakeConfigService;

  beforeEach(() => {
    config = fakeConfigService({ unitDefaults: { Speed: 'knots', Depth: 'm' } });
    TestBed.configureTestingModule({
      imports: [SettingsUnitsComponent],
      providers: [
        {
          provide: UnitsService,
          useValue: {
            getConversions: () => [
              { group: 'Speed', units: [{ measure: 'knots', description: 'Knots' }, { measure: 'kph', description: 'kph' }] },
              { group: 'Position', units: [] }
            ],
          },
        },
        { provide: ConfigService, useValue: config },
      ],
    });
  });

  it('lists the unit groups, without Position, each with its default', async () => {
    const fixture = TestBed.createComponent(SettingsUnitsComponent);
    fixture.detectChanges();
    await fixture.whenStable(); // the select shows its value once its options are there
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect([...element.querySelectorAll('mat-label')].map(label => label.textContent?.trim())).toEqual(['Speed']);
    expect(element.querySelector('mat-select')?.textContent).toContain('Knots');
  });

  it('saves a unit as soon as it is chosen, keeping the other groups', () => {
    const fixture = TestBed.createComponent(SettingsUnitsComponent);
    fixture.detectChanges();

    (fixture.componentInstance as unknown as { choose: (group: string, measure: string) => void }).choose('Speed', 'kph');

    expect(config.setSettings).toHaveBeenCalledWith({ unitDefaults: { Speed: 'kph', Depth: 'm' } });
  });
});
