import type { IDialogChoiceData } from '../shared/dialog-choice/dialog-choice.component';

/** What KIP finds when a signed-in user or device has no configuration on the server yet. */
export interface IFirstStartSituation {
  /** A configuration from a KIP version before KIP 4 is on the server. */
  olderConfig: boolean;
  /** This browser already has dashboards (it was used without signing in). */
  browserConfig: boolean;
  /** A device access token, not a user. */
  device: boolean;
}

/**
 * The question to ask on a first start on the server, or null when there is nothing to choose: KIP then
 * starts from the admin's default configuration template, else from its blank configuration.
 * In both questions the other answer also starts there.
 *
 * @param situation What KIP found.
 * @returns The question, or null.
 * @example const question = firstStartPrompt({ olderConfig: false, browserConfig: true, device: false });
 */
export function firstStartPrompt(situation: IFirstStartSituation): IDialogChoiceData | null {
  if (situation.olderConfig) {
    return {
      title: 'Old Configuration Found',
      message: [
        'Your dashboard configuration from a previous version of KIP was found on the server. Do you wish to create an upgraded version of it? A copy of the original stays on the server as a backup.',
        'If you don\'t upgrade, KIP starts fresh.'
      ],
      primaryLabel: 'Upgrade',
      secondaryLabel: 'Don\'t upgrade'
    };
  }
  if (situation.browserConfig) {
    return {
      title: 'Local Browser Configuration Found',
      message: [situation.device
        ? 'This device has no KIP dashboards on the server yet, but this browser has some. Copy them to the server and use them for this device.'
        : 'Your account has no KIP dashboards on the server yet, but this browser has some. Copy them to your account, so they follow you on every device where you sign in?'],
      primaryLabel: 'Keep these dashboards',
      secondaryLabel: 'Start fresh'
    };
  }
  return null;
}
