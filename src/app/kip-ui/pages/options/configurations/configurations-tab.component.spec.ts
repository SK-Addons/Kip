import { EMPTY } from 'rxjs';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigurationsTabComponent } from './configurations-tab.component';
import { AuthenticationService } from '../../../../core/session/authentication.service';
import { StorageService } from '../../../../core/config/storage.service';
import { ToastService } from '../../../../core/ui/toast.service';
import { LocalConfigService } from '../../../../core/config/local-config.service';
import { ConfigService } from '../../../../core/config/config.service';
import { SessionScopeService } from '../../../../core/session/session-scope.service';
import { signal as storeSignal } from '@angular/core';

const isSignedIn = signal(false);
const isDeviceSession = signal(false);
const isAdmin = signal(false);
/** A device access token session, signed in on the server. */
const signInAsDevice = (admin = false): void => {
  isSignedIn.set(true);
  isDeviceSession.set(true);
  isAdmin.set(admin);
};

describe('ConfigurationsTabComponent', () => {
  let component: ConfigurationsTabComponent;
  let fixture: ComponentFixture<ConfigurationsTabComponent>;
  let storageMock: {
    isAppDataSupported: boolean;
    listConfigs: ReturnType<typeof vi.fn>;
    removeItem: ReturnType<typeof vi.fn>;
    getConfig: ReturnType<typeof vi.fn>;
    setConfig: ReturnType<typeof vi.fn>;
  };
  let toastMock: {
    show: ReturnType<typeof vi.fn>;
  };
  let configMock: {
    currentDocument: ReturnType<typeof storeSignal<unknown>>;
    replaceDocument: ReturnType<typeof vi.fn>;
    resetConfiguration: ReturnType<typeof vi.fn>;
    loadDemo: ReturnType<typeof vi.fn>;
    disablePathValidation: ReturnType<typeof storeSignal<boolean>>;
    setDisablePathValidation: ReturnType<typeof vi.fn>;
  };
  const signInIfNeeded = vi.fn().mockResolvedValue(undefined);

  beforeEach(async () => {
    isSignedIn.set(false);
    isDeviceSession.set(false);
    isAdmin.set(false);
    storageMock = {
      isAppDataSupported: true,
      listConfigs: vi.fn().mockResolvedValue([
        { scope: 'global', name: 'multi-test2' },
        { scope: 'user', name: 'default' },
        { scope: 'user', name: 'race-config' }
      ]),
      removeItem: vi.fn().mockResolvedValue(undefined),
      getConfig: vi.fn().mockResolvedValue({ app: {}, dashboards: [], theme: {} }),
      setConfig: vi.fn().mockResolvedValue(null)
    };
    toastMock = {
      show: vi.fn()
    };
    configMock = {
      currentDocument: storeSignal<unknown>({ app: { configVersion: 13 }, dashboards: [], theme: { themeName: '' } }),
      replaceDocument: vi.fn().mockResolvedValue(true),
      resetConfiguration: vi.fn().mockResolvedValue(true),
      loadDemo: vi.fn().mockResolvedValue(true),
      disablePathValidation: storeSignal(false),
      setDisablePathValidation: vi.fn((disable: boolean) => configMock.disablePathValidation.set(disable))
    };
    signInIfNeeded.mockClear();

    await TestBed.configureTestingModule({
      imports: [ConfigurationsTabComponent],
      providers: [
        {
          provide: AuthenticationService,
          useValue: { isSignedIn, isDeviceSession, isAdmin, cancelDeviceAccessRequest: vi.fn(), deviceAccessApproved$: EMPTY }
        },
        { provide: StorageService, useValue: storageMock },
        { provide: ToastService, useValue: toastMock },
        { provide: ConfigService, useValue: configMock },
        { provide: SessionScopeService, useValue: { signInIfNeeded } }
      ]
    })
      .compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(ConfigurationsTabComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should be created', () => {
    expect(component).toBeTruthy();
  });

  it('Advanced lets the widget options save invalid paths, until KIP restarts', async () => {
    const toggle = fixture.nativeElement.querySelector('settings-section mat-slide-toggle button[role="switch"]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-checked')).toBe('false');

    toggle.click();
    await fixture.whenStable();

    expect(configMock.setDisablePathValidation).toHaveBeenCalledExactlyOnceWith(true);
    expect(toggle.getAttribute('aria-checked')).toBe('true');
  });

  describe('reset connection', () => {
    const resetButton = (): HTMLButtonElement =>
      fixture.nativeElement.querySelector('[data-action="reset-connection"]');

    afterEach(() => localStorage.clear());

    it('D18 gives this display a new id at once, and asks to sign in as a start would', () => {
      const localConfig = TestBed.inject(LocalConfigService);
      const id = localConfig.kipUUID();
      localConfig.setSignInExpected(false);

      resetButton().click();

      expect(localConfig.kipUUID()).not.toBe(id);
      expect(localConfig.signInExpected()).toBe(true);
      expect(toastMock.show).toHaveBeenCalledWith('Connection settings reset.', 3000, true, 'confirmation');
      expect(signInIfNeeded).toHaveBeenCalledOnce();
    });

    it('D17 is greyed for a display with device access, which keeps its id', () => {
      const localConfig = TestBed.inject(LocalConfigService);
      const id = localConfig.kipUUID();
      signInAsDevice();
      fixture.detectChanges();

      expect(resetButton().disabled).toBe(true);
      expect(localConfig.reset()).toBe(false);
      expect(localConfig.kipUUID()).toBe(id);
    });
  });

  it('derives auth state and config options from signals', async () => {
    signInAsDevice(true);
    fixture.detectChanges();
    await Promise.resolve();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.isSignedIn()).toBe(true);
    expect(component.saveConfigScope).toBe('global');
    expect(storageMock.listConfigs).toHaveBeenCalled();
  });

  it('saves a non-admin device\'s backups to its own scope: only admins can write Global', async () => {
    signInAsDevice(false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.saveConfigScope).toBe('user');

    expect(component.serverConfigOptions()).toEqual([
      { scope: 'global', name: 'multi-test2', key: 'global::multi-test2' },
      { scope: 'user', name: 'race-config', key: 'user::race-config' }
    ]);
  });

  it('deletes configuration using parsed key', () => {
    component.deleteConfigByKey('global::multi-test2');

    expect(storageMock.removeItem).toHaveBeenCalledWith('global', 'multi-test2');
  });

  it('shows error when delete key is invalid', () => {
    component.deleteConfigByKey('');

    expect(toastMock.show).toHaveBeenCalledWith('Please select a valid configuration to delete.', 0, false, 'problem');
    expect(storageMock.removeItem).not.toHaveBeenCalled();
  });

  it('restores a saved configuration as the active one', async () => {
    const saved = { app: { configVersion: 13 }, dashboards: [], theme: {} };
    storageMock.getConfig.mockResolvedValueOnce(saved);
    component.copyConfigForm.setValue({ sourceTarget: 'global::multi-test2' });

    await component.copyConfig();

    expect(storageMock.getConfig).toHaveBeenCalledWith('global', 'multi-test2');
    expect(configMock.replaceDocument).toHaveBeenCalledWith(saved);
    expect(toastMock.show).toHaveBeenCalledWith('Configuration "multi-test2" restored.', 3000, true, 'confirmation');
  });

  it('confirms nothing when the configuration service refuses the replace: it tells why itself', async () => {
    storageMock.getConfig.mockResolvedValueOnce({ app: { configVersion: 13 }, dashboards: [], theme: {} });
    configMock.replaceDocument.mockResolvedValueOnce(false);
    component.copyConfigForm.setValue({ sourceTarget: 'global::multi-test2' });

    await component.copyConfig();

    expect(toastMock.show).not.toHaveBeenCalled();
  });

  it('confirms a reset and a demo once they are done', async () => {
    await component.resetConfigToDefault();
    await component.loadDemoConfig();

    expect(toastMock.show).toHaveBeenCalledWith('Configuration reset to default.', 3000, true, 'confirmation');
    expect(toastMock.show).toHaveBeenCalledWith('Demo configuration loaded.', 3000, true, 'confirmation');
  });

  it('confirms nothing when a reset or a demo is refused', async () => {
    configMock.resetConfiguration.mockResolvedValueOnce(false);
    configMock.loadDemo.mockResolvedValueOnce(false);

    await component.resetConfigToDefault();
    await component.loadDemoConfig();

    expect(toastMock.show).not.toHaveBeenCalled();
  });

  it('confirms a download with the file name', () => {
    const { createObjectURL, revokeObjectURL } = URL;
    URL.createObjectURL = vi.fn(() => 'blob:kip');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      component.downloadJsonConfig();

      expect(click).toHaveBeenCalled();
      expect(toastMock.show).toHaveBeenCalledWith('Configuration downloaded as KipConfig.json.', 3000, true, 'confirmation');
    } finally {
      click.mockRestore();
      Object.assign(URL, { createObjectURL, revokeObjectURL });
    }
  });

  it('uploads a configuration as the active one, on the server or in this browser', async () => {
    const config = { app: { configVersion: 13 }, dashboards: [{ d: 1 }], theme: { t: 1 } };
    const file = new File([JSON.stringify(config)], 'KipConfig.json', { type: 'application/json' });
    const event = { target: { files: [file] } } as unknown as Event;

    component.uploadJsonConfig(event);

    await vi.waitFor(() => expect(configMock.replaceDocument).toHaveBeenCalledWith(config));
    expect(storageMock.setConfig).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(toastMock.show).toHaveBeenCalledWith('Configuration uploaded from KipConfig.json.', 3000, true, 'confirmation'));
  });

  it('refreshes the configuration list only after a delete completes', async () => {
    storageMock.listConfigs.mockClear();
    let resolveDelete!: () => void;
    storageMock.removeItem.mockReturnValueOnce(new Promise<void>((resolve) => { resolveDelete = resolve; }));

    const done = component.deleteConfig('global', 'multi-test2');
    await Promise.resolve();

    // The list must not refresh until the server has actually removed the entry.
    expect(storageMock.listConfigs).not.toHaveBeenCalled();

    resolveDelete();
    await done;

    expect(storageMock.listConfigs).toHaveBeenCalled();
    expect(toastMock.show).toHaveBeenCalledWith('Configuration [multi-test2] deleted from [global] storage scope', 1000, false, 'confirmation');
  });

  it('reports an error and skips the refresh when a delete fails', async () => {
    storageMock.listConfigs.mockClear();
    storageMock.removeItem.mockRejectedValueOnce(new Error('network down'));

    await component.deleteConfig('global', 'multi-test2');

    expect(toastMock.show).toHaveBeenCalledWith('Configuration [multi-test2] could not be deleted from [global] storage scope', 0, false, 'problem');
    expect(storageMock.listConfigs).not.toHaveBeenCalled();
  });

  it('rejects an uploaded file that is not valid JSON', async () => {
    signInAsDevice();
    fixture.detectChanges();
    await fixture.whenStable();

    const file = new File(['{ not valid json'], 'KipConfig.json', { type: 'application/json' });
    const event = { target: { files: [file] } } as unknown as Event;

    component.uploadJsonConfig(event);

    await vi.waitFor(() => expect(toastMock.show).toHaveBeenCalledWith('File does not contain valid JSON.', 0, false, 'problem'));
    expect(configMock.replaceDocument).not.toHaveBeenCalled();
  });

  it('rejects an uploaded file that is not a JSON file', () => {
    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    const event = { target: { files: [file] } } as unknown as Event;

    component.uploadJsonConfig(event);

    expect(toastMock.show).toHaveBeenCalledWith('Please select a valid JSON file', 0, false, 'problem');
    expect(configMock.replaceDocument).not.toHaveBeenCalled();
  });

  it('refreshes the configuration list after a successful save with refresh enabled', async () => {
    storageMock.listConfigs.mockClear();

    const saved = await component.saveConfig({ app: {}, dashboards: [], theme: {} } as never, 'global', 'my-backup');

    expect(saved).toBe(true);
    expect(storageMock.setConfig).toHaveBeenCalledWith('global', 'my-backup', expect.anything());
    expect(storageMock.listConfigs).toHaveBeenCalled();
  });

  it('refuses to save to the reserved user/default scope without forceSave', async () => {
    const saved = await component.saveConfig({ app: {}, dashboards: [], theme: {} } as never, 'user', 'default');

    expect(saved).toBe(false);
    expect(storageMock.setConfig).not.toHaveBeenCalled();
    expect(toastMock.show).toHaveBeenCalledWith("Saving configuration with scope 'user' and name 'default' is not allowed.", 0, false, 'problem');
  });

  it('shows an error and does not restore when no configuration is selected', async () => {
    component.copyConfigForm.setValue({ sourceTarget: '' });

    await component.copyConfig();

    expect(toastMock.show).toHaveBeenCalledWith('Please select a valid configuration to restore.', 0, false, 'problem');
    expect(storageMock.getConfig).not.toHaveBeenCalled();
  });

  it('shows an error and does not reload when the source config cannot be retrieved', async () => {
    storageMock.getConfig.mockRejectedValueOnce({ statusText: 'Not Found' });
    component.copyConfigForm.setValue({ sourceTarget: 'global::multi-test2' });

    await component.copyConfig();

    expect(toastMock.show).toHaveBeenCalledWith('Cannot retrieve server configuration: Not Found', 0, false, 'problem');
    expect(configMock.replaceDocument).not.toHaveBeenCalled();
  });

  it('surfaces the storage-requirements message on a 401 when listing configs', async () => {
    storageMock.listConfigs.mockRejectedValueOnce({ status: 401, statusText: 'Unauthorized' });

    component.getServerConfigList();

    await vi.waitFor(() => expect(toastMock.show).toHaveBeenCalledWith(
      expect.stringContaining('Storage Service: Unauthorized'), 0, false, 'problem'));
  });

  it('backs up and downloads the configuration as it is now, on the server or in this browser', () => {
    const now = { app: { configVersion: 13, instanceName: 'Helm' }, dashboards: [{ id: 'd' }], theme: { themeName: '' } };
    configMock.currentDocument.set(now);

    expect(component.getActiveConfig()).toEqual(now);
  });
});
