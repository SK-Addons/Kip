import type { IDialogChoiceData } from '../shared/dialog-choice/dialog-choice.component';

/**
 * The question about a configuration KIP cannot use: start fresh in its place, or change nothing.
 *
 * @param why Why KIP cannot use it, in one sentence.
 * @param place Where it is, and where a copy of it stays.
 * @returns The question.
 * @example startFreshPrompt('Your configuration comes from a newer, unsupported version of KIP.', 'server')
 */
export function startFreshPrompt(why: string, place: 'server' | 'browser'): IDialogChoiceData {
  return {
    title: 'Unsupported Configuration',
    message: [`${why} Do you want to start fresh?`, `A copy of it stays ${place === 'server' ? 'on the server' : 'in this browser'}.`],
    primaryLabel: 'Start fresh',
    secondaryLabel: 'Cancel'
  };
}
