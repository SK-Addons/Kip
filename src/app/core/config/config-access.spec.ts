import { describe, expect, it } from 'vitest';
import type { TSessionKind, TSkUserLevel } from '../interfaces/signalk-auth.interfaces';
import { sessionOf } from '../../../test-helpers/session.test-helper';
import { configAccessFor, IConfigAccess } from './config-access';

/** One combination of `session-scenarios.md`, section 3: where the configuration lives and what may be done with it. */
interface ICombination extends IConfigAccess {
  id: string;
  who: string;
  kind: TSessionKind;
  level: TSkUserLevel | null;
}

const COMBINATIONS: ICombination[] = [
  { id: 'C1', who: 'anyone, security off', kind: 'open', level: null, storage: 'browser', canSave: true, canReplace: true, canWriteGlobal: false },
  { id: 'C2', who: 'P1 admin', kind: 'user', level: 'admin', storage: 'server', canSave: true, canReplace: true, canWriteGlobal: true },
  { id: 'C2', who: 'P2 read/write', kind: 'user', level: 'readwrite', storage: 'server', canSave: true, canReplace: true, canWriteGlobal: false },
  { id: 'C3', who: 'P3 read-only account', kind: 'user', level: 'readonly', storage: 'server-read-only', canSave: false, canReplace: false, canWriteGlobal: false },
  { id: 'C4', who: 'P4 without an account, anonymous read allowed', kind: 'anonymous', level: null, storage: 'browser', canSave: true, canReplace: true, canWriteGlobal: false },
  { id: 'C5', who: 'nobody, sign-in required', kind: 'signed-out', level: null, storage: 'browser', canSave: true, canReplace: true, canWriteGlobal: false },
  { id: 'C6', who: 'P5 read/write device', kind: 'device', level: 'readwrite', storage: 'server', canSave: true, canReplace: true, canWriteGlobal: false },
  { id: 'C6', who: 'P5 admin device', kind: 'device', level: 'admin', storage: 'server', canSave: true, canReplace: true, canWriteGlobal: true },
  { id: 'C7', who: 'P5 read-only device', kind: 'device', level: 'readonly', storage: 'server-read-only', canSave: false, canReplace: false, canWriteGlobal: false }
];

describe('configAccessFor', () => {
  it.each(COMBINATIONS)('$id $who: configuration in $storage', ({ kind, level, storage, canSave, canReplace, canWriteGlobal }) => {
    expect(configAccessFor(sessionOf(kind, { level }))).toEqual({ storage, canSave, canReplace, canWriteGlobal });
  });

  it('keeps the browser while the first session check has no answer', () => {
    expect(configAccessFor(sessionOf('unknown')).storage).toBe('browser');
  });
});
