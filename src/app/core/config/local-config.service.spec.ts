import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthenticationService } from '../session/authentication.service';
import { LocalConfigService, readLocalConfig } from './local-config.service';

const KEY = 'connectionConfig';
const stored = (): unknown => JSON.parse(localStorage.getItem(KEY) ?? 'null');

describe('LocalConfigService', () => {
  const cancelDeviceAccessRequest = vi.fn();
  const start = (device = false): LocalConfigService => {
    TestBed.configureTestingModule({
      providers: [{ provide: AuthenticationService, useValue: { isDeviceSession: signal(device), cancelDeviceAccessRequest } }]
    });
    return TestBed.inject(LocalConfigService);
  };

  // Before each test too: another spec file may have left its configuration in the shared storage.
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('creates and keeps a configuration for a display that has none', () => {
    const service = start();

    expect(service.kipUUID()).toMatch(/\S+/);
    expect(service.signInExpected()).toBe(true);
    expect(service.unsubscribeRemoteSources()).toBe(false);
    expect(stored()).toEqual({ configVersion: 13, kipUUID: service.kipUUID(), unsubscribeRemoteSources: false, signInExpected: true, deviceName: '', remoteControl: false });
  });

  it('reads the stored configuration', () => {
    localStorage.setItem(KEY, JSON.stringify({ configVersion: 13, kipUUID: 'kip-1', unsubscribeRemoteSources: true, signInExpected: false }));

    const service = start();

    expect(service.kipUUID()).toBe('kip-1');
    expect(service.unsubscribeRemoteSources()).toBe(true);
    expect(service.signInExpected()).toBe(false);
  });

  it('saves each change at once', () => {
    const service = start();

    service.setSignInExpected(false);
    service.setUnsubscribeRemoteSources(true);

    expect(stored()).toMatchObject({ signInExpected: false, unsubscribeRemoteSources: true });
    expect(service.signInExpected()).toBe(false);
  });

  it('D20 keeps the name of this device and whether Remote Control is on, in this browser', () => {
    const service = start();

    service.setDevice({ deviceName: 'Mast', remoteControl: true });

    expect(service.deviceName()).toBe('Mast');
    expect(service.remoteControl()).toBe(true);
    expect(stored()).toMatchObject({ deviceName: 'Mast', remoteControl: true });
  });

  it('keeps the theme for the next startup, also when the settings start over', () => {
    const service = start();
    expect(stored()).not.toHaveProperty('lightTheme');

    service.setLightTheme(true);
    expect(stored()).toMatchObject({ lightTheme: true });

    service.reset();
    expect(stored()).toMatchObject({ lightTheme: true });
  });

  it('D18 D20 starts over with a new id, no name and Remote Control off', () => {
    localStorage.setItem(KEY, JSON.stringify({ configVersion: 13, kipUUID: 'kip-1', unsubscribeRemoteSources: true, signInExpected: false, deviceName: 'Mast', remoteControl: true }));
    const service = start();

    expect(service.reset()).toBe(true);

    expect(service.kipUUID()).not.toBe('kip-1');
    expect(stored()).toEqual({ configVersion: 13, kipUUID: service.kipUUID(), unsubscribeRemoteSources: false, signInExpected: true, deviceName: '', remoteControl: false });
    // No more waiting on a request sent under the old id.
    expect(cancelDeviceAccessRequest).toHaveBeenCalled();
  });

  it('D17 keeps the id of a device with device access', () => {
    localStorage.setItem(KEY, JSON.stringify({ configVersion: 13, kipUUID: 'kip-1', unsubscribeRemoteSources: false, signInExpected: true }));
    const service = start(true);

    expect(service.canReset()).toBe(false);
    expect(service.reset()).toBe(false);
    expect(service.kipUUID()).toBe('kip-1');
  });
});

describe('readLocalConfig', () => {
  it.each([true, false])('E9 upgrades version 12 settings to what KIP still needs (useSharedConfig %s)', useSharedConfig => {
    const raw = JSON.stringify({
      configVersion: 12, kipUUID: 'kip-1', signalKUrl: 'http://other-boat:3000', proxyEnabled: false, signalKSubscribeAll: true,
      useDeviceToken: false, loginName: 'captain', loginPassword: 'secret', useSharedConfig, sharedConfigName: 'default'
    });

    expect(readLocalConfig(raw)).toEqual({
      config: { configVersion: 13, kipUUID: 'kip-1', unsubscribeRemoteSources: false, signInExpected: useSharedConfig, deviceName: '', remoteControl: false },
      changed: true
    });
  });

  it('keeps an older choice to leave out remote sources', () => {
    const raw = JSON.stringify({ configVersion: 9, kipUUID: 'kip-1', signalKSubscribeAll: false, useSharedConfig: false });

    expect(readLocalConfig(raw).config).toMatchObject({ kipUUID: 'kip-1', unsubscribeRemoteSources: true });
  });

  it.each([null, 'not json', '42', JSON.stringify({ configVersion: 99, kipUUID: 'kip-1' })])('starts a new configuration from %s', raw => {
    const { config, changed } = readLocalConfig(raw);

    expect(changed).toBe(true);
    expect(config).toMatchObject({ configVersion: 13, unsubscribeRemoteSources: false, signInExpected: true });
    expect(config.kipUUID).not.toBe('kip-1');
  });

  it('leaves a current configuration as it is', () => {
    const config = { configVersion: 13, kipUUID: 'kip-1', unsubscribeRemoteSources: false, signInExpected: true, deviceName: 'Mast', remoteControl: true };

    expect(readLocalConfig(JSON.stringify(config))).toEqual({ config, changed: false });
  });

  it('D20 gives device settings of the wrong type their default', () => {
    const saved = { configVersion: 13, kipUUID: 'kip-1', unsubscribeRemoteSources: false, signInExpected: true, deviceName: null, remoteControl: 'true' };

    expect(readLocalConfig(JSON.stringify(saved))).toEqual({ config: { ...saved, deviceName: '', remoteControl: false }, changed: true });
  });

  it('D20 gives a version 13 configuration saved before the device settings no name and Remote Control off', () => {
    const saved = { configVersion: 13, kipUUID: 'kip-1', unsubscribeRemoteSources: true, signInExpected: false };

    expect(readLocalConfig(JSON.stringify(saved))).toEqual({ config: { ...saved, deviceName: '', remoteControl: false }, changed: true });
  });
});
