import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { LocalConfigService } from '../config/local-config.service';
import { DialogService } from '../ui/dialog.service';
import { ToastService } from '../ui/toast.service';
import { AuthenticationService, type IDeviceAccessResult, type TDeviceAccessOutcome } from './authentication.service';

/**
 * What KIP tells the user when a device access request ends without approval: the startup shows it in a dialog,
 * the Sign-in section in a toast.
 */
export const DEVICE_ACCESS_ENDED_TEXT: Readonly<Record<'denied' | 'failed', { title: string; message: string }>> = {
  denied: {
    title: 'Device access denied',
    message: 'The server administrator denied device access for this device.'
  },
  failed: {
    title: 'Device access request failed',
    message: 'The Signal K server did not accept the request, or no longer has it. Check that it accepts device access requests, then request access again.'
  }
};

/**
 * This device's access requests and its name (U-A4, U-A6, U-A7, D20): every request KIP sends for this device goes
 * through here. A request carries the name of this device. Without device access a new name changes at once; with
 * it, Signal K knows the device by the name of its access request, so KIP asks first, then sends a new request under
 * the same id, and keeps the new name once the administrator approves it. The device keeps its access and its name
 * meanwhile.
 *
 * @example const outcome = await inject(DeviceAccessService).request('Mast');
 */
@Service()
export class DeviceAccessService {
  private readonly auth = inject(AuthenticationService);
  private readonly localConfig = inject(LocalConfigService);
  private readonly dialogs = inject(DialogService);
  private readonly toast = inject(ToastService);
  /** The confirmation is open: leaving the field again asks nothing more. */
  private confirming = false;

  /**
   * Sends a device access request under this name, kept on this device first (U-A4, D20), then waits for the
   * administrator's answer (`AuthenticationService.requestDeviceAccess`).
   *
   * @param deviceName The name the Request Device Access dialog gave.
   * @returns How the request ended.
   */
  public request(deviceName: string): Promise<TDeviceAccessOutcome> {
    this.localConfig.setDevice({ deviceName });
    return this.send(deviceName);
  }

  /**
   * The name of this device's earlier request that a new one follows (`AuthenticationService.waitingAccessRequestName`).
   *
   * @returns The name; null when no earlier request decides.
   */
  public waitingName(): Promise<string | null> {
    return this.auth.waitingAccessRequestName(this.localConfig.kipUUID());
  }

  /**
   * Gives this device a new name: at once without device access, after the user confirms with it.
   *
   * @param name The new name.
   */
  public async rename(name: string): Promise<void> {
    if (!this.auth.isDeviceSession()) {
      // As typed: the user may still be typing.
      this.localConfig.setDevice({ deviceName: name });
      return;
    }
    const newName = name.trim();
    if (!newName || newName === this.localConfig.deviceName().trim() || this.confirming) return;
    // Set before the first wait: leaving the field again meanwhile asks nothing more.
    this.confirming = true;
    let earlier: string | null = null;
    let confirmed = false;
    try {
      // A new name sent earlier still decides: the server keeps it, so KIP follows it instead (U-A4).
      earlier = await this.waitingName();
      if (earlier === null) confirmed = await firstValueFrom(this.dialogs.openRenameDeviceDialog(newName));
    } finally {
      this.confirming = false;
    }
    if (earlier !== null) {
      this.toast.show(`A request for the name "${earlier}" was sent already: this device follows it.`, 5000, false, 'issue');
      await this.resume();
      return;
    }
    if (confirmed) this.tell(await this.send(newName));
  }

  /**
   * At the start of a device's session, follows again a new name that waited for approval, after a reload or a
   * restart: also one the administrator answered meanwhile.
   */
  public async resume(): Promise<void> {
    if (!this.auth.isDeviceSession() || this.auth.deviceAccessPending()) return;
    const result = await this.auth.followDeviceAccessRequest(this.localConfig.kipUUID());
    if (result) this.tell(this.keepApprovedName(result));
  }

  /** Sends a request under this name, and waits for its answer. */
  private async send(deviceName: string): Promise<TDeviceAccessOutcome> {
    return this.keepApprovedName(await this.auth.requestDeviceAccess(this.localConfig.kipUUID(), deviceName));
  }

  /** Signal K lists the device by the name of the request it approved, which may be an earlier one's (U-A7). */
  private keepApprovedName({ outcome, approvedName }: IDeviceAccessResult): TDeviceAccessOutcome {
    if (approvedName !== null) this.localConfig.setDevice({ deviceName: approvedName });
    return outcome;
  }

  /** Approved, the device has its new name already (`keepApprovedName`): only a refusal is told. */
  private tell(outcome: TDeviceAccessOutcome): void {
    if (outcome === 'denied') {
      this.toast.show('The server administrator denied the new name. This device keeps its name.', 5000, false, 'issue');
    } else if (outcome === 'failed') {
      this.toast.show('The Signal K server did not accept the new name, or no longer has its request. This device keeps its name: change it again to send a new request.', 0, false, 'problem');
    }
  }
}
