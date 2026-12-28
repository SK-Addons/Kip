import type { IDialogChoiceData } from '../shared/dialog-choice/dialog-choice.component';

/**
 * The question about the configuration of an older KIP: upgrade it, or start fresh.
 *
 * @param place Where it is.
 * @param originalStays The original stays where the older KIP left it.
 * @returns The question.
 * @example const question = upgradePrompt('server', true);
 */
export function upgradePrompt(place: 'server' | 'browser', originalStays: boolean): IDialogChoiceData {
  return {
    title: 'Old Configuration Found',
    message: [
      `Your dashboard configuration from a previous version of KIP was found ${place === 'server' ? 'on the server' : 'in this browser'}. Do you want to upgrade it, or start fresh?`,
      ...(originalStays ? [`A copy of the original stays ${place === 'server' ? 'on the server' : 'in this browser'}.`] : [])
    ],
    primaryLabel: 'Upgrade',
    secondaryLabel: 'Start fresh'
  };
}

/**
 * The admin's second question (CF-U1): Global's configurations of an older KIP become templates, or none is made.
 *
 * @returns The question.
 * @example const question = templatesUpgradePrompt();
 */
export function templatesUpgradePrompt(): IDialogChoiceData {
  return {
    title: 'Old Templates Found',
    message: ['Shared configurations from a previous version of KIP were found on the server. Do you want to upgrade them into templates, or start without templates?'],
    primaryLabel: 'Upgrade',
    secondaryLabel: 'Start fresh'
  };
}

/**
 * The same question for read-only access, which can save nothing: a converted copy, or a fresh configuration, for the
 * visit.
 *
 * @returns The question.
 * @example const question = readOnlyUpgradePrompt();
 */
export function readOnlyUpgradePrompt(): IDialogChoiceData {
  return {
    title: 'Old Configuration Found',
    message: [
      'Your dashboard configuration from a previous version of KIP was found on the server. Your access is read only, so KIP cannot save its upgrade. To upgrade it for good, ask your Signal K administrator for write access.',
      'For this visit, do you want to use a converted copy, or start fresh? Nothing is saved.'
    ],
    primaryLabel: 'Use a converted copy',
    secondaryLabel: 'Start fresh'
  };
}
