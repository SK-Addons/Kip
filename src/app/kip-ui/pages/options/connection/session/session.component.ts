import { Component, computed, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { MatButton } from '@angular/material/button';
import { MatChip } from '@angular/material/chips';
import { MatIcon } from '@angular/material/icon';
import { AuthenticationService, type TDeviceAccessOutcome } from '../../../../../core/session/authentication.service';
import { LocalConfigService } from '../../../../../core/config/local-config.service';
import { ToastService } from '../../../../../core/ui/toast.service';
import { DialogService } from '../../../../../core/ui/dialog.service';
import { SignInService } from '../../../../../core/session/sign-in.service';
import { DeviceAccessService } from '../../../../../core/session/device-access.service';
import type { ISession, TSkUserLevel } from '../../../../../core/interfaces/signalk-auth.interfaces';
import { ConnectionStateMachine } from '../../../../../core/signalk/connection-state-machine.service';
import { SignalKConnectionService } from '../../../../../core/signalk/signalk-connection.service';

type TSessionAction = 'sign-in' | 'sign-out' | 'switch-user' | 'request-device-access' | 'remove-device-access' | 'cancel-request' | 'open-access-requests';
type TChipTone = 'elevated' | 'primary' | 'neutral' | 'tertiary';

interface ISessionButton {
  action: TSessionAction;
  label: string;
  kind: 'filled' | 'outlined' | 'text';
  /** A link to this page of the server's Admin UI, opened in a new tab, in place of an action. */
  adminPath?: string;
}

/** What the Sign-in section shows for one state. */
export interface ISessionView {
  icon: 'account_circle' | 'monitor';
  title: string;
  /** A device's id (`kipUUID`), under the title: the Admin UI's Security › Devices lists it by this id. */
  id?: string;
  chip: { label: string; tone: TChipTone } | null;
  /** What the state means, in one sentence, under the title. */
  text: string | null;
  buttons: ISessionButton[];
  /** What the actions also do, under them. */
  hint: string | null;
}

const DEVICE_TEXT = 'This device connects on its own: nobody needs to sign in.';
const SIGNED_IN_HINT = 'Sign out and Switch user also apply to the Signal K Admin UI open in this browser. Your other phones, tablets and computers stay signed in.';
const READ_ONLY_TEXT = 'You can view the boat data but not change it.';
const LEVEL_CHIPS: Record<TSkUserLevel, { label: string; tone: TChipTone }> = {
  admin: { label: 'Admin', tone: 'elevated' },
  readwrite: { label: 'Read/Write', tone: 'primary' },
  readonly: { label: 'Read only', tone: 'neutral' }
};

/**
 * Builds the Sign-in section content for a session.
 *
 * @param session The current session.
 * @param requestedName The name a device access request carries while it waits for approval; null when none waits.
 * @param deviceName The name of this device (D20); a device without one shows its id in its place.
 * @returns What to show.
 * @example sessionView(auth.session(), auth.requestedDeviceName(), localConfig.deviceName())
 */
export function sessionView(session: ISession, requestedName: string | null, deviceName = ''): ISessionView {
  const levelChip = session.level ? LEVEL_CHIPS[session.level] : null;
  const signIn: ISessionButton = { action: 'sign-in', label: 'Sign in', kind: 'filled' };
  const openAccessRequests: ISessionButton = {
    action: 'open-access-requests', label: 'Open Access Requests', kind: 'text', adminPath: 'security/access/requests'
  };
  if (requestedName !== null && session.kind !== 'user' && session.kind !== 'device') {
    return {
      icon: 'monitor',
      title: 'Device access requested',
      chip: { label: 'Waiting for approval', tone: 'tertiary' },
      text: 'Approve it in the Signal K Admin UI, under Security › Access Requests. KIP continues on its own as soon as it is approved.',
      buttons: [openAccessRequests, { action: 'cancel-request', label: 'Cancel request', kind: 'outlined' }],
      hint: null
    };
  }
  switch (session.kind) {
    case 'user':
      return {
        icon: 'account_circle',
        title: `Signed in as: ${session.name ?? 'unknown user'}`,
        chip: levelChip,
        text: session.level === 'readonly' ? READ_ONLY_TEXT : null,
        buttons: [
          { action: 'sign-out', label: 'Sign out', kind: 'outlined' },
          { action: 'switch-user', label: 'Switch user', kind: 'text' }
        ],
        hint: SIGNED_IN_HINT
      };
    case 'device': {
      const removeDeviceAccess: ISessionButton = { action: 'remove-device-access', label: 'Remove device access', kind: 'outlined' };
      // A new name waits for approval (U-A6): the device cannot withdraw it, so no Cancel request; the admin denies it.
      const renaming = requestedName !== null;
      return {
        icon: 'monitor',
        title: `Device access: ${deviceName.trim() || session.name || 'this device'}`,
        id: session.name ?? undefined,
        chip: levelChip,
        text: renaming
          ? `The new name "${requestedName}" waits for approval in the Signal K Admin UI, under Security › Access Requests. This device keeps its access meanwhile.`
          : session.level === 'readonly' ? `${DEVICE_TEXT} It can view the boat data but not change it.` : DEVICE_TEXT,
        buttons: renaming ? [openAccessRequests, removeDeviceAccess] : [removeDeviceAccess],
        hint: null
      };
    }
    case 'open':
      return {
        icon: 'monitor',
        title: 'Connected, server security is off',
        chip: { label: 'Full access', tone: 'elevated' },
        text: 'Anyone on this network can read and change the boat data. To sign in, turn on security in the Signal K Admin UI.',
        buttons: [],
        hint: null
      };
    case 'anonymous':
    case 'signed-out':
      return {
        icon: 'account_circle',
        title: session.kind === 'anonymous' ? 'Connected without signing in' : 'Not signed in',
        chip: session.kind === 'anonymous' ? { label: 'Read only', tone: 'neutral' } : null,
        text: session.kind === 'anonymous' ? READ_ONLY_TEXT : 'Sign in to use your Signal K account.',
        buttons: session.deviceAccessRequestsAllowed
          ? [{ action: 'request-device-access', label: 'Request device access', kind: 'text' }, signIn]
          : [signIn],
        hint: null
      };
    default:
      return { icon: 'account_circle', title: 'Checking sign-in…', chip: null, text: null, buttons: [], hint: null };
  }
}

/**
 * Sign-in section of Options › Connection: who is signed in on this browser, with which access, and the actions that
 * change it.
 */
@Component({
  selector: 'settings-session',
  templateUrl: './session.component.html',
  styleUrl: './session.component.scss',
  imports: [MatButton, MatChip, MatIcon]
})
export class SettingsSessionComponent {
  private readonly auth = inject(AuthenticationService);
  private readonly localConfig = inject(LocalConfigService);
  private readonly toast = inject(ToastService);
  private readonly dialogs = inject(DialogService);
  private readonly signInService = inject(SignInService);
  private readonly deviceAccess = inject(DeviceAccessService);
  private readonly connection = inject(ConnectionStateMachine);
  private readonly server = inject(SignalKConnectionService);

  protected readonly view = computed(() =>
    sessionView(this.auth.session(), this.auth.requestedDeviceName(), this.localConfig.deviceName()));
  /** Each action needs the server: they wait until it is back. */
  protected readonly serverLost = computed(() => this.connection.dataStreamLost().lost);

  /** The address of a page of the server's Admin UI. */
  protected adminUrl(path: string): string {
    return `${this.server.serverUrl}/admin/#/${path}`;
  }

  protected async run(action: TSessionAction): Promise<void> {
    switch (action) {
      case 'sign-in':
      case 'switch-user':
        // Signing in (as another user) replaces the session cookie; KIP follows, on this page (L-B1, L-B2).
        await this.signInService.signIn();
        break;
      case 'sign-out':
        // KIP goes back to the startup sign-in (L-C1). No automatic SSO there: it would sign the same user in (D15).
        this.localConfig.setSignInExpected(false);
        await this.auth.logout();
        break;
      case 'request-device-access': {
        const deviceName = await firstValueFrom(this.dialogs.openDeviceAccessDialog(false));
        if (deviceName) {
          // Approved, KIP follows as the device, on this page (L-B6): nothing to say here.
          this.tellDeviceAccessOutcome(await this.deviceAccess.request(deviceName));
        }
        break;
      }
      case 'remove-device-access':
        // KIP goes back to the startup sign-in: the user chooses how this display connects now (L-C2).
        this.localConfig.setSignInExpected(true);
        await this.auth.removeDeviceAccessToken();
        break;
      case 'cancel-request':
        this.auth.cancelDeviceAccessRequest();
        break;
    }
  }

  private tellDeviceAccessOutcome(outcome: TDeviceAccessOutcome): void {
    if (outcome === 'denied') {
      this.toast.show('The server administrator denied the device access request.', 5000, false, 'issue');
    } else if (outcome === 'failed') {
      this.toast.show('The Signal K server did not accept the device access request, or no longer has it. Request it again.', 0, false, 'problem');
    }
  }
}
