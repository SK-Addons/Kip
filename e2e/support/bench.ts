import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const E2E_DIR = resolve(__dirname, '..');
const REPO_DIR = resolve(E2E_DIR, '..');

// e2e/.env holds this machine's changes to the bench, if any.
const LOCAL_ENV = resolve(E2E_DIR, '.env');
if (existsSync(LOCAL_ENV)) process.loadEnvFile(LOCAL_ENV);

const port = (name: string, fallback: string): string => process.env[name] ?? fallback;

/** The test bench: where its Signal K servers answer, and their accounts (the same on each). */
export const bench = {
  servers: {
    /** M2−: security on, no anonymous read, device access requests accepted. The default for tests. */
    noAnonymousRead: `http://localhost:${port('KIP_E2E_SIGNALK_PORT', '3300')}`,
    /** M2+: the same, with anonymous read. */
    anonymousRead: `http://localhost:${port('KIP_E2E_SIGNALK_ANONYMOUS_READ_PORT', '3301')}`,
    /** M3−: SSO through the bench's Authelia, no anonymous read. */
    sso: `http://localhost:${port('KIP_E2E_SIGNALK_SSO_PORT', '3302')}`,
    /** M3−, with automatic SSO sign-in (D14). */
    ssoAuto: `http://localhost:${port('KIP_E2E_SIGNALK_SSO_AUTO_PORT', '3303')}`,
    /** M1: the server's security is off. */
    securityOff: `http://localhost:${port('KIP_E2E_SIGNALK_SECURITY_OFF_PORT', '3304')}`
  },
  /** The bench's SSO provider (Authelia, self-signed certificate). */
  ssoProvider: `https://127.0.0.1:${port('KIP_E2E_SSO_PROVIDER_PORT', '9192')}`,
  /** SSO accounts, created in Signal K at their first sign-in: Read/Write, and Read only. */
  ssoUsers: { crew: 'sso-crew', guest: 'sso-guest' },
  kipPath: '/@mxtommy/kip/',
  keepRunning: process.env['KIP_E2E_KEEP_BENCH'] === '1',
  /** Every bench account uses this password. */
  password: 'kip-e2e',
  users: {
    admin: 'admin',
    readWrite: 'skipper',
    readOnly: 'guest',
    /** Read/Write, kept for tests that change the user's configuration, so other tests never see it. */
    crew: 'crew'
  }
} as const;

/** What the bench serves: the app build and the plugin build. */
export const BUILD_FILES = [resolve(REPO_DIR, 'public/index.html'), resolve(REPO_DIR, 'plugin/index.js')];

/**
 * Restarts one of the bench's Signal K servers and waits until it answers again. The server forgets what
 * it keeps in memory, such as pending device access requests, and starts from the bench configuration again.
 *
 * @param service The Compose service: `signalk` (no anonymous read, the default) or `signalk-anonymous-read`.
 */
export function restartSignalK(service: 'signalk' | 'signalk-anonymous-read' = 'signalk'): void {
  compose(['restart', service]);
  compose(['up', '-d', '--wait']);
}

/**
 * Runs `docker compose` on the bench's project, with this process's environment (Docker's own
 * variables, such as `DOCKER_CONTEXT`, apply).
 *
 * @param args The compose command, such as `['up', '-d', '--wait']`.
 */
export function compose(args: string[]): void {
  execFileSync('docker', ['compose', '-f', resolve(E2E_DIR, 'bench/docker-compose.yml'), ...args], {
    stdio: 'inherit',
    env: process.env
  });
}
