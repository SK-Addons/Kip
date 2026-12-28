import type { IDialogChoiceData } from '../shared/dialog-choice/dialog-choice.component';

/**
 * The question about a configuration KIP cannot use: start fresh in its place, or change nothing.
 *
 * @param why Why KIP cannot use it, in one sentence.
 * @returns The question.
 * @example startFreshPrompt('Your configuration comes from a newer, unsupported version of KIP.')
 */
export function startFreshPrompt(why: string): IDialogChoiceData {
  return {
    title: 'Unsupported Configuration',
    message: [`${why} Do you want to start fresh?`],
    primaryLabel: 'Start fresh',
    secondaryLabel: 'Cancel'
  };
}
