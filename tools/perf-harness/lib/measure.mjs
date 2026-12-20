/*
 * One measured repetition of one scenario against one served build. Shared by
 * run.mjs (one build) and compare.mjs (two builds, interleaved) so both measure
 * exactly the same way.
 *
 * Timeline of a repetition:
 *   1. fresh browser context (empty cache and storage) → cold load of the
 *      dashboard, or, for a scenario with primeLoads, that many loads first and
 *      a reload measured with the caches filled; the probe records the load
 *      milestones;
 *   2. data streaming starts, warm-up;
 *   3. GC, start counters → measured window (the scenario's action or a wait)
 *      → stop counters, GC again.
 * CPU comes from the page's CDP Performance metrics and from the renderer
 * process CPU time; memory from the probe's heap samples, the heap and DOM
 * counts after GC, and the renderer's resident memory sampled once a second.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { localStorageBundle, CURRENT_CONFIG_VERSION } from './kip-config.mjs';
import { startTrace, stopTrace, startCpuProfile, stopCpuProfile } from './trace.mjs';

const run = promisify(execFile);

/**
 * Find the app config version a build expects, from the sources next to its public/ folder.
 * @param {string} publicDir the built app folder (a worktree's or the repo's public/)
 * @returns {Promise<number|null>} null when the sources are not there
 */
export async function detectConfigVersion(publicDir) {
  try {
    const src = await readFile(join(publicDir, '..', 'src', 'default-config', 'config.blank.const.ts'), 'utf8');
    const m = src.match(/"?configVersion"?\s*:\s*(\d+)/);
    return m ? Number(m[1]) : null;
  } catch {
    return null;
  }
}

/** Resolve the config version: explicit value, else detected from the sources, else the current one. */
export async function resolveConfigVersion(publicDir, explicit) {
  if (explicit) return Number(explicit);
  const detected = await detectConfigVersion(publicDir);
  if (detected) return detected;
  console.warn(`[config] no sources next to ${publicDir}; assuming configVersion ${CURRENT_CONFIG_VERSION}`);
  return CURRENT_CONFIG_VERSION;
}

function countWidgets(dashboards) {
  return dashboards[0]?.configuration?.length ?? 0;
}

const metricMap = (res) => Object.fromEntries(res.metrics.map((m) => [m.name, m.value]));

async function rendererProcesses(browserCdp) {
  if (!browserCdp) return null;
  try {
    const { processInfo } = await browserCdp.send('SystemInfo.getProcessInfo');
    return processInfo;
  } catch {
    return null;
  }
}

/** CPU seconds spent by processes of `type` between two SystemInfo snapshots (processes in both only). */
function cpuDelta(before, after, type) {
  if (!before || !after) return null;
  const prev = new Map(before.filter((p) => p.type.toLowerCase() === type).map((p) => [p.id, p.cpuTime]));
  let total = 0, matched = false;
  for (const p of after) {
    if (p.type.toLowerCase() !== type || !prev.has(p.id)) continue;
    total += p.cpuTime - prev.get(p.id);
    matched = true;
  }
  return matched ? total : null;
}

/** Resident memory (KB) of the largest of the given renderer pids, or null when ps cannot read them. */
async function rssKB(pids) {
  if (!pids.length) return null;
  try {
    const { stdout } = await run('ps', ['-o', 'rss=', '-p', pids.join(',')]);
    // The page's renderer is the largest: Chromium also keeps spare and blank-page renderers.
    const largest = Math.max(0, ...stdout.split('\n').map((l) => Number(l.trim())).filter((n) => n > 0));
    return largest || null;
  } catch {
    return null;
  }
}

/**
 * Sample the renderer's resident memory over the measured window: once at the start, every
 * `intervalMs`, and once at the end. `reader` returns KB for pids (local `ps`, or the remote
 * machine's reader for a browser there).
 */
function startRssSampler(pids, reader = rssKB, intervalMs = 1000) {
  const samples = [];
  const pending = new Set();
  const sample = () => {
    const p = reader(pids).then((kb) => { if (kb != null) samples.push(kb); }).finally(() => pending.delete(p));
    pending.add(p);
  };
  sample();
  const timer = setInterval(sample, intervalMs);
  return {
    /** Stops sampling without a result (a failed repetition), so the timer does not keep the process alive. */
    cancel() { clearInterval(timer); },
    async stop() {
      clearInterval(timer);
      sample();
      await Promise.all([...pending]);
      if (!samples.length) return { rssMeanMB: null, rssPeakMB: null };
      const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
      return { rssMeanMB: Math.round(mean / 102.4) / 10, rssPeakMB: Math.round(Math.max(...samples) / 102.4) / 10 };
    },
  };
}

