/*
 * Markdown summary of a Chrome trace and CPU profile recorded by profile.mjs:
 * where the page's main-thread time goes, how often it lays out and
 * recalculates style, what makes it do so (the DOM nodes, the reasons Chrome
 * gives and the source lines behind each invalidation, through the build's
 * source maps), and which code the script time is spent in.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SourceMapConsumer } from 'source-map-js';

const RENDERING = ['Layout', 'UpdateLayoutTree', 'PrePaint', 'Paint', 'Layerize', 'Commit'];
const SCRIPT = ['FunctionCall', 'TimerFire', 'FireAnimationFrame', 'EventDispatch', 'RunMicrotasks', 'EvaluateScript', 'v8.compile', 'ParseHTML'];
const GC = ['MinorGC', 'MajorGC', 'V8.GC_MARK_COMPACTOR', 'BlinkGC.AtomicPhase'];
const TOP = 15;

/** Resolves bundle positions to source positions with the build's source maps. */
class SourceResolver {
  constructor(publicDir) {
    this.publicDir = publicDir;
    this.maps = new Map();
  }

  async consumer(url) {
    const file = url?.split('/').pop()?.split('?')[0];
    if (!file || !this.publicDir) return null;
    if (!this.maps.has(file)) {
      const map = await readFile(join(this.publicDir, `${file}.map`), 'utf8')
        .then((text) => new SourceMapConsumer(JSON.parse(text)))
        .catch(() => null);
      this.maps.set(file, map);
    }
    return this.maps.get(file);
  }

  /** Trace frames carry 1-based lines and 0-based columns, as source maps expect. */
  async resolve(frame) {
    const consumer = await this.consumer(frame.url);
    const pos = frame.lineNumber >= 1 ? consumer?.originalPositionFor({ line: frame.lineNumber, column: Math.max(0, frame.columnNumber ?? 0) }) : null;
    if (!pos?.source) return { source: frame.url?.split('/').pop() ?? '?', line: frame.lineNumber, name: frame.functionName, mapped: false };
    return { source: pos.source.replace(/^(\.\.\/)+/, ''), line: pos.line, name: pos.name ?? frame.functionName, mapped: true };
  }

  /** The first frame in KIP's own code, or the top frame. */
  async appFrame(stack) {
    if (!stack?.length) return null;
    for (const frame of stack.slice(0, 25)) {
      const r = await this.resolve(frame);
      if (isKipSource(r)) return r;
    }
    return this.resolve(stack[0]);
  }
}

/** KIP's own code: sources under src/ (Angular's and RxJS's map elsewhere). */
const isKipSource = (r) => Boolean(r?.mapped && r.source.startsWith('src/'));
const where = (r) => (r ? `${r.source}:${r.line}${r.name ? ` (${r.name})` : ''}` : '—');
const ms = (us) => Math.round(us / 100) / 10;

