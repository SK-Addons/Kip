import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { UnitsTabComponent } from './units-tab.component';
import { UnitsService } from '../../../../core/data/units.service';
import { ConfigService } from '../../../../core/config/config.service';
import { fakeConfigService, type IFakeConfigService } from '../../../../../test-helpers/config.test-helper';

describe('UnitsTabComponent', () => {
  let config: IFakeConfigService;

  beforeEach(() => {
    config = fakeConfigService({ unitDefaults: { Speed: 'knots', Depth: 'm' } });
    TestBed.configureTestingModule({
      providers: [
        {
          provide: UnitsService,
          useValue: {
            getConversions: () => [
              { group: 'Speed', units: [{ measure: 'knots', name: 'Knots', symbol: 'kn' }, { measure: 'kph', name: 'kph', symbol: 'kph' }] },
              { group: 'Density', units: [{ measure: 'kg/m3', name: 'kg/m³', symbol: 'kg/m³' }] },
              { group: 'Position', units: [] }
            ],
          },
        },
        { provide: ConfigService, useValue: config },
      ],
    });
  });

  async function open() {
    const fixture = TestBed.createComponent(UnitsTabComponent);
    fixture.detectChanges();
    await fixture.whenStable(); // the select shows its value once its options are there
    fixture.detectChanges();
    return fixture;
  }

  it('lists the unit groups, each with its default, without Position nor those with one unit', async () => {
    const element = (await open()).nativeElement as HTMLElement;

    expect([...element.querySelectorAll('mat-label')].map(label => label.textContent?.trim())).toEqual(['Speed']);
    expect(element.querySelector('mat-select')?.textContent?.trim()).toBe('Knots');
  });

  it('saves a unit as soon as it is chosen, keeping the other groups', async () => {
    const fixture = await open();
    const element = fixture.nativeElement as HTMLElement;

    (element.querySelector('mat-select [role="combobox"], mat-select') as HTMLElement).click();
    fixture.detectChanges();
    (document.querySelectorAll('mat-option')[1] as HTMLElement).click();
    await fixture.whenStable();

    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ unitDefaults: { Speed: 'kph', Depth: 'm' } });
  });
});
