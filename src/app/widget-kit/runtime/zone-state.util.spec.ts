import { States } from '../../core/interfaces/signalk-interfaces';
import { mostSevereState } from './zone-state.util';

describe('zone-state.util', () => {
  it('mostSevereState returns the most severe alerting state', () => {
    expect(mostSevereState([States.Alert, States.Alarm, States.Warn])).toBe(States.Alarm);
    expect(mostSevereState([null, States.Emergency, States.Alarm])).toBe(States.Emergency);
  });

  it('mostSevereState ignores non-alerting states', () => {
    expect(mostSevereState([States.Normal, States.Nominal, null, undefined])).toBeNull();
    expect(mostSevereState([])).toBeNull();
  });
});
