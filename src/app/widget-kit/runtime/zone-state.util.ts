import { States, TState } from '../../core/interfaces/signalk-interfaces';

/** Alerting states from least to most severe. */
const SEVERITY: TState[] = [States.Alert, States.Warn, States.Alarm, States.Emergency];

function severity(state: TState | string | null | undefined): number {
  return SEVERITY.indexOf(state as TState) + 1; // 0 = not alerting
}

/** The most severe alerting state in a list, or null when none is alerting. */
export function mostSevereState(states: (TState | null | undefined)[]): TState | null {
  let best: TState | null = null;
  for (const state of states) {
    if (severity(state) > severity(best)) best = state as TState;
  }
  return best;
}

