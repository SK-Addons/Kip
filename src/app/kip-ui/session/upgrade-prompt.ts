import type { IDialogChoiceData } from '../shared/dialog-choice/dialog-choice.component';

/**
 * The question about the configuration of an older KIP: upgrade it, or start fresh.
 *
 * @param place Where it is.
 * @param originalStays The older KIP's file keeps the original.
 * @returns The question.
 * @example const question = upgradePrompt('server', true);
 */
export function upgradePrompt(place: 'server' | 'browser', originalStays: boolean): IDialogChoiceData {
  return {
    title: 'Old Configuration Found',
    message: [
      `Your dashboard configuration from a previous version of KIP was found ${place === 'server' ? 'on the server' : 'in this browser'}. Do you want to upgrade it, or start fresh?`,
      ...(originalStays ? ['A copy of the original stays on the server.'] : [])
    ],
    primaryLabel: 'Upgrade',
    secondaryLabel: 'Start fresh'
  };
}
