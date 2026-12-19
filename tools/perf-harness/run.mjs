/*
 * Measurement runner for one build.
 *
 *   node run.mjs --branch <ref> --label <name> [--category load,usage,stress] [--scenarios a,b] [--repeats 5]
 *                [--throttle 4] [--port 4399] [--config-version 12] [--no-rebuild] [--headed] [--shots]
 *                [--remote <docker context> [--app-host <ip>] [--remote-cleanup]]
 *
 * Builds the branch's production bundle in an isolated worktree, serves it +
 * a mock Signal K server on one origin, injects the identical probe + a
 * localStorage config into a throttled Chromium, runs each scenario K times,
 * and writes results/<label>.json (raw + aggregates). To compare two builds,
 * prefer compare.mjs: it interleaves their repetitions.
 */
import { readFile, writeFile, mkdir, access, stat } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBranch, WORKTREES } from './lib/build-serve.mjs';
import { startServer } from './lib/server.mjs';
import { captureRadarScreenshot } from './lib/radar-shot.mjs';
import { closeBrowser, launchBrowser } from './lib/browser.mjs';
import { startRemoteChromium, removeRemoteImage } from './lib/remote.mjs';
import { measureRep, formatRep, resolveConfigVersion } from './lib/measure.mjs';
import { aggregate } from './lib/metrics.mjs';
import { selectScenarios } from './scenarios.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = '/@mxtommy/kip/';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const flag = (n) => process.argv.includes(`--${n}`);

function safeLabelPart(value) {
  return value.replace(/[^\w.-]/g, '_');
}

function defaultLabelFor(branch) {
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  return `${safeLabelPart(branch)}-${stamp}`;
}

const BRANCH = arg('branch', 'master');
const LABEL = arg('label', defaultLabelFor(BRANCH));
const REPEATS = arg('repeats', '') ? Number(arg('repeats')) : null;
const REMOTE = arg('remote', '');
// On a remote machine the hardware is the point: no throttling unless asked.
const THROTTLE = Number(arg('throttle', REMOTE ? '1' : '10'));
if (!Number.isFinite(THROTTLE) || THROTTLE < 1) {
  console.error(`--throttle must be a number >= 1 (got "${arg('throttle')}")`);
  process.exit(2);
}
const PORT = Number(arg('port', '4399'));
const SHOTS = flag('shots');
const list = (name) => (arg(name, '') || '').split(',').filter(Boolean);
const scenarios = selectScenarios({ labels: list('scenarios'), categories: list('category') });

const exists = async (p) => { try { await access(p); return true; } catch { return false; } };

async function prepareBuild() {
  const forced = arg('public', '');
  if (forced) {
    const resolvedPublic = resolve(process.cwd(), forced);
    let info;
    try {
      info = await stat(resolvedPublic);
    } catch {
      throw new Error(
        `[build] --public path not found: ${forced} (resolved: ${resolvedPublic}). ` +
        'From tools/perf-harness use ../../public, or from repo root use ./public.'
      );
    }
    if (!info.isDirectory()) {
      throw new Error(`[build] --public must be a directory: ${forced} (resolved: ${resolvedPublic})`);
    }
    if (!await exists(join(resolvedPublic, 'index.html'))) {
      throw new Error(
        `[build] --public directory is missing index.html: ${forced} (resolved: ${resolvedPublic}). ` +
        'Point --public at a built app output directory.'
      );
    }
    console.log(`[build] using provided public dir: ${forced} (resolved: ${resolvedPublic})`);
    return resolvedPublic;
  }
  const wtPublic = join(WORKTREES, LABEL, 'public');
  if (flag('no-rebuild') && await exists(join(wtPublic, 'index.html'))) {
    console.log(`[build] reusing existing build for ${LABEL}`);
    return wtPublic;
  }
  return buildBranch(BRANCH, LABEL, { rebuild: !flag('no-rebuild') });
}

async function maybeCaptureScreenshot({ browser, server, scenario, configVersion }) {
  if (!SHOTS || !scenario.generateScreenshot) return null;
  const outDir = join(HERE, 'results', 'shots');
  const fileName = `${LABEL}-${scenario.label}.png`;
  const out = await captureRadarScreenshot({
    browser,
    server,
    outDir,
    fileName,
    dashboards: scenario.dashboards(),
    subscribeAll: scenario.subscribeAll,
    control: scenario.control,
    configVersion,
  });
  console.log(`  [shot] ${out}`);
  return out;
}

async function main() {
  const probeJs = await readFile(join(HERE, 'probe.js'), 'utf8');
  const publicDir = await prepareBuild();
  if (REMOTE) remote = await startRemoteChromium({ context: REMOTE, appHost: arg('app-host', '') });
  server = await startServer({ publicDir, base: BASE, port: PORT, host: remote?.appHost });
  console.log(`[serve] ${server.appUrl}  (SignalK mock @ ${server.origin})`);

  const configVersion = await resolveConfigVersion(publicDir, arg('config-version', ''));
  browser = await launchBrowser({ headed: flag('headed'), remote });

  const results = { label: LABEL, branch: BRANCH, throttle: THROTTLE, configVersion, interleaved: false, chrome: await browser.version(), device: remote?.label ?? 'local', scenarios: {} };

  for (const s of scenarios) {
    const repeats = REPEATS ?? s.repeats ?? 4;
    console.log(`\n=== scenario: ${s.label} (${repeats}×) — ${s.note} ===`);
    const reps = [];
    for (let r = 0; r < repeats; r++) {
      const snap = await measureRep({ browser, server, scenario: s, probeJs, throttle: THROTTLE, configVersion, remote });
      reps.push(snap);
      console.log(`  ${formatRep(`rep ${r + 1}/${repeats}`, snap)}`);
    }
    results.scenarios[s.label] = { note: s.note, category: s.category, repeats, agg: aggregate(reps), raw: reps };
    await maybeCaptureScreenshot({ browser, server, scenario: s, configVersion });
  }


  await mkdir(join(HERE, 'results'), { recursive: true });
  const outPath = join(HERE, 'results', `${LABEL}.json`);
  await writeFile(outPath, JSON.stringify(results, null, 2));
  console.log(`\n[done] wrote ${outPath}`);
}

let remote = null;
let browser = null;
let server = null;
const cleanupOnly = flag('remote-cleanup') && !arg('a', '') && !arg('a-public', '') && !arg('branch', '') && !arg('public', '');
(cleanupOnly ? removeRemoteImage(REMOTE || 'pi') : main())
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(async () => {
    // Also after a failed measurement: an open browser or server would keep the process alive.
    await closeBrowser(browser);
    await server?.stop().catch(() => {});
    await remote?.stop();
    if (!cleanupOnly && REMOTE && flag('remote-cleanup')) await removeRemoteImage(REMOTE);
  });