async function heapAfterGc(cdp) {
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  const counters = metricMap(await cdp.send('Performance.getMetrics'));
  return { usedSize, nodes: counters.Nodes, listeners: counters.JSEventListeners };
}

async function waitForAppReady(page, expectedWidgets) {
  await page.waitForFunction(() => window.__perf?.load().appPaintedMs != null, null, { timeout: 60000, polling: 100 })
    .catch(() => page.waitForSelector('widget-host2', { timeout: 5000 }).catch(() => {}));
  await page.waitForTimeout(800); // settle a couple of frames
  const count = await page.$$eval('widget-host2', (els) => els.length).catch(() => 0);
  if (count < expectedWidgets) console.warn(`  [warn] ${count}/${expectedWidgets} widgets rendered`);
  return count;
}

/**
 * Run one repetition of `scenario` against the build behind `server`.
 * @param {object} o
 * @param {import('playwright-core').Browser} o.browser
 * @param {object} o.server value returned by startServer()
 * @param {object} o.scenario entry of scenarios.mjs
 * @param {string} o.probeJs source of probe.js
 * @param {number} o.throttle CPU throttling rate
 * @param {number} o.configVersion app config version of the build under test
 * @param {boolean} [o.trace] record a Chrome trace of the measured window into `snap.trace`
 *   (tracing slows the page: use it for profiling, not for the measured numbers)
 * @param {boolean} [o.cpuProfile] record a V8 CPU profile of the measured window into `snap.cpuProfile`
 * @param {'run'|'load'} [o.profileWindow='run'] what trace and cpuProfile cover: the measured
 *   window, or the cold load (navigation to dashboard painted; adds `snap.resources`)
 * @param {object|null} [o.remote] the remote browser (lib/remote.mjs) when the browser runs on another
 *   machine: its renderer memory is read there, every 10 s
 * @returns {Promise<object>} the probe snapshot plus load, cpu, memory and context fields
 */
