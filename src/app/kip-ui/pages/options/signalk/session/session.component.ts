import { Component, computed, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { MatButton } from '@angular/material/button';
import { MatChip } from '@angular/material/chips';
import { MatIcon } from '@angular/material/icon';
import { AuthenticationService, type TDeviceAccessOutcome } from '../../../../../core/session/authentication.service';
import { LocalConfigService } from '../../../../../core/config/local-config.service';
import { ToastService } from '../../../../../core/services/toast.service';
import { DialogService } from '../../../../../core/services/dialog.service';
import { SsoSignInService } from '../../../../../core/session/sso-sign-in.service';
import type { ISession, TSkUserLevel } from '../../../../../core/interfaces/signalk-auth.interfaces';
import { ConnectionStateMachine } from '../../../../../core/services/connection-state-machine.service';

type TSessionAction = 'sign-in' | 'sign-out' | 'switch-user' | 'request-device-access' | 'remove-device-access' | 'cancel-request';
type TChipTone = 'elevated' | 'primary' | 'neutral' | 'tertiary';

interface ISessionButton {
  action: TSessionAction;
  label: string;
  kind: 'filled' | 'outlined' | 'text';
}

/** What the Session block shows for one state. */
export interface ISessionView {
  icon: 'account_circle' | 'monitor';
  title: string;
  chip: { label: string; tone: TChipTone } | null;
  /** Paragraphs under the title. */
  text: string[];
  /** What the actions do, as bullet points under the text: the action, then its effect. */
  notes: { action: string; effect: string }[];
  buttons: ISessionButton[];
}

const DEVICE_TEXT = 'This device connects to Signal K on its own and always opens with its own dashboards and settings, whoever uses it. Nobody needs to sign in. What it can do follows the access level approved in the Signal K Admin UI.';
const SIGNED_IN_NOTES = [
  {
    action: 'Sign out',
    effect: 'if the Signal K Admin UI is open in another tab of this same browser, you are signed out there too. Your other phones, tablets and computers stay signed in.'
  },
  {
    action: 'Switch user',
    effect: 'sign in with another Signal K account on this device. KIP restarts with that user\'s dashboards and settings, and the Admin UI open in this browser switches to that user too.'
  }
];
const READ_ONLY_TEXT = 'Read only: you can view the boat data but not change it.';
const LEVEL_CHIPS: Record<TSkUserLevel, { label: string; tone: TChipTone }> = {
  admin: { label: 'Admin', tone: 'elevated' },
  readwrite: { label: 'Read/Write', tone: 'primary' },
  readonly: { label: 'Read only', tone: 'neutral' }
};

/**
 * Builds the Session block content for a session.
 *
 * @param session The current session.
 * @param pending A device access request waits for approval.
 * @returns What to show.
 * @example sessionView(auth.session(), auth.deviceAccessPending())
 */
export function sessionView(session: ISession, pending: boolean): ISessionView {
  const levelChip = session.level ? LEVEL_CHIPS[session.level] : null;
  const signIn: ISessionButton = { action: 'sign-in', label: 'Sign in', kind: 'filled' };
  if (pending && session.kind !== 'user' && session.kind !== 'device') {
    return {
      icon: 'monitor',
      title: 'Device access requested',
      chip: { label: 'Waiting for approval', tone: 'tertiary' },
      text: ['Approve it in the Signal K Admin UI, under Security › Access Requests. KIP continues on its own as soon as it is approved.'],
      notes: [],
      buttons: [{ action: 'cancel-request', label: 'Cancel request', kind: 'outlined' }]
    };
  }
  switch (session.kind) {
    case 'user':
      return {
        icon: 'account_circle',
        title: `Signed in as: ${session.name ?? 'unknown user'}`,
        chip: levelChip,
        text: session.level === 'readonly' ? [READ_ONLY_TEXT] : [],
        notes: SIGNED_IN_NOTES,
        buttons: [
          { action: 'sign-out', label: 'Sign out', kind: 'outlined' },
          { action: 'switch-user', label: 'Switch user', kind: 'text' }
        ]
      };
    case 'device':
      return {
        icon: 'monitor',
        title: `Device access: ${session.name ?? 'this device'}`,
        chip: levelChip,
        text: [DEVICE_TEXT],
        notes: [
          { action: 'Remove device access', effect: 'this device stops connecting on its own. KIP then asks how to connect: sign in with a Signal K account, continue without signing in, or request device access again.' },
          { action: 'Change the access level', effect: 'no need to remove device access. An administrator changes it in the Signal K Admin UI, under Security › Devices. This device uses the new level the next time KIP starts.' }
        ],
        buttons: [{ action: 'remove-device-access', label: 'Remove device access', kind: 'outlined' }]
      };
    case 'open':
      return {
        icon: 'monitor',
        title: 'Connected, server security is off',
        chip: { label: 'Full access', tone: 'elevated' },
        text: ['Anyone on this network can read and change the boat data. To sign in, turn on security in the Signal K Admin UI.'],
        notes: [],
        buttons: []
      };
    case 'anonymous':
    case 'signed-out':
      return {
        icon: 'account_circle',
        title: session.kind === 'anonymous' ? 'Connected without signing in' : 'Not signed in',
        chip: session.kind === 'anonymous' ? { label: 'Read only', tone: 'neutral' } : null,
        text: session.kind === 'anonymous' ? [`${READ_ONLY_TEXT} Sign in to use your Signal K account.`] : ['Sign in to use your Signal K account.'],
        notes: [],
        buttons: session.deviceAccessRequestsAllowed
          ? [{ action: 'request-device-access', label: 'Request device access', kind: 'text' }, signIn]
          : [signIn]
      };
    default:
      return { icon: 'account_circle', title: 'Checking sign-in…', chip: null, text: [], notes: [], buttons: [] };
  }
}

/**
 * Session block of Settings › Connectivity: who is signed in on this browser, with which access,
 * and the actions that change it.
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
  private readonly sso = inject(SsoSignInService);
  private readonly connection = inject(ConnectionStateMachine);

  protected readonly view = computed(() => sessionView(this.auth.session(), this.auth.deviceAccessPending()));
  /** Each action needs the server, and most restart KIP, which the server serves: they wait until it is back. */
  protected readonly serverLost = computed(() => this.connection.dataStreamLost().lost);

  protected async run(action: TSessionAction): Promise<void> {
    switch (action) {
      case 'sign-in':
      case 'switch-user':
        // Signing in (as another user) replaces the session cookie; KIP then restarts with that user.
        if (await firstValueFrom(this.dialogs.openSignInDialog(false)) === 'sso') {
          // The page leaves for the provider and comes back signed in (D13).
          this.localConfig.setSignInExpected(true);
          this.sso.signIn(this.auth.session().sso);
        }
        break;
      case 'sign-out':
        // KIP restarts without a user and stays so: no sign-in page at the next start.
        this.localConfig.setSignInExpected(false);
        await this.auth.logout();
        break;
      case 'request-device-access':
        if (await firstValueFrom(this.dialogs.openDeviceAccessDialog(false))) {
          // An approved token restarts KIP as the device (identityChanged$): nothing to say here.
          this.tellDeviceAccessOutcome(await this.auth.requestDeviceAccess(this.localConfig.kipUUID()));
        }
        break;
      case 'remove-device-access':
        // KIP restarts on the sign-in dialog: the user chooses how this display connects now.
        this.localConfig.setSignInExpected(true);
        this.auth.removeDeviceAccessToken();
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
