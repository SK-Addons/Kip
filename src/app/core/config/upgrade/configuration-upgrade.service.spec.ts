import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigurationUpgradeService } from './configuration-upgrade.service';
import { ConfigService } from '../config.service';
import { LocalConfigService } from '../local-config.service';
import type { IConfig } from '../../interfaces/app-settings.interfaces';

describe('ConfigurationUpgradeService', () => {
  let service: ConfigurationUpgradeService;
  const kip4 = { app: { configVersion: 12, instanceName: 'Helm', isRemoteControl: true }, theme: null, dashboards: [] } as unknown as IConfig;
  const config = {
    upgradeOwn: vi.fn(),
    upgradeTemplates: vi.fn()
  };
  // This device's own settings (D20): the upgrade gives it the name the user's configuration held.
  const deviceName = signal('');
  const localConfig = {
    deviceName,
    setDevice: vi.fn((changes: { deviceName?: string }) => { if (changes.deviceName !== undefined) deviceName.set(changes.deviceName); })
  };

  beforeEach(() => {
    config.upgradeOwn.mockReset().mockImplementation(async (log: (message: string) => void) => {
      log('[Upgrade] default…');
      return { outcome: 'ok', inUse: kip4 };
    });
    config.upgradeTemplates.mockReset().mockResolvedValue('ok');
    deviceName.set('');
    localConfig.setDevice.mockClear();
    TestBed.configureTestingModule({
      providers: [
        ConfigurationUpgradeService,
        { provide: ConfigService, useValue: config },
        { provide: LocalConfigService, useValue: localConfig }
      ]
    });
    service = TestBed.inject(ConfigurationUpgradeService);
  });

  it('E9 upgrades the configuration on its screen, shows each step, then ends', async () => {
    await service.runUpgrade();

    expect(config.upgradeOwn).toHaveBeenCalledOnce();
    expect(config.upgradeTemplates).not.toHaveBeenCalled();
    expect(service.messages()).toContain('[Upgrade] default…');
    expect(service.upgrading()).toBe(false);
    expect(service.error()).toBeNull();
  });

  it('CF-U1 makes the templates first when the admin accepted it, once', async () => {
    service.includeTemplates();

    await service.runUpgrade();
    await service.runUpgrade();

    expect(config.upgradeTemplates).toHaveBeenCalledOnce();
    expect(config.upgradeTemplates.mock.invocationCallOrder[0]).toBeLessThan(config.upgradeOwn.mock.invocationCallOrder[0]);
  });

  it('CF-U1 changes nothing of the user\'s when the templates could not all be made, and stays', async () => {
    config.upgradeTemplates.mockResolvedValue('failed');
    service.includeTemplates();

    await service.runUpgrade();

    expect(config.upgradeOwn).not.toHaveBeenCalled();
    expect(service.error()).toContain('Restart the app or this device to try again');
    expect(service.upgrading()).toBe(true);
  });

  it('says so, and stays, when the upgraded configuration cannot be saved', async () => {
    config.upgradeOwn.mockResolvedValue({ outcome: 'failed', inUse: null });

    await service.runUpgrade();

    expect(service.error()).toContain('was not upgraded');
    expect(service.upgrading()).toBe(true);
  });

  it('D20 gives this device the name and the Remote Control that KIP 4 kept for its user', async () => {
    await service.runUpgrade();

    expect(localConfig.setDevice).toHaveBeenCalledExactlyOnceWith({ deviceName: 'Helm', remoteControl: true });
  });

  it('D20 keeps the name this device already has', async () => {
    deviceName.set('Mast');

    await service.runUpgrade();

    expect(localConfig.setDevice).not.toHaveBeenCalled();
  });
});
