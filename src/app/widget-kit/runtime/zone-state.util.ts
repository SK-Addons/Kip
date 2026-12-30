import { States, TState } from '../../core/interfaces/signalk-interfaces';

/** Alerting states from least to most severe. */
const SEVERITY: TState[] = [States.Alert, States.Warn, States.Alarm, States.Emergency];

/** The rank of a state, from 1 (alert) to 4 (emergency); 0 when it is not alerting. */
export function severity(state: TState | string | null | undefined): number {
  return SEVERITY.indexOf(state as TState) + 1;
}

/** The most severe alerting state in a list, or null when none is alerting. */
export function mostSevereState(states: (TState | null | undefined)[]): TState | null {
  let best: TState | null = null;
  for (const state of states) {
    if (severity(state) > severity(best)) best = state as TState;
  }
  return best;
}

