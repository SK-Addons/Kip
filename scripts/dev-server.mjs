// `npm run dev`: asks which Signal K server to use, then starts the Angular dev server with a proxy to it.
// The browser loads KIP and talks to Signal K at the same address, as when the server serves KIP,
// so the session cookie and sign-in work in development too.
//
//   npm run dev                          menu (Enter = last server used)
//   npm run dev -- demo                  a saved server, by part of its name
//   npm run dev -- http://boat.local:3000
//   npm run dev -- --host=0.0.0.0        other options go to `ng serve`
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import {
  DEFAULT_SERVER_URL, SERVER_ENV, isServerUrl, lastServerUrl, loadServers, normalizeServerUrl, rememberServer
} from './dev-servers.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const choiceIndex = args.findIndex(arg => !arg.startsWith('-'));
const choice = choiceIndex >= 0 ? args[choiceIndex] : undefined;
const ngArgs = args.filter((_, index) => index !== choiceIndex);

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

const ng = join(root, 'node_modules', '@angular', 'cli', 'bin', 'ng.js');
const child = spawn(process.execPath, [ng, 'serve', '--configuration=dev', '--serve-path=/@mxtommy/kip/', ...ngArgs], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, [SERVER_ENV]: server.url }
});
// Stopping this script stops the dev server with it.
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code, signal) => process.exit(signal ? 1 : code ?? 0));
