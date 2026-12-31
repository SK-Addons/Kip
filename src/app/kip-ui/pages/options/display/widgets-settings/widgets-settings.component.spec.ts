import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '../../../../../core/config/config.service';
import { HistoryApiClientService } from '../../../../../core/history/history-api-client.service';
import { fakeConfigService, type IFakeConfigService } from '../../../../../../test-helpers/config.test-helper';
import { WidgetsSettingsComponent } from './widgets-settings.component';

describe('WidgetsSettingsComponent', () => {
  const historyApi = { getProviders: vi.fn() };
  let fixture: ComponentFixture<WidgetsSettingsComponent>;
  let config: IFakeConfigService;
  const element = () => fixture.nativeElement as HTMLElement;
  const radio = (value: string) => element().querySelector(`mat-radio-button[value="${value}"] input`) as HTMLInputElement;

  async function open(providers: string[], initial = {}) {
    historyApi.getProviders.mockResolvedValue(providers);
    config = fakeConfigService(initial);
    TestBed.configureTestingModule({
      providers: [{ provide: ConfigService, useValue: config }, { provide: HistoryApiClientService, useValue: historyApi }]
    });
    fixture = TestBed.createComponent(WidgetsSettingsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('shows the widget title sizes, with none selected until the user chooses', async () => {
    await open(['kip']);
    const sizes = [...element().querySelectorAll('.title-size')];

    expect(sizes.map(size => size.textContent?.replace(/Aa/g, '').trim())).toEqual(['Small', 'Medium', 'Large', 'Proportional']);
    expect(element().querySelector('.title-sizes input:checked')).toBeNull();
  });

  it('saves the widget title size as soon as the user selects it', async () => {
    await open(['kip']);

    (element().querySelectorAll('.title-sizes input')[2] as HTMLInputElement).click();
    await fixture.whenStable();

    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ widgetTitleSize: 'large' });
  });

  it('saves where widgets read history from', async () => {
    await open(['kip']);

    radio('default').click();
    await fixture.whenStable();

    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ historyProvider: 'default' });
  });

  it('greys where history comes from while the history charts are off', async () => {
    await open(['kip'], { widgetHistoryDisabled: true });

    expect(radio('kip').disabled).toBe(true);
    expect(radio('default').disabled).toBe(true);

    (element().querySelector('mat-slide-toggle button[role="switch"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(config.setSettings).toHaveBeenCalledExactlyOnceWith({ widgetHistoryDisabled: false });
    expect(radio('default').disabled).toBe(false);
  });

  it('greys KIP and says why when the KIP provider is not on the server', async () => {
    await open(['signalk-to-influxdb2']);

    expect(radio('kip').disabled).toBe(true);
    expect(radio('default').disabled).toBe(false);
    expect(element().querySelector('settings-warning')?.textContent).toContain('KIP recordings are not available');
  });
});
