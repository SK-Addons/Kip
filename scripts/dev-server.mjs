// `npm run dev`: asks which Signal K server to use, then starts the Angular dev server with a proxy to it.
// The browser loads KIP and talks to Signal K at the same address, as when the server serves KIP,
// so the session cookie and sign-in work in development too.
//
//   npm run dev                          menu (Enter = last server used)
//   npm run dev -- demo                  a saved server, by part of its name
//   npm run dev -- http://boat.local:3000
//   npm run dev -- --lan                 also open to phones and tablets on this network
//   npm run dev -- --port=4300           other options go to `ng serve`
import { execFileSync, spawn } from 'node:child_process';
import { hostname, networkInterfaces, platform } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import {
  DEFAULT_SERVER_URL, SERVER_ENV, isServerUrl, lastServerUrl, loadServers, normalizeServerUrl, rememberServer
} from './dev-servers.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const LAN_FLAG = '--lan';
const args = process.argv.slice(2);
const choiceIndex = args.findIndex(arg => !arg.startsWith('-'));
const choice = choiceIndex >= 0 ? args[choiceIndex] : undefined;
const lanFlag = args.includes(LAN_FLAG);
const ngArgs = args.filter((arg, index) => index !== choiceIndex && arg !== LAN_FLAG);

/**
 * This computer's name on the local network, so a phone can open it without an IP address. Lower case:
 * browsers send the host name in lower case, and the dev server compares it as written.
 */
function networkName() {
  if (platform() === 'darwin') {
    try {
      return `${execFileSync('scutil', ['--get', 'LocalHostName'], { encoding: 'utf8' }).trim()}.local`.toLowerCase();
    } catch {
      // Fall back to the host name below.
    }
  }
  const name = hostname().toLowerCase();
  return name.includes('.') ? name : `${name}.local`;
}

/** This computer's IPv4 addresses on the local network, in case the name does not resolve. */
function networkAddresses() {
  return Object.values(networkInterfaces()).flat()
    .filter(net => net && net.family === 'IPv4' && !net.internal)
    .map(net => net.address);
}

async function askLan(url) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log('Remote testing: also open KIP to your phone or tablet on this network, at');
    console.log(`  ${url}`);
    const answer = (await prompt.question('Open it to the network? [y/N]: ')).trim();
    return /^y(es)?$/i.test(answer);
  } finally {
    prompt.close();
  }
}

function byName(name) {
  const matches = loadServers().filter(server => server.name?.toLowerCase().includes(name.toLowerCase()));
  if (matches.length === 1) return normalizeServerUrl(matches[0].url);
  console.error(matches.length
    ? `[dev-server] "${name}" matches several servers: ${matches.map(server => server.name).join(', ')}`
    : `[dev-server] No saved server named "${name}". Give its URL instead.`);
  process.exit(1);
}

async function ask() {
  const servers = loadServers();
  const last = lastServerUrl();
  const lastIndex = servers.findIndex(server => normalizeServerUrl(server.url) === last);
  const defaultChoice = String((lastIndex >= 0 ? lastIndex : 0) + 1);
  const otherChoice = String(servers.length + 1);

  console.log('Signal K server for the dev server:');
  servers.forEach((server, index) => {
    const mark = index === lastIndex ? '   (last used)' : '';
    console.log(`  ${index + 1}) ${server.name.padEnd(20)} ${server.url}${mark}`);
  });
  console.log(`  ${otherChoice}) Another address…`);

  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    for (;;) {
      const answer = (await prompt.question(`Choice [${defaultChoice}]: `)).trim() || defaultChoice;
      const index = Number(answer) - 1;
      if (servers[index]) return { url: normalizeServerUrl(servers[index].url) };
      if (answer !== otherChoice && !isServerUrl(answer)) {
        console.log('Pick a number from the list.');
        continue;
      }
      const address = answer === otherChoice ? (await prompt.question('Server URL (http:// or https://): ')).trim() : answer;
      if (!isServerUrl(address)) {
        console.log('Not an http:// or https:// URL.');
        continue;
      }
      const name = (await prompt.question('Name to save it under (optional): ')).trim();
      return { url: normalizeServerUrl(address), name };
    }
  } finally {
    prompt.close();
  }
}

async function chooseServer() {
  if (choice) return { url: isServerUrl(choice) ? normalizeServerUrl(choice) : byName(choice) };
  if (process.stdin.isTTY) return ask();
  return { url: lastServerUrl() ?? DEFAULT_SERVER_URL };
}

const server = await chooseServer();
rememberServer(server.url, server.name);
console.log(`[dev-server] Signal K requests go to ${server.url}`);

// Remote testing: listen on every network interface, and accept this computer's network name.
const name = networkName();
const port = ngArgs.find(arg => arg.startsWith('--port='))?.split('=')[1] ?? '4200';
const lan = lanFlag || (process.stdin.isTTY && await askLan(`http://${name}:${port}/@mxtommy/kip/`));
if (lan) {
  ngArgs.push('--host=0.0.0.0', `--allowed-hosts=${name}`);
  console.log(`[dev-server] Remote testing: open http://${name}:${port}/@mxtommy/kip/`);
  const addresses = networkAddresses();
  if (addresses.length) console.log(`[dev-server] If the name does not work: ${addresses.map(address => `http://${address}:${port}/@mxtommy/kip/`).join(' or ')}`);
  console.log('[dev-server] Security: anyone on this network can open this dev server, and through it the Signal K server. Use it only on a network you trust.');
}

const ng = join(root, 'node_modules', '@angular', 'cli', 'bin', 'ng.js');
const child = spawn(process.execPath, [ng, 'serve', '--configuration=dev', '--serve-path=/@mxtommy/kip/', ...ngArgs], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, [SERVER_ENV]: server.url }
});
// Stopping this script stops the dev server with it.
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code, signal) => process.exit(signal ? 1 : code ?? 0));
