/*
 * Compare two builds, repetitions interleaved.
 *
 *   node compare.mjs --a master --b modern-ui [--category load,usage,stress] [--scenarios a,b] [--repeats 8]
 *                    [--throttle 10] [--port 4399] [--no-rebuild] [--headed]
 *                    [--a-public <dir>] [--b-public <dir>]
 *                    [--a-label <name>] [--b-label <name>]
 *                    [--a-config-version 12] [--b-config-version 13]
 *                    [--remote <docker context> [--app-host <ip>] [--remote-cleanup]]
 *
 * Builds both refs (or takes already built public/ folders), serves each with
 * its own mock Signal K server (ports P and P+1), then runs every repetition of
 * a scenario on both builds in alternating order (A B, B A, A B…). Drift of the
 * machine over the run (heat, background work) then weighs on both sides
 * alike. Writes results/<a-label>.json, results/<b-label>.json and the report
 * results/report-<a-label>-vs-<b-label>.md.
 */
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBranch, WORKTREES } from './lib/build-serve.mjs';
import { startServer } from './lib/server.mjs';
import { closeBrowser, launchBrowser } from './lib/browser.mjs';
import { startRemoteChromium, removeRemoteImage } from './lib/remote.mjs';
import { measureRep, formatRep, resolveConfigVersion } from './lib/measure.mjs';
import { aggregate } from './lib/metrics.mjs';
import { renderReport } from './lib/report-md.mjs';
import { selectScenarios } from './scenarios.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = '/@mxtommy/kip/';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const flag = (n) => process.argv.includes(`--${n}`);
const exists = async (p) => { try { await access(p); return true; } catch { return false; } };
const safeLabel = (v) => v.replace(/[^\w.-]/g, '_');

const REPEATS = arg('repeats', '') ? Number(arg('repeats')) : null;
const REMOTE = arg('remote', '');
// On a remote machine the hardware is the point: no throttling unless asked.
const THROTTLE = Number(arg('throttle', REMOTE ? '1' : '10'));
if (!Number.isFinite(THROTTLE) || THROTTLE < 1) {
  console.error(`--throttle must be a number >= 1 (got "${arg('throttle')}")`);
  process.exit(2);
}
const PORT = Number(arg('port', '4399'));
const list = (name) => (arg(name, '') || '').split(',').filter(Boolean);
const scenarios = selectScenarios({ labels: list('scenarios'), categories: list('category') });

function targetSpec(side) {
  const ref = arg(side, '');
  const publicDir = arg(`${side}-public`, '');
  if (!ref && !publicDir) throw new Error(`--${side} <git ref> or --${side}-public <dir> is required`);
  const label = arg(`${side}-label`, safeLabel(ref || publicDir));
  return { side, ref, publicDir: publicDir ? resolve(process.cwd(), publicDir) : '', label, configVersion: arg(`${side}-config-version`, '') };
}

async function prepare(target) {
  if (target.publicDir) {
    if (!(await exists(join(target.publicDir, 'index.html')))) throw new Error(`${target.publicDir} has no index.html`);
    return target.publicDir;
  }
  const wtPublic = join(WORKTREES, target.label, 'public');
  if (flag('no-rebuild') && await exists(join(wtPublic, 'index.html'))) {
    console.log(`[build] reusing existing build for ${target.label}`);
    return wtPublic;
  }
  return buildBranch(target.ref, target.label, { rebuild: !flag('no-rebuild') });
}

async function main() {
  const probeJs = await readFile(join(HERE, 'probe.js'), 'utf8');
  const targets = [targetSpec('a'), targetSpec('b')];
  if (targets[0].label === targets[1].label) throw new Error('both sides have the same label; set --a-label / --b-label');

  if (REMOTE) remote = await startRemoteChromium({ context: REMOTE, appHost: arg('app-host', '') });
  servers = targets;
  for (const [i, t] of targets.entries()) {
    t.publicDir = await prepare(t);
    t.configVersion = await resolveConfigVersion(t.publicDir, t.configVersion);
    t.server = await startServer({ publicDir: t.publicDir, base: BASE, port: PORT + i, host: remote?.appHost });
    console.log(`[serve] ${t.label}: ${t.server.appUrl} (configVersion ${t.configVersion})`);
  }

  browser = await launchBrowser({ headed: flag('headed'), remote });
  const chrome = await browser.version();
  const results = targets.map((t) => ({
    label: t.label, branch: t.ref || null, publicDir: t.publicDir, throttle: THROTTLE,
    configVersion: t.configVersion, interleaved: true, chrome, device: remote?.label ?? 'local', startedAt: new Date().toISOString(), scenarios: {},
  }));

  for (const s of scenarios) {
    const repeats = REPEATS ?? s.repeats ?? 4;
    console.log(`\n=== scenario: ${s.label} (${repeats}× each, interleaved) — ${s.note} ===`);
    const reps = [[], []];
    for (let r = 0; r < repeats; r++) {
      const order = r % 2 === 0 ? [0, 1] : [1, 0];
      for (const i of order) {
        const t = targets[i];
        const snap = await measureRep({ browser, server: t.server, scenario: s, probeJs, throttle: THROTTLE, configVersion: t.configVersion, remote });
        reps[i].push(snap);
        console.log(`  ${formatRep(`${t.label} ${r + 1}/${repeats}`, snap)}`);
      }
    }
    for (const i of [0, 1]) {
      results[i].scenarios[s.label] = { note: s.note, category: s.category, repeats, agg: aggregate(reps[i]), raw: reps[i] };
    }
    await save(results); // after each scenario, so a stopped run keeps what it measured
  }

  const reportPath = await save(results);
  console.log(`\n[done] wrote results/${results[0].label}.json, results/${results[1].label}.json`);
  console.log(`[report] wrote ${reportPath}`);
}

/** Write both results files and the report; returns the report path. */
async function save(results) {
  const outDir = join(HERE, 'results');
  await mkdir(outDir, { recursive: true });
  for (const r of results) await writeFile(join(outDir, `${r.label}.json`), JSON.stringify(r, null, 2));
  const reportPath = join(outDir, `report-${results[0].label}-vs-${results[1].label}.md`);
  await writeFile(reportPath, renderReport(results[0], results[1]));
  return reportPath;
}

let remote = null;
let browser = null;
let servers = [];
const cleanupOnly = flag('remote-cleanup') && !arg('a', '') && !arg('a-public', '') && !arg('branch', '') && !arg('public', '');
(cleanupOnly ? removeRemoteImage(REMOTE || 'pi') : main())
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(async () => {
    // Also after a failed measurement: an open browser or server would keep the process alive.
    await closeBrowser(browser);
    for (const t of servers) await t.server?.stop().catch(() => {});
    await remote?.stop();
    if (!cleanupOnly && REMOTE && flag('remote-cleanup')) await removeRemoteImage(REMOTE);
  });
