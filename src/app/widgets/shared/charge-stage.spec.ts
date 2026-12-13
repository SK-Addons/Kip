import { describe, expect, it } from 'vitest';
import { chargeStageLabel, chargeStageStep } from './charge-stage';

describe('chargeStageStep', () => {
  it('matches stage names from different devices', () => {
    expect(chargeStageStep('Bulk')).toBe(0);
    expect(chargeStageStep(' boost ')).toBe(0);
    expect(chargeStageStep('acceptance')).toBe(1);
    expect(chargeStageStep('Absorption')).toBe(1);
    expect(chargeStageStep('floating')).toBe(2);
    expect(chargeStageStep('Equalization')).toBe(3);
    expect(chargeStageStep('storage')).toBe(3);
  });

  it('has no step for other modes', () => {
    expect(chargeStageStep('off')).toBe(-1);
    expect(chargeStageStep('inverting')).toBe(-1);
    expect(chargeStageStep('')).toBe(-1);
    expect(chargeStageStep(null)).toBe(-1);
  });
});

describe('chargeStageLabel', () => {
  it('trims and capitalises the first letter', () => {
    expect(chargeStageLabel(' float ')).toBe('Float');
    expect(chargeStageLabel('bulk charging')).toBe('Bulk charging');
    expect(chargeStageLabel('')).toBe('');
    expect(chargeStageLabel(null)).toBe('');
  });
});
