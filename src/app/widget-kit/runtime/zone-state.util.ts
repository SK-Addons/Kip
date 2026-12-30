import { severity, type TState } from '../../core/interfaces/signalk-interfaces';

/** The most severe alerting state in a list, or null when none is alerting. */
export function mostSevereState(states: (TState | null | undefined)[]): TState | null {
  let best: TState | null = null;
  for (const state of states) {
    if (severity(state) > severity(best)) best = state as TState;
  }
  return best;
}

