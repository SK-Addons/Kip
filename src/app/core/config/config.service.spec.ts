import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthenticationService } from '../session/authentication.service';
import { ConfigService } from './config.service';
import { ConfigWriterService } from './config-writer.service';
import { DEFAULT_SETTINGS } from './config-settings';
import { sessionOf } from '../../../test-helpers/session.test-helper';
import type { IAppConfig } from '../interfaces/app-settings.interfaces';

describe('ConfigService', () => {
  let config: InstanceType<typeof ConfigService>;
  let writer: { setActive: ReturnType<typeof vi.fn>; queue: ReturnType<typeof vi.fn> };
  const identity = signal('user:captain');
  const session = signal(sessionOf('user', { name: 'captain', level: 'readwrite' }));

  beforeEach(() => {
    writer = { setActive: vi.fn(), queue: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthenticationService, useValue: { identity, session } },
        { provide: ConfigWriterService, useValue: { ...writer, access: signal(null), pendingWrites: signal(0), lastError: signal(null) } }
      ]
    });
    config = TestBed.inject(ConfigService);
  });

  const app = (extra: Partial<IAppConfig> = {}): IAppConfig => ({ configVersion: 13, ...extra } as IAppConfig);

  it('waits for a configuration, and saves nothing before', () => {
    expect(config.status()).toBe('loading');
    expect(config.settings()).toEqual(DEFAULT_SETTINGS);
  });

  it('takes a current configuration, with the defaults for what it lacks, and starts saving', () => {
    config.load(app({ instanceName: 'Helm' }), { themeName: 'night' });

    expect(config.status()).toBe('ready');
    expect(config.settings.instanceName()).toBe('Helm');
    expect(config.settings.themeName()).toBe('night');
    expect(config.settings.splitShellWidth()).toBe(DEFAULT_SETTINGS.splitShellWidth);
    expect(writer.setActive).toHaveBeenLastCalledWith(true);
    expect(writer.queue).not.toHaveBeenCalled();
  });

  it('holds an older configuration until its upgrade, without saving', () => {
    config.load(app({ configVersion: 12 }), null);

    expect(config.status()).toBe('upgrade-required');
    expect(writer.setActive).toHaveBeenLastCalledWith(false);
  });

  it('applies a change at once and saves only the settings that really change, for the identity it loaded for', () => {
    config.load(app({ instanceName: 'Helm' }), null);
    identity.set('user:skipper');

    config.setSettings({ instanceName: 'Helm', autoNightMode: true, splitShellWidth: 5 });

    expect(config.settings.autoNightMode()).toBe(true);
    expect(config.settings.splitShellWidth()).toBe(0.9);
    expect(writer.queue).toHaveBeenCalledExactlyOnceWith([
      { key: 'autoNightMode', value: true, identity: 'user:captain' },
      { key: 'splitShellWidth', value: 0.9, identity: 'user:captain' }
    ]);
  });

  it('C1 gives a configuration read before the session is known the identity found later', () => {
    session.set(sessionOf('unknown'));
    identity.set('none');
    config.load(app(), null);

    session.set(sessionOf('open'));
    identity.set('open');
    config.setSettings({ autoNightMode: true });

    expect(writer.queue).toHaveBeenCalledWith([{ key: 'autoNightMode', value: true, identity: 'open' }]);
    session.set(sessionOf('user', { name: 'captain', level: 'readwrite' }));
    identity.set('user:captain');
  });

  it('saves nothing when nothing changes', () => {
    config.load(app(), null);

    config.setSettings({ autoNightMode: DEFAULT_SETTINGS.autoNightMode });

    expect(writer.queue).not.toHaveBeenCalled();
  });

  it('keeps the path check choice until KIP reloads, without saving it', () => {
    config.setDisablePathValidation(true);

    expect(config.disablePathValidation()).toBe(true);
    expect(writer.queue).not.toHaveBeenCalled();
  });
});
