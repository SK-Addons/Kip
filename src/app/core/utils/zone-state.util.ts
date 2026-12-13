import { States, TState } from '../interfaces/signalk-interfaces';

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

/**
 * The most severe alerting state among a device snapshot's `*State` fields (voltageState,
 * currentState, ...), or null when none is alerting. Multi-metric widgets (the electrical ones)
 * use it to colour a device's main reading when any of its readings is in an alerting zone.
 */
export function worstSnapshotState(snapshot: object): TState | null {
  return mostSevereState(Object.entries(snapshot).filter(([key]) => key.endsWith('State')).map(([, value]) => value as TState));
}
