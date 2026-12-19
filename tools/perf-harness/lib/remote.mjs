/*
 * A browser on another machine, through Docker: measure on the hardware KIP runs on (a
 * Raspberry Pi) while the builds, the mock Signal K server and the reports stay here.
 *
 * `--remote <docker context>` (e.g. `pi`, an ssh:// context):
 *   - builds once a small Debian image with Chromium on that machine
 *     (`perf-harness-chromium`, removed with `--remote-cleanup`);
 *   - runs it headless, on the host network, with its DevTools port bound to the remote
 *     localhost only, reached from here through an ssh tunnel (never open on the LAN);
 *   - the browser loads KIP and the mock server from this machine's LAN address.
 * The container is removed at the end of the run, also after an error or Ctrl-C.
 */
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { lookup } from 'node:dns/promises';
import { networkInterfaces } from 'node:os';

const run = promisify(execFile);
export const REMOTE_IMAGE = 'perf-harness-chromium';
const CONTAINER = 'perf-harness-chromium-run';
const REMOTE_CDP_PORT = 9222;

const DOCKERFILE = `FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
`;

const CHROMIUM_ARGS = [
  '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--user-data-dir=/tmp/profile',
  `--remote-debugging-port=${REMOTE_CDP_PORT}`, '--remote-debugging-address=127.0.0.1',
  '--enable-precise-memory-info', '--js-flags=--expose-gc', '--no-first-run', 'about:blank',
];

const docker = (context, args, opts = {}) => run('docker', ['--context', context, ...args], { maxBuffer: 1 << 24, ...opts });

/** The ssh host of an ssh:// Docker context, for the tunnel and for the browser's address. */
async function sshHostOf(context) {
  const { stdout } = await run('docker', ['context', 'inspect', context, '--format', '{{.Endpoints.docker.Host}}']);
  const endpoint = stdout.trim();
  if (!endpoint.startsWith('ssh://')) throw new Error(`docker context ${context} is not an ssh:// context (${endpoint})`);
  return endpoint.slice('ssh://'.length);
}

/** The hostname ssh resolves an alias to (e.g. pi → rpi.local). */
async function sshHostname(alias) {
  const { stdout } = await run('ssh', ['-G', alias]);
  return stdout.split('\n').find((l) => l.startsWith('hostname '))?.slice('hostname '.length).trim() ?? alias;
}

/** This machine's IPv4 address on the remote machine's /24, so the remote browser can reach the mock server. */
async function localAddressFacing(remoteHost) {
  const { address } = await lookup(remoteHost, { family: 4 });
  const prefix = address.split('.').slice(0, 3).join('.') + '.';
  const mine = Object.values(networkInterfaces()).flat()
    .find((i) => i && i.family === 'IPv4' && !i.internal && i.address.startsWith(prefix));
  if (!mine) throw new Error(`no local IPv4 address on ${prefix}0/24 (the network of ${remoteHost}); set --app-host`);
  return mine.address;
}

async function ensureImage(context) {
  const { stdout } = await docker(context, ['images', '-q', REMOTE_IMAGE]);
  if (stdout.trim()) return;
  console.log(`[remote] building ${REMOTE_IMAGE} on ${context} (once) …`);
  await new Promise((resolve, reject) => {
    const p = spawn('docker', ['--context', context, 'build', '-t', REMOTE_IMAGE, '-'], { stdio: ['pipe', 'inherit', 'inherit'] });
    p.stdin.end(DOCKERFILE);
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`docker build -> ${code}`))));
  });
}

async function waitForCdp(url, deadlineMs = 60000) {
  const end = Date.now() + deadlineMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(`${url}/json/version`);
      if (r.ok) return (await r.json()).Browser;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no DevTools endpoint at ${url}`);
}

/**
 * Start Chromium on the remote machine and tunnel its DevTools port here.
 * @param {{ context: string, appHost?: string, localPort?: number }} o
 * @returns {Promise<{ cdpUrl: string, appHost: string, label: string, rssKB: (pids: number[]) => Promise<number|null>, stop: () => Promise<void> }>}
 */
export async function startRemoteChromium({ context, appHost, localPort = 9333 }) {
  const sshHost = await sshHostOf(context);
  const remoteHost = await sshHostname(sshHost);
  const host = appHost || await localAddressFacing(remoteHost);
  await ensureImage(context);
  await docker(context, ['rm', '-f', CONTAINER]).catch(() => {});
  await docker(context, ['run', '-d', '--rm', '--name', CONTAINER, '--network', 'host', '--shm-size=1g',
    REMOTE_IMAGE, 'chromium', ...CHROMIUM_ARGS]);
  const tunnel = spawn('ssh', ['-N', '-o', 'ExitOnForwardFailure=yes', '-L', `${localPort}:127.0.0.1:${REMOTE_CDP_PORT}`, sshHost], { stdio: 'ignore' });
  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    tunnel.kill();
    await docker(context, ['rm', '-f', CONTAINER]).catch(() => {});
  };
  for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => { stop().finally(() => process.exit(130)); });
  const cdpUrl = `http://127.0.0.1:${localPort}`;
  try {
    const version = await waitForCdp(cdpUrl);
    console.log(`[remote] ${version} on ${remoteHost} (docker context ${context}); app served to it from ${host}`);
  } catch (e) {
    await stop();
    throw e;
  }
  const rssKB = async (pids) => {
    if (!pids.length) return null;
    try {
      const { stdout } = await docker(context, ['exec', CONTAINER, 'sh', '-c',
        `for p in ${pids.join(' ')}; do grep VmRSS /proc/$p/status 2>/dev/null; done`]);
      // The page's renderer is the largest: Chromium also keeps spare and blank-page renderers.
      const largest = Math.max(0, ...stdout.split('\n').map((l) => Number(l.replace(/\D+/g, ' ').trim().split(' ')[0])).filter((n) => n > 0));
      return largest || null;
    } catch {
      return null;
    }
  };
  return { cdpUrl, appHost: host, label: `${remoteHost} (docker context ${context})`, rssKB, stop };
}

/**
 * Remove the image built by startRemoteChromium from the remote machine.
 * @param {string} context docker context
 */
export async function removeRemoteImage(context) {
  await docker(context, ['rm', '-f', CONTAINER]).catch(() => {});
  await docker(context, ['rmi', '-f', REMOTE_IMAGE]).catch(() => {});
  console.log(`[remote] removed ${REMOTE_IMAGE} from ${context}`);
}
