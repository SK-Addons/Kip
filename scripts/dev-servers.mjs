// Signal K servers the dev server can proxy to.
// dev-servers.json (in the repository) lists the shared ones; dev-servers.local.json (git-ignored)
// keeps each developer's own servers and the last one used.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sharedFile = join(root, 'dev-servers.json');
const localFile = join(root, 'dev-servers.local.json');

/** Server used when nothing was chosen yet. */
export const DEFAULT_SERVER_URL = 'http://localhost:3000';

/** Environment variable that carries the chosen server from the start script to the proxy configuration. */
export const SERVER_ENV = 'KIP_DEV_SERVER';

function readJson(file, fallback) {
  if (!existsSync(file)) return fallback;
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    console.warn(`[dev-server] Ignoring ${file}: ${error.message}`);
    return fallback;
  }
}

/** True for an http:// or https:// URL. */
export function isServerUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** The server URL without its path or trailing slash. */
export function normalizeServerUrl(value) {
  return new URL(value).origin;
}

/** The developer's own servers and the last one used, from dev-servers.local.json. */
function readLocal() {
  const local = readJson(localFile, {});
  return { servers: Array.isArray(local.servers) ? local.servers : [], last: local.last };
}

/** Shared servers first, then the developer's own; each `{ name, url }`. */
export function loadServers() {
  const shared = readJson(sharedFile, { servers: [] }).servers ?? [];
  return [...shared, ...readLocal().servers].filter(server => server?.url && isServerUrl(server.url));
}

/** The last server used on this machine, if any. */
export function lastServerUrl() {
  const last = readLocal().last;
  return last && isServerUrl(last) ? last : undefined;
}

/** Remembers the server as the last one used, and adds it to the developer's own list when it is new. */
export function rememberServer(url, name) {
  const local = readLocal();
  const known = loadServers().some(server => normalizeServerUrl(server.url) === url);
  if (known && local.last === url) return;
  const servers = known ? local.servers : [...local.servers, { name: name || new URL(url).host, url }];
  writeFileSync(localFile, `${JSON.stringify({ servers, last: url }, null, 2)}\n`);
}

/** The server the proxy targets: the one the start script chose, else the last one used, else localhost. */
export function currentServerUrl() {
  const fromEnv = process.env[SERVER_ENV];
  if (fromEnv && isServerUrl(fromEnv)) return fromEnv;
  return lastServerUrl() ?? DEFAULT_SERVER_URL;
}
