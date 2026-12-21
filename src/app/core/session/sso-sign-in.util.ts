import type { ISsoInfo } from '../interfaces/signalk-auth.interfaces';

/** The query parameter the server's SSO login reads as the way back after sign-in. */
const REDIRECT_PARAM = 'redirect';

/**
 * Whether a path is a safe way back after an SSO sign-in: a path on this page's own origin, never
 * another site. Mirrors the server's own check, so KIP never builds an open redirect.
 *
 * @param path The path to check, such as `/@mxtommy/kip/#/options`.
 * @param origin The page's origin.
 * @returns True when the path stays on `origin`.
 * @example isSafeReturnPath('/@mxtommy/kip/#/', window.location.origin); // true
 */
export function isSafeReturnPath(path: string | null | undefined, origin: string): boolean {
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return false;
  for (let i = 0; i < path.length; i++) {
    const code = path.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
  }
  try {
    const resolved = new URL(path, origin);
    // A path such as '/a/..//evil' resolves to '//evil'.
    return resolved.origin === origin && !resolved.pathname.startsWith('//');
  } catch {
    return false;
  }
}

/**
 * The name to show for the server's SSO provider: its configured name, else "SSO".
 *
 * @param sso The server's SSO settings.
 * @returns The provider's name.
 * @example ssoProviderName(session.sso); // 'SSO'
 */
export function ssoProviderName(sso: ISsoInfo): string {
  return sso.providerName || 'SSO';
}

/**
 * Builds the address of the server's SSO sign-in, with the way back to KIP. An unsafe way back is left
 * out: the server then returns to its home page.
 *
 * @param loginUrl The server's SSO login path (`loginStatus.oidcLoginUrl`).
 * @param returnPath Where KIP should come back to.
 * @param origin The page's origin.
 * @returns The address to send the page to.
 * @example ssoSignInUrl('/signalk/v1/auth/oidc/login', '/@mxtommy/kip/#/', origin);
 * // '/signalk/v1/auth/oidc/login?redirect=%2F%40mxtommy%2Fkip%2F%23%2F'
 */
export function ssoSignInUrl(loginUrl: string, returnPath: string, origin: string): string {
  if (!isSafeReturnPath(returnPath, origin)) return loginUrl;
  const separator = loginUrl.includes('?') ? '&' : '?';
  return `${loginUrl}${separator}${REDIRECT_PARAM}=${encodeURIComponent(returnPath)}`;
}