function mainThread(events) {
  const names = new Map(events.filter((e) => e.ph === 'M' && e.name === 'thread_name').map((e) => [`${e.pid}:${e.tid}`, e.args.name]));
  const layoutCounts = new Map();
  for (const e of events) {
    if (e.name !== 'Layout' && e.name !== 'RunTask') continue;
    const key = `${e.pid}:${e.tid}`;
    if (names.get(key) === 'CrRendererMain') layoutCounts.set(key, (layoutCounts.get(key) ?? 0) + 1);
  }
  return [...layoutCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** Total duration of events named in `set`, not counting one nested inside another of the set. */
function outermostTotal(events, set) {
  const xs = events.filter((e) => e.ph === 'X' && set.includes(e.name)).sort((a, b) => a.ts - b.ts);
  let total = 0, end = -Infinity, count = 0;
  for (const e of xs) {
    if (e.ts >= end) { total += e.dur ?? 0; end = e.ts + (e.dur ?? 0); count++; }
  }
  return { total, count };
}

function table(header, rows) {
  if (!rows.length) return ['_None._', ''];
  return [`| ${header.join(' | ')} |`, `|${header.map((_, i) => (i === 0 ? '---' : '--:')).join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`), ''];
}

async function groupInvalidations(events, resolver, perSec) {
  const groups = new Map();
  for (const e of events) {
    const d = e.args?.data ?? {};
    const app = await resolver.appFrame(d.stackTrace);
    const key = `${d.reason}\u0000${d.nodeName ?? ''}\u0000${where(app)}`;
    const g = groups.get(key) ?? { reason: d.reason ?? '?', node: d.nodeName ?? '', at: where(app), count: 0 };
    g.count++;
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count).slice(0, TOP)
    .map((g) => [g.reason, `\`${g.node}\``, g.at, String(g.count), perSec(g.count)]);
}

/** Load milestones and the downloads, largest first. */
function loadSections(load, resources) {
  if (!load) return [];
  const milestones = [
    ['First contentful paint', load.fcpMs], ['DOMContentLoaded', load.domContentLoadedMs], ['Load event', load.loadEventMs],
    ['First widget in the DOM', load.firstWidgetMs], ['Dashboard painted', load.appPaintedMs],
  ].map(([k, v]) => [k, v == null ? '—' : String(v)]);
  const rows = [...(resources ?? [])].sort((a, b) => b.kb - a.kb).slice(0, TOP)
    .map((r) => [`\`${r.name}\``, r.type, String(r.kb), String(r.startMs), String(r.endMs)]);
  return [
    '## Load milestones (ms from navigation)', '', ...table(['Milestone', 'ms'], milestones),
    `## Downloads, largest first (${resources?.length ?? 0} requests, ${Math.round((resources ?? []).reduce((a, r) => a + r.kb, 0))} KB)`, '',
    ...table(['File', 'Type', 'KB', 'Start (ms)', 'End (ms)'], rows),
  ];
}

const SPECIAL = new Set(['(root)', '(program)', '(idle)', '(garbage collector)']);

/** Script time from the CPU profile: by function (self time) and by KIP source file. */
async function cpuSections(profile, resolver) {
  if (!profile?.nodes?.length) return [];
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const self = new Map();
  profile.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0)));

  // CPU profiles use 0-based lines.
  const resolved = new Map();
  const resolveNode = async (n) => {
    if (!resolved.has(n.id)) {
      const f = n.callFrame;
      resolved.set(n.id, f.url ? await resolver.resolve({ ...f, lineNumber: f.lineNumber + 1 }) : null);
    }
    return resolved.get(n.id);
  };
  const appOf = new Map();
  const appFrameOf = async (id) => {
    if (appOf.has(id)) return appOf.get(id);
    const n = byId.get(id);
    const r = await resolveNode(n);
    let app = null;
    if (isKipSource(r)) app = r;
    else if (parent.has(id)) app = await appFrameOf(parent.get(id));
    appOf.set(id, app);
    return app;
  };

  let busy = 0;
  const fns = new Map(), files = new Map();
  for (const [id, us] of self) {
    const n = byId.get(id);
    if (SPECIAL.has(n.callFrame.functionName) && n.callFrame.functionName !== '(garbage collector)') continue;
    busy += us;
    const leaf = SPECIAL.has(n.callFrame.functionName) ? n.callFrame.functionName : where(await resolveNode(n)) === '—' ? `${n.callFrame.functionName || '(anonymous)'} (browser or harness)` : where(await resolveNode(n));
    fns.set(leaf, (fns.get(leaf) ?? 0) + us);
    const app = await appFrameOf(id);
    const file = app ? app.source : '(no KIP frame: framework, browser or harness)';
    files.set(file, (files.get(file) ?? 0) + us);
  }
  const pct = (us) => (busy ? `${Math.round((us / busy) * 1000) / 10}%` : '—');
  const top = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([k, us]) => [k, String(ms(us)), pct(us)]);
  return [
    '## Script time by KIP source',
    '',
    `From a second, untraced repetition (tracing inflates DOM calls): ${ms(busy)} ms of sampled script and GC. Each sample counts for the nearest KIP source file up its call stack, so Angular and RxJS work lands on the component or service that started it.`,
    '',
    ...table(['KIP source', 'Time (ms)', 'Share'], top(files)),
    '## Script time by function (self time)',
    '',
    ...table(['Function', 'Self time (ms)', 'Share'], top(fns)),
  ];
}

/**
 * Summarise a trace and a CPU profile of the same window.
 * @param {object[]} events trace events (stopTrace() output)
 * @param {object|null} cpuProfile V8 CPU profile (stopCpuProfile() output)
 * @param {{ title: string, note?: string, publicDir?: string, throttle?: number, load?: object, resources?: object[] }} o
 *   `load` and `resources` (cold-load profiles) add the load milestones and the downloads
 * @returns {Promise<string>} markdown
 */