export async function measureRep({ browser, server, scenario: s, probeJs, throttle, configVersion, trace = false, cpuProfile = false, profileWindow = 'run', remote = null }) {
  const ctx = await browser.newContext();
  let rss = null;
  try {
    const dashboards = s.dashboards();
    const expectedWidgets = countWidgets(dashboards);
    await ctx.addInitScript({ content: probeJs });
    const dataSets = s.dataSets ? s.dataSets(dashboards) : [];
    const bundle = localStorageBundle({ origin: server.origin, subscribeAll: s.subscribeAll, dashboards, configVersion, dataSets });
    const injector = `window.__KIP_TEST__ = true; window.__KIP_EXPECTED_WIDGETS = ${expectedWidgets};` +
      Object.entries(bundle).map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('');
    await ctx.addInitScript({ content: injector });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    await cdp.send('Performance.enable');
    const browserCdp = await browser.newBrowserCDPSession().catch(() => null);

    // The mock stream's rate is fixed when the app's WebSocket connects: set the
    // scenario's profile now, with streaming off until the dashboard is up.
    server.setControl({ ...s.control, streaming: false });
    // primeLoads: loads before the measured one, in the same context, so the measured load
    // finds the HTTP cache and V8's code cache filled, as when a crew member reloads KIP.
    const onLoad = profileWindow === 'load';
    const loads = 1 + (s.primeLoads ?? 0);
    let widgetCount = 0;
    for (let i = 0; i < loads; i++) {
      const measured = i === loads - 1;
      if (measured && onLoad && trace) await startTrace(cdp);
      if (measured && onLoad && cpuProfile) await startCpuProfile(cdp);
      if (i === 0) await page.goto(server.appUrl + '#/dashboard/0', { waitUntil: 'load', timeout: 60000 });
      else await page.reload({ waitUntil: 'load', timeout: 60000 });
      widgetCount = await waitForAppReady(page, expectedWidgets);
    }
    const load = await page.evaluate(() => window.__perf.load());
    const loadProfile = onLoad && cpuProfile ? await stopCpuProfile(cdp) : null;
    const loadTrace = onLoad && trace ? await stopTrace(cdp) : null;
    const resources = onLoad ? await page.evaluate(() => performance.getEntriesByType('resource').map((e) => ({
      name: e.name.split('/').pop(), type: e.initiatorType, kb: Math.round((e.encodedBodySize || e.transferSize || 0) / 102.4) / 10,
      startMs: Math.round(e.startTime), endMs: Math.round(e.responseEnd),
    }))) : null;

    server.setControl({ ...s.control, streaming: true });
    const c0 = server.streamCount();
    await page.waitForTimeout(s.warmupMs ?? 1500);

    const gcStart = await heapAfterGc(cdp);
    const procStart = await rendererProcesses(browserCdp);
    const rendererPids = (procStart ?? []).filter((p) => p.type.toLowerCase() === 'renderer').map((p) => p.id);
    rss = remote ? startRssSampler(rendererPids, remote.rssKB, 10000) : startRssSampler(rendererPids);
    if (!onLoad && trace) await startTrace(cdp);
    if (!onLoad && cpuProfile) await startCpuProfile(cdp);
    await page.evaluate(() => window.__perf.reset());
    const m0 = metricMap(await cdp.send('Performance.getMetrics'));
    const t0 = Date.now();
    const sentAtReset = server.streamCount();

    if (s.action) await s.action(page, server, s.durationMs);
    else await page.waitForTimeout(s.durationMs);

    const snap = await page.evaluate(() => window.__perf.snapshot());
    const m1 = metricMap(await cdp.send('Performance.getMetrics'));
    const wallSec = (Date.now() - t0) / 1000;
    const profile = onLoad ? loadProfile : cpuProfile ? await stopCpuProfile(cdp) : null;
    const traceEvents = onLoad ? loadTrace : trace ? await stopTrace(cdp) : null;
    const procEnd = await rendererProcesses(browserCdp);
    const memory = await rss.stop();
    const gcEnd = await heapAfterGc(cdp);

    const perSec = (k) => (m1[k] != null && m0[k] != null ? ((m1[k] - m0[k]) * 1000) / wallSec : null);
    const procPct = (type) => { const d = cpuDelta(procStart, procEnd, type); return d == null ? null : (d / wallSec) * 100; };
    snap.load = load;
    snap.cpu = {
      busyPct: perSec('TaskDuration') != null ? perSec('TaskDuration') / 10 : null,
      scriptMsPerSec: perSec('ScriptDuration'),
      layoutMsPerSec: perSec('LayoutDuration'),
      styleMsPerSec: perSec('RecalcStyleDuration'),
      rendererCpuPct: procPct('renderer'),
      gpuCpuPct: procPct('gpu'),
    };
    snap.memory = {
      ...memory,
      retainedStartMB: Math.round(gcStart.usedSize / 104857.6) / 10,
      retainedEndMB: Math.round(gcEnd.usedSize / 104857.6) / 10,
      retainedDeltaMB: Math.round((gcEnd.usedSize - gcStart.usedSize) / 104857.6) / 10,
      domNodesStart: gcStart.nodes, domNodesEnd: gcEnd.nodes, domNodesDelta: gcEnd.nodes - gcStart.nodes,
      listenersDelta: gcEnd.listeners - gcStart.listeners,
    };
    snap.deltasSent = server.streamCount() - sentAtReset;
    snap.widgetCount = widgetCount;
    snap.streamedDuringWarmup = sentAtReset - c0;
    if (traceEvents) snap.trace = traceEvents;
    if (profile) snap.cpuProfile = profile;
    if (resources) snap.resources = resources;
    await browserCdp?.detach().catch(() => {});
    return snap;
  } finally {
    rss?.cancel();
    server.setControl({ streaming: false });
    await ctx.close().catch(() => {});
  }
}

/** One console line summarising a repetition. */
export function formatRep(label, snap) {
  const l = snap.load ?? {};
  const c = snap.cpu ?? {};
  const m = snap.memory ?? {};
  const f = (v, d = 0) => (v == null ? '?' : Number(v).toFixed(d));
  return `${label}: widgets=${snap.widgetCount} painted=${f(l.appPaintedMs)}ms fcp=${f(l.fcpMs)}ms ` +
    `busy=${f(c.busyPct, 1)}% longTaskMax=${snap.longTasks.maxMs}ms block=${snap.longTasks.blockingTimeMs}ms ` +
    `taskLatMax=${snap.taskLatencyMs.maxMs}ms heapMean=${f((snap.heap.window?.meanBytes ?? 0) / 1048576, 1)}MB ` +
    `kept=${f(m.retainedDeltaMB, 1)}MB rss=${f(m.rssMeanMB)}MB deltas=${snap.deltasSent}`;
}
