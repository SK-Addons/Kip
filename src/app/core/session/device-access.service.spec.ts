import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalConfigService } from '../config/local-config.service';
import { DialogService } from '../ui/dialog.service';
import { ToastService } from '../ui/toast.service';
import { AuthenticationService, type IDeviceAccessResult } from './authentication.service';
import { DeviceAccessService } from './device-access.service';

describe('DeviceAccessService', () => {
  const isDeviceSession = signal(true);
  const deviceAccessPending = signal(false);
  const auth = {
    isDeviceSession,
    deviceAccessPending,
    requestDeviceAccess: vi.fn<(clientId: string, name: string) => Promise<IDeviceAccessResult>>(),
    followDeviceAccessRequest: vi.fn<(clientId: string) => Promise<IDeviceAccessResult | null>>(),
    waitingAccessRequestName: vi.fn<(clientId: string) => Promise<string | null>>()
  };
  const localConfig = { kipUUID: () => 'kip-1', deviceName: signal('Mast'), setDevice: vi.fn() };
  const dialogs = { openRenameDeviceDialog: vi.fn() };
  const notice = { dismiss: vi.fn() };
  const toast = { error: vi.fn(), warning: vi.fn(() => notice) };
  let service: DeviceAccessService;

  beforeEach(() => {
    vi.clearAllMocks();
    isDeviceSession.set(true);
    deviceAccessPending.set(false);
    dialogs.openRenameDeviceDialog.mockReturnValue(of(true));
    auth.waitingAccessRequestName.mockResolvedValue(null);
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthenticationService, useValue: auth },
        { provide: LocalConfigService, useValue: localConfig },
        { provide: DialogService, useValue: dialogs },
        { provide: ToastService, useValue: toast }
      ]
    });
    service = TestBed.inject(DeviceAccessService);
  });

  it('U-A4 D20 keeps the name of this device, then sends the request under it', async () => {
    isDeviceSession.set(false);
    auth.requestDeviceAccess.mockResolvedValue({ outcome: 'denied', approvedName: null });

    expect(await service.request('Helm')).toBe('denied');

    expect(localConfig.setDevice).toHaveBeenCalledExactlyOnceWith({ deviceName: 'Helm' });
    expect(auth.requestDeviceAccess).toHaveBeenCalledWith('kip-1', 'Helm');
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it('U-A7 D20 gives the device the name of the request approved, which may be an earlier one\'s', async () => {
    isDeviceSession.set(false);
    auth.requestDeviceAccess.mockResolvedValue({ outcome: 'approved', approvedName: 'Mast' });

    expect(await service.request('Helm')).toBe('approved');

    expect(localConfig.setDevice.mock.calls).toEqual([[{ deviceName: 'Helm' }], [{ deviceName: 'Mast' }]]);
  });

  it('U-A6 changes the name at once without device access, as typed', async () => {
    isDeviceSession.set(false);

    await service.rename('Helm ');

    expect(localConfig.setDevice).toHaveBeenCalledExactlyOnceWith({ deviceName: 'Helm ' });
    expect(dialogs.openRenameDeviceDialog).not.toHaveBeenCalled();
  });

  it('U-A6 asks first, then sends a new request under the same id, and takes the new name once it is approved', async () => {
    auth.requestDeviceAccess.mockResolvedValue({ outcome: 'approved', approvedName: 'Helm' });

    await service.rename(' Helm ');

    expect(dialogs.openRenameDeviceDialog).toHaveBeenCalledWith('Helm');
    expect(auth.requestDeviceAccess).toHaveBeenCalledWith('kip-1', 'Helm');
    expect(localConfig.setDevice).toHaveBeenCalledExactlyOnceWith({ deviceName: 'Helm' });
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it('U-A6 Cancel keeps the old name and sends nothing', async () => {
    dialogs.openRenameDeviceDialog.mockReturnValue(of(false));

    await service.rename('Helm');

    expect(auth.requestDeviceAccess).not.toHaveBeenCalled();
    expect(localConfig.setDevice).not.toHaveBeenCalled();
  });

  it('U-A6 asks nothing for the name the device already has, nor for a blank one', async () => {
    await service.rename(' Mast');
    await service.rename('   ');

    expect(dialogs.openRenameDeviceDialog).not.toHaveBeenCalled();
  });

  it('U-A6 asks once while its question is open', async () => {
    const answer = new Subject<boolean>();
    dialogs.openRenameDeviceDialog.mockReturnValue(answer);

    const first = service.rename('Helm');
    await vi.waitFor(() => expect(dialogs.openRenameDeviceDialog).toHaveBeenCalledOnce());
    await service.rename('Deck');
    answer.next(false);
    answer.complete();
    await first;

    expect(dialogs.openRenameDeviceDialog).toHaveBeenCalledOnce();
  });

  it('U-A6 asks nothing more while it checks for a request sent earlier', async () => {
    let answer: (name: string | null) => void = () => undefined;
    auth.waitingAccessRequestName.mockReturnValue(new Promise(resolve => answer = resolve));

    const first = service.rename('Helm');
    await service.rename('Deck');
    answer(null);
    await first;

    expect(auth.waitingAccessRequestName).toHaveBeenCalledOnce();
    expect(dialogs.openRenameDeviceDialog).toHaveBeenCalledExactlyOnceWith('Helm');
  });

  it('U-A4 U-A6 follows a new name sent earlier that still decides, instead of sending another', async () => {
    auth.waitingAccessRequestName.mockResolvedValue('Helm');
    let answer: (result: IDeviceAccessResult | null) => void = () => undefined;
    auth.followDeviceAccessRequest.mockReturnValue(new Promise(resolve => answer = resolve));

    const renamed = service.rename('Deck');
    await vi.waitFor(() => expect(toast.warning).toHaveBeenCalledExactlyOnceWith('The name “Helm” is already waiting for approval.'));
    expect(notice.dismiss).not.toHaveBeenCalled();
    answer({ outcome: 'approved', approvedName: 'Helm' });
    await renamed;

    expect(notice.dismiss).toHaveBeenCalledOnce();

    expect(dialogs.openRenameDeviceDialog).not.toHaveBeenCalled();
    expect(auth.requestDeviceAccess).not.toHaveBeenCalled();
    expect(auth.followDeviceAccessRequest).toHaveBeenCalledWith('kip-1');
    expect(localConfig.setDevice).toHaveBeenCalledExactlyOnceWith({ deviceName: 'Helm' });
  });

  it.each([
    ['denied', 'refused the new name'],
    ['failed', 'not accepted']
  ] as const)('U-A6 E8 keeps the old name when the request is %s, and says why', async (outcome, message) => {
    auth.requestDeviceAccess.mockResolvedValue({ outcome, approvedName: null });

    await service.rename('Helm');

    expect(localConfig.setDevice).not.toHaveBeenCalled();
    expect(toast.error.mock.calls[0][0]).toContain(message);
  });

  it('U-A6 follows again, at the start of the session, the request of a new name, and says when it was denied meanwhile', async () => {
    auth.followDeviceAccessRequest.mockResolvedValue({ outcome: 'denied', approvedName: null });

    await service.resume();

    expect(auth.followDeviceAccessRequest).toHaveBeenCalledWith('kip-1');
    expect(auth.requestDeviceAccess).not.toHaveBeenCalled();
    expect(dialogs.openRenameDeviceDialog).not.toHaveBeenCalled();
    expect(toast.error.mock.calls[0][0]).toContain('refused the new name');
  });

  it('U-A6 follows nothing at the start of a session that is not a device', async () => {
    isDeviceSession.set(false);
    await service.resume();

    expect(auth.followDeviceAccessRequest).not.toHaveBeenCalled();
  });
});
