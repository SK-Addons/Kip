import { describe, expect, it } from 'vitest';
import type { TSkUserLevel, TSessionKind } from '../interfaces/signalk-auth.interfaces';
import { sessionOf } from '../../../test-helpers/session.test-helper';
import { configStorageFor, needsSignInPage, TConfigStorage } from './config-storage.util';

/** One combination of `session-scenarios.md`, section 3: sign-in page at start and configuration storage. */
interface ICombination {
  id: string;
  who: string;
  kind: TSessionKind;
  level: TSkUserLevel | null;
  signInPage: { expected: boolean; notExpected: boolean };
  storage: TConfigStorage;
}

const COMBINATIONS: ICombination[] = [
  { id: 'C1', who: 'anyone, security off', kind: 'open', level: null, signInPage: { expected: false, notExpected: false }, storage: 'browser' },
  { id: 'C2', who: 'P1 admin', kind: 'user', level: 'admin', signInPage: { expected: false, notExpected: false }, storage: 'server' },
  { id: 'C2', who: 'P2 read/write', kind: 'user', level: 'readwrite', signInPage: { expected: false, notExpected: false }, storage: 'server' },
  { id: 'C3', who: 'P3 read-only account', kind: 'user', level: 'readonly', signInPage: { expected: false, notExpected: false }, storage: 'server-read-only' },
  { id: 'C4', who: 'P4 without an account, anonymous read allowed', kind: 'anonymous', level: null, signInPage: { expected: true, notExpected: false }, storage: 'browser' },
  { id: 'C5', who: 'nobody, sign-in required', kind: 'signed-out', level: null, signInPage: { expected: true, notExpected: true }, storage: 'browser' },
  { id: 'C6', who: 'P5 read/write device', kind: 'device', level: 'readwrite', signInPage: { expected: false, notExpected: false }, storage: 'server' },
  { id: 'C6', who: 'P5 admin device', kind: 'device', level: 'admin', signInPage: { expected: false, notExpected: false }, storage: 'server' },
  { id: 'C7', who: 'P5 read-only device', kind: 'device', level: 'readonly', signInPage: { expected: false, notExpected: false }, storage: 'server-read-only' }
];

describe('session scenarios: combinations', () => {
  it.each(COMBINATIONS)('$id $who: configuration in $storage', ({ kind, level, storage }) => {
    expect(configStorageFor(sessionOf(kind, { level }))).toBe(storage);
  });

  it.each(COMBINATIONS)('$id $who: sign-in page at start', ({ kind, level, signInPage }) => {
    const session = sessionOf(kind, { level });
    expect(needsSignInPage(session, true)).toBe(signInPage.expected);
    expect(needsSignInPage(session, false)).toBe(signInPage.notExpected);
  });

  it('keeps the browser while the first session check has no answer', () => {
    expect(configStorageFor(sessionOf('unknown'))).toBe('browser');
  });
});
