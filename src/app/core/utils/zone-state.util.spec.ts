import { States } from '../interfaces/signalk-interfaces';
import { mostSevereState, worstSnapshotState } from './zone-state.util';

describe('zone-state.util', () => {
  it('mostSevereState returns the most severe alerting state', () => {
    expect(mostSevereState([States.Alert, States.Alarm, States.Warn])).toBe(States.Alarm);
    expect(mostSevereState([null, States.Emergency, States.Alarm])).toBe(States.Emergency);
  });

  it('mostSevereState ignores non-alerting states', () => {
    expect(mostSevereState([States.Normal, States.Nominal, null, undefined])).toBeNull();
    expect(mostSevereState([])).toBeNull();
  });

  it('worstSnapshotState reads only the *State fields of a snapshot', () => {
    const snapshot = { id: 'alarm', voltage: 12, voltageState: States.Warn, currentState: States.Alert, name: 'warn' };
    expect(worstSnapshotState(snapshot)).toBe(States.Warn);
    expect(worstSnapshotState({ id: '1', voltageState: States.Normal })).toBeNull();
  });
});
