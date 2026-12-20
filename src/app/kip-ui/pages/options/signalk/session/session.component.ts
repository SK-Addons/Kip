import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatChip } from '@angular/material/chips';
import { MatIcon } from '@angular/material/icon';
import { AuthenticationService } from '../../../../../core/services/authentication.service';
import { SettingsService } from '../../../../../core/services/settings.service';
import { SignalkRequestsService } from '../../../../../core/services/signalk-requests.service';
import type { ISession, TSkUserLevel } from '../../../../../core/interfaces/signalk-auth.interfaces';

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
  text: string;
  buttons: ISessionButton[];
}

const SIGNED_IN_TEXT = 'Your configuration is saved on the server under this user. Signing out also signs out the Signal K Admin UI open in this browser; other devices stay signed in.';
const READ_ONLY_TEXT = 'Read-only access: the configuration loads from the server, but changes are not saved and last until KIP reloads.';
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
 * @example sessionView(auth.session(), requests.deviceAccessPending())
 */
export function sessionView(session: ISession, pending: boolean): ISessionView {
  const levelChip = session.level ? LEVEL_CHIPS[session.level] : null;
  const signIn: ISessionButton = { action: 'sign-in', label: 'Sign in', kind: 'filled' };
  if (pending && session.kind !== 'user' && session.kind !== 'device') {
    return {
      icon: 'monitor',
      title: 'Device access requested',
      chip: { label: 'Waiting for approval', tone: 'tertiary' },
      text: 'Approve it in the Signal K Admin UI under Security › Access Requests. KIP picks up the token as soon as it is approved.',
      buttons: [{ action: 'cancel-request', label: 'Cancel request', kind: 'text' }]
    };
  }
  switch (session.kind) {
    case 'user':
      return {
        icon: 'account_circle',
        title: `Signed in as ${session.name ?? 'unknown user'}`,
        chip: levelChip,
        text: session.level === 'readonly' ? `${READ_ONLY_TEXT} Ask the server administrator for Read/Write access to save them.` : SIGNED_IN_TEXT,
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
        text: session.level === 'readonly'
          ? `No user is signed in. This device uses an access token approved on the server. ${READ_ONLY_TEXT}`
          : 'No user is signed in. This device uses an access token approved on the server; its configuration is saved on the server under this device.',
        buttons: [{ action: 'remove-device-access', label: 'Remove device access', kind: 'text' }, signIn]
      };
    case 'open':
      return {
        icon: 'monitor',
        title: 'Connected, server security is off',
        chip: { label: 'Full access', tone: 'elevated' },
        text: 'Anyone on this network can read and change the boat data. Your configuration is stored in this browser. To sign in or save it on the server, turn on security in the Signal K Admin UI.',
        buttons: []
      };
    case 'anonymous':
    case 'signed-out':
      return {
        icon: 'account_circle',
        title: session.kind === 'anonymous' ? 'Connected without signing in' : 'Not signed in',
        chip: session.kind === 'anonymous' ? { label: 'Read only', tone: 'neutral' } : null,
        text: 'Your configuration is stored in this browser only. Sign in to save it on the server and find it on any device.',
        buttons: session.deviceAccessRequestsAllowed
          ? [{ action: 'request-device-access', label: 'Request device access', kind: 'text' }, signIn]
          : [signIn]
      };
    default:
      return { icon: 'account_circle', title: 'Checking sign-in…', chip: null, text: '', buttons: [] };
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
  private readonly settings = inject(SettingsService);
  private readonly requests = inject(SignalkRequestsService);
  private readonly router = inject(Router);

  protected readonly view = computed(() => sessionView(this.auth.session(), this.requests.deviceAccessPending()));

  protected async run(action: TSessionAction): Promise<void> {
    switch (action) {
      case 'sign-in':
        await this.router.navigate(['/login']);
        break;
      case 'sign-out':
        // KIP restarts without a user and stays so: no sign-in page at the next start.
        this.settings.setSignInExpected(false);
        await this.auth.logout();
        break;
      case 'switch-user':
        // KIP restarts on the sign-in page.
        this.settings.setSignInExpected(true);
        await this.auth.logout();
        break;
      case 'request-device-access':
        this.requests.requestDeviceAccessToken();
        break;
      case 'remove-device-access':
        this.auth.removeDeviceAccessToken();
        break;
      case 'cancel-request':
        this.requests.cancelDeviceAccessRequest();
        break;
    }
  }
}
