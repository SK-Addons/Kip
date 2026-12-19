/*
 * Profile one scenario on one build: record a Chrome trace and a CPU profile
 * of the measured window (two repetitions) and say where the main-thread time
 * goes, what makes the page lay out and recalculate style again, and which
 * code the script time is spent in.
 *
 *   node profile.mjs --branch modern-ui --label modern-ui --scenario idle-numeric-24
 *                    [--public <dir>] [--config-version 13] [--throttle 10]
 *                    [--duration <ms>] [--load] [--port 4399] [--no-rebuild] [--headed]
 *
 * --load profiles the cold load (navigation to dashboard painted) instead of
 * the measured window, and lists the downloaded resources.
 *
 * Writes to results/traces/: <label>-<scenario>.json (the trace) and .cpuprofile
 * (the CPU profile), both open in Chrome DevTools (Performance panel → Load
 * profile), and <label>-<scenario>.md, the summary.
 * Builds made by the harness carry source maps, so the summary names source
 * files and lines instead of minified bundle positions.
 */
import { readFile, writeFile, mkdir, access, stat } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBranch, WORKTREES } from './lib/build-serve.mjs';
import { startServer } from './lib/server.mjs';
import { launchBrowser } from './lib/browser.mjs';
import { measureRep, formatRep, resolveConfigVersion } from './lib/measure.mjs';
import { summarizeTrace } from './lib/trace-summary.mjs';
import { selectScenarios } from './scenarios.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = '/@mxtommy/kip/';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const flag = (n) => process.argv.includes(`--${n}`);
const exists = async (p) => { try { await access(p); return true; } catch { return false; } };

const BRANCH = arg('branch', 'master');
const LABEL = arg('label', BRANCH.replace(/[^\w.-]/g, '_'));
const THROTTLE = Number(arg('throttle', '10'));
if (!Number.isFinite(THROTTLE) || THROTTLE < 1) {
  console.error(`--throttle must be a number >= 1 (got "${arg('throttle')}")`);
  process.exit(2);
}
const PORT = Number(arg('port', '4399'));
const [SCENARIO] = selectScenarios({ labels: [arg('scenario', 'idle-numeric-24')] });

async function prepareBuild() {
  const forced = arg('public', '');
  if (forced) {
    const dir = resolve(process.cwd(), forced);
    if (!(await stat(dir).catch(() => null))?.isDirectory() || !(await exists(join(dir, 'index.html')))) {
      throw new Error(`--public ${forced} is not a built app folder`);
    }
    return dir;
  }
  const wtPublic = join(WORKTREES, LABEL, 'public');
  if (flag('no-rebuild') && await exists(join(wtPublic, 'index.html'))) {
    console.log(`[build] reusing existing build for ${LABEL}`);
    return wtPublic;
  }
  return buildBranch(BRANCH, LABEL, { rebuild: !flag('no-rebuild') });
}

async function main() {
  const probeJs = await readFile(join(HERE, 'probe.js'), 'utf8');
  const publicDir = await prepareBuild();
  const configVersion = await resolveConfigVersion(publicDir, arg('config-version', ''));
  const server = await startServer({ publicDir, base: BASE, port: PORT });
  const browser = await launchBrowser({ headed: flag('headed') });
  const scenario = arg('duration', '') ? { ...SCENARIO, durationMs: Number(arg('duration')) } : SCENARIO;

  console.log(`[profile] ${LABEL} / ${scenario.label}, ${scenario.durationMs} ms, throttle ${THROTTLE}×`);
  // Two repetitions: the trace says what invalidates layout and style; the CPU
  // profile, recorded without tracing (which inflates DOM calls), says where script time goes.
  const profileWindow = flag('load') ? 'load' : 'run';
  const traced = await measureRep({ browser, server, scenario, probeJs, throttle: THROTTLE, configVersion, trace: true, profileWindow });
  console.log(`  ${formatRep(`${LABEL} traced`, traced)}`);
  const profiled = await measureRep({ browser, server, scenario, probeJs, throttle: THROTTLE, configVersion, cpuProfile: true, profileWindow });
  console.log(`  ${formatRep(`${LABEL} profiled`, profiled)}`);
  const snap = { trace: traced.trace, cpuProfile: profiled.cpuProfile, resources: profiled.resources, load: profiled.load };
  await browser.close();
  await server.stop();

  const outDir = join(HERE, 'results', 'traces');
  await mkdir(outDir, { recursive: true });
  const base = join(outDir, `${LABEL}-${scenario.label}${profileWindow === 'load' ? '-load' : ''}`);
  await writeFile(`${base}.json`, JSON.stringify({ traceEvents: snap.trace }));
  await writeFile(`${base}.cpuprofile`, JSON.stringify(snap.cpuProfile));
  const md = await summarizeTrace(snap.trace, snap.cpuProfile, {
    title: `${LABEL}: ${scenario.label}${profileWindow === 'load' ? ', cold load' : ''}`,
    load: snap.load,
    resources: snap.resources,
    note: scenario.note,
    publicDir,
    throttle: THROTTLE,
  });
  await writeFile(`${base}.md`, md);
  console.log(md);
  console.log(`\n[profile] wrote ${base}.md, .json and .cpuprofile (Chrome DevTools → Performance → Load profile)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