export async function summarizeTrace(events, cpuProfile, { title, note, publicDir, throttle, load, resources }) {
  const key = mainThread(events);
  const main = events.filter((e) => `${e.pid}:${e.tid}` === key);
  const tasks = main.filter((e) => e.name === 'RunTask' && e.ph === 'X');
  const t0 = Math.min(...tasks.map((e) => e.ts)), t1 = Math.max(...tasks.map((e) => e.ts + (e.dur ?? 0)));
  const sec = (t1 - t0) / 1e6;
  const perSec = (n) => (sec > 0 ? (n / sec).toFixed(1) : '—');
  const msPerSec = (us) => (sec > 0 ? (us / 1000 / sec).toFixed(1) : '—');
  const resolver = new SourceResolver(publicDir);

  const busy = outermostTotal(main, ['RunTask']);
  const script = outermostTotal(main, SCRIPT);
  const gc = outermostTotal(main, GC);
  const rows = [
    ['Main thread busy (all tasks)', String(busy.count), String(ms(busy.total)), msPerSec(busy.total)],
    ['Script', String(script.count), String(ms(script.total)), msPerSec(script.total)],
    ...RENDERING.map((name) => { const r = outermostTotal(main, [name]); return [name === 'UpdateLayoutTree' ? 'Style recalc (UpdateLayoutTree)' : name, String(r.count), String(ms(r.total)), msPerSec(r.total)]; }),
    ['Garbage collection', String(gc.count), String(ms(gc.total)), msPerSec(gc.total)],
  ];

  // Layouts: what was laid out, and which were forced by script.
  const layouts = main.filter((e) => e.name === 'Layout' && e.ph === 'X');
  const roots = new Map();
  for (const l of layouts) {
    const root = l.args?.endData?.layoutRoots?.[0]?.nodeName ?? '?';
    const r = roots.get(root) ?? { count: 0, dirty: 0, total: 0, objects: 0 };
    r.count++; r.dirty += l.args?.beginData?.dirtyObjects ?? 0; r.objects = l.args?.beginData?.totalObjects ?? r.objects; r.total += l.dur ?? 0;
    roots.set(root, r);
  }
  const forced = [];
  for (const e of main.filter((x) => (x.name === 'Layout' || x.name === 'UpdateLayoutTree') && x.args?.beginData?.stackTrace)) {
    forced.push({ name: e.name, at: where(await resolver.appFrame(e.args.beginData.stackTrace)), dur: e.dur ?? 0 });
  }
  const forcedGroups = new Map();
  for (const f of forced) {
    const g = forcedGroups.get(`${f.name}${f.at}`) ?? { ...f, count: 0, dur: 0 };
    g.count++; g.dur += f.dur;
    forcedGroups.set(`${f.name}${f.at}`, g);
  }

  const layoutInv = main.filter((e) => e.name === 'LayoutInvalidationTracking');
  const styleInv = main.filter((e) => e.name === 'StyleRecalcInvalidationTracking' || e.name === 'StyleInvalidatorInvalidationTracking');

  const out = [
    `# Profile — ${title}`,
    '',
    note ? `_${note}_` : '',
    '',
    `- Window traced: ${sec.toFixed(1)} s, CPU throttled ${throttle ?? '?'}×. Tracing slows the page: compare the shares, not the absolute times, with untraced runs.`,
    `- Source maps: ${publicDir ? 'resolved where the build has them (builds made by the harness do)' : 'none'}. "Source" is the first frame in KIP's own code; Angular template lines point to the binding in the component's .html.`,
    '- Full trace: the .json next to this file opens in Chrome DevTools (Performance panel → Load profile).',
    '',
    ...loadSections(load, resources),
    '## Main thread time',
    '',
    ...table(['Activity', 'Count', 'Total (ms)', 'ms per s'], rows),
    '## Layouts',
    '',
    `${layouts.length} layouts (${perSec(layouts.length)} per s). The layout root is where Chrome started laying out: \`#document\` means the whole page, a smaller root means CSS containment kept the work local.`,
    '',
    ...table(['Layout root', 'Layouts', 'Mean dirty objects', 'Objects in tree', 'Total (ms)'],
      [...roots.entries()].sort((a, b) => b[1].count - a[1].count).map(([root, r]) => [`\`${root}\``, String(r.count), String(Math.round(r.dirty / r.count)), String(r.objects), String(ms(r.total))])),
    '### Forced (synchronous) layout and style, by source',
    '',
    'Script read a layout value (offsetWidth, getBoundingClientRect…) after changing the DOM, so Chrome had to lay out at once.',
    '',
    ...table(['Kind', 'Source', 'Count', 'Total (ms)'],
      [...forcedGroups.values()].sort((a, b) => b.dur - a.dur).slice(0, TOP).map((g) => [g.name, g.at, String(g.count), String(ms(g.dur))])),
    '## What makes layout dirty',
    '',
    ...table(['Reason', 'Node', 'Source', 'Count', 'Per s'], await groupInvalidations(layoutInv, resolver, perSec)),
    '## What makes style dirty',
    '',
    ...table(['Reason', 'Node', 'Source', 'Count', 'Per s'], await groupInvalidations(styleInv, resolver, perSec)),
    ...(await cpuSections(cpuProfile, resolver)),
  ];
  return out.join('\n');
}
