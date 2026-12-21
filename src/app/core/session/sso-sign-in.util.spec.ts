import { describe, expect, it } from 'vitest';
import { isSafeReturnPath, ssoSignInUrl } from './sso-sign-in.util';

const origin = 'http://boat.local:3000';

describe('sso-sign-in util', () => {
  it.each([
    '/@mxtommy/kip/',
    '/@mxtommy/kip/#/dashboard/2',
    '/@mxtommy/kip/?x=1#/options'
  ])('D13 accepts a path on the same origin as the way back (%s)', path => {
    expect(isSafeReturnPath(path, origin)).toBe(true);
  });

  it.each([
    ['empty', ''],
    ['relative', '@mxtommy/kip/'],
    ['another site', 'https://evil.example/'],
    ['protocol-relative', '//evil.example/'],
    ['backslash', '/\\evil.example/'],
    ['control character', '/kip/\n'],
    ['normalised to another site', '/a/..//evil.example/']
  ])('D13 refuses an unsafe way back (%s)', (_name, path) => {
    expect(isSafeReturnPath(path, origin)).toBe(false);
  });

  it('D13 adds the way back to the server SSO login', () => {
    expect(ssoSignInUrl('/signalk/v1/auth/oidc/login', '/@mxtommy/kip/#/options', origin))
      .toBe('/signalk/v1/auth/oidc/login?redirect=%2F%40mxtommy%2Fkip%2F%23%2Foptions');
  });

  it('D13 leaves an unsafe way back out', () => {
    expect(ssoSignInUrl('/signalk/v1/auth/oidc/login', '//evil.example/', origin)).toBe('/signalk/v1/auth/oidc/login');
  });
});
