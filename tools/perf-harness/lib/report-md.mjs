/*
 * Markdown report comparing two results files (A = baseline, B = candidate).
 * Three sections: cold load, normal use (mean CPU and memory, and whether
 * memory grows), stress cases. Every metric shows median and interquartile
 * range for each side, the change of the median, and a rank-sum p-value.
 */
import { METRICS } from './metrics.mjs';
import { rankSumPValue } from './stats.mjs';

const ALPHA = 0.05;

// CDP CPU throttling keeps the renderer process busy on its own (≈ 90 % of a
// core whatever the page does): process CPU means something only unthrottled.
const PROCESS_CPU = ['rendererCpuPct', 'gpuCpuPct'];

const SECTIONS = [
  { category: 'load', title: '1. Load time', groups: ['load'],
    intro: 'warm-load reloads KIP with the HTTP cache and V8 code cache filled by two earlier loads, as when a crew member opens it again; files are revalidated (304) as the Signal K server serves them. cold-load opens it in a fresh browser context: no cache, no storage. Times count from navigation start. Data streaming starts only after the dashboard is up.' },
  { category: 'usage', title: '2. Normal use', groups: ['cpu', 'memory'],
    intro: 'Mean CPU and memory while the dashboard runs. "Heap kept after GC" and "DOM nodes after GC" compare the start and the end of the window after a forced garbage collection: a value that keeps rising from one run to the next points to a leak.' },
  { category: 'stress', title: '3. Stress cases', groups: ['freeze', 'cpu', 'memory'],
    only: ['longTaskMaxMs', 'blockingTimeMs', 'taskLatencyMaxMs', 'taskLatencyP95Ms', 'framesDropped', 'cpuBusyPct', 'heapMeanMB', 'heapPeakMB', 'retainedHeapDeltaMB', 'heapGrowthMB'],
    intro: 'Each case reproduces a known freeze or growth finding.' },
];

function fmt(v) {
  if (v == null || Number.isNaN(v)) return '—';
  if (Math.abs(v) >= 100 || Number.isInteger(v)) return String(Math.round(v));
  return v.toFixed(1);
}

function pctChange(a, b) {
  if (a == null || b == null) return '—';
  if (a === b) return '0%';
  if (a === 0) return `${b > 0 ? '+' : ''}${fmt(b)} (was 0)`;
  const d = Math.round(((b - a) / Math.abs(a)) * 100);
  return `${d > 0 ? '+' : ''}${d}%`;
}

function cell(stat) {
  if (!stat) return '—';
  return `${fmt(stat.median)} <sub>[${fmt(stat.p25)}–${fmt(stat.p75)}]</sub>`;
}

function verdict(metric, sa, sb, p) {
  if (p == null) return '—';
  if (p >= ALPHA) return '≈';
  const lower = sb.median < sa.median;
  if (metric.better === 'lower') return lower ? '**better**' : '**worse**';
  return lower ? 'lower' : 'higher';
}

function fmtP(p) {
  if (p == null) return '—';
  return p < 0.001 ? '<0.001' : p.toFixed(3);
}

function metricRows(metrics, sa, sb, findings, scenario, aLabel, bLabel) {
  const rows = [];
  for (const m of metrics) {
    const ma = sa[m.key], mb = sb[m.key];
    if (!ma && !mb) continue;
    const p = ma && mb ? rankSumPValue(ma.all, mb.all) : null;
    const v = ma && mb ? verdict(m, ma, mb, p) : '—';
    if (v.includes('better') || v.includes('worse')) {
      findings.push(`- ${scenario}: ${m.label} ${fmt(ma.median)} → ${fmt(mb.median)} (${pctChange(ma.median, mb.median)}, p ${fmtP(p)}), ${bLabel} ${v.replace(/\*/g, '')} than ${aLabel}`);
    }
    rows.push(`| ${m.label} | ${cell(ma)} | ${cell(mb)} | ${pctChange(ma?.median, mb?.median)} | ${fmtP(p)} | ${v} |`);
  }
  return rows;
}

/**
 * Render the comparison report.
 * @param {object} a results file content of the baseline (run.mjs / compare.mjs output)
 * @param {object} b results file content of the candidate
 * @returns {string} markdown
 */
export function renderReport(a, b) {
  const A = a.label, B = b.label;
  const throttled = (a.throttle ?? 1) > 1 || (b.throttle ?? 1) > 1;
  const common = Object.keys(a.scenarios).filter((s) => b.scenarios[s]);
  const categoryOf = (s) => a.scenarios[s].category ?? b.scenarios[s].category ?? 'stress';
  const findings = [];
  const body = [];

  for (const section of SECTIONS) {
    const names = common.filter((s) => categoryOf(s) === section.category);
    if (!names.length) continue;
    const metrics = METRICS.filter((m) => section.groups.includes(m.group) && (!section.only || section.only.includes(m.key)))
      .filter((m) => !(throttled && PROCESS_CPU.includes(m.key)));
    body.push(`## ${section.title}`, '', section.intro, '');
    for (const s of names) {
      const sa = a.scenarios[s], sb = b.scenarios[s];
      body.push(`### ${s}`, `_${sb.note ?? sa.note}_`, '');
      body.push(`Repetitions: ${sa.agg.widgetCount?.all.length ?? sa.repeats ?? '?'} (${A}) / ${sb.agg.widgetCount?.all.length ?? sb.repeats ?? '?'} (${B}); widgets ${fmt(sa.agg.widgetCount?.median)}; deltas in the window ${fmt(sa.agg.deltasSent?.median)} / ${fmt(sb.agg.deltasSent?.median)}.`, '');
      body.push(`| Metric | ${A} | ${B} | Δ median | p | ${B} vs ${A} |`, '|---|--:|--:|--:|--:|:-:|');
      body.push(...metricRows(metrics, sa.agg, sb.agg, findings, s, A, B), '');
    }
  }

  const head = [
    `# KIP performance: ${A} → ${B}`,
    '',
    `- Builds: ${A} (${a.branch ?? a.publicDir ?? '?'}, configVersion ${a.configVersion ?? '?'}) and ${B} (${b.branch ?? b.publicDir ?? '?'}, configVersion ${b.configVersion ?? '?'}), production bundles.`,
    a.device && a.device !== 'local'
      ? `- Browser: ${a.chrome} on ${a.device}, headless, CPU throttled ${a.throttle}×${a.throttle > 1 ? ` (a device about ${a.throttle} times slower than it)` : ' (the device itself)'}. The builds and the mock Signal K server are served to it over the network.${throttled ? ' Process CPU is left out: the throttling itself keeps the renderer process busy.' : ''}`
      : `- Browser: Chrome ${a.chrome}${a.chrome !== b.chrome ? ` / ${b.chrome}` : ''}, CPU throttled ${a.throttle}× to stand in for low-power marine hardware. Times and CPU shares are therefore those of a device about ${a.throttle} times slower than the test machine.${throttled ? ' Process CPU is left out: the throttling itself keeps the renderer process busy.' : ''}`,
    `- Order: ${a.interleaved && b.interleaved ? 'repetitions interleaved (A B, B A, …), so machine drift weighs on both sides alike' : 'each build measured in its own run, one after the other: machine drift can bias the difference'}.`,
    '',
    '**How to read the tables.** Each cell is the median of the repetitions, with the interquartile range [p25–p75] beneath it: a wide range means a noisy metric. "p" is a two-sided Mann-Whitney test by permutation; below 0.05 the difference is unlikely to be noise and the last column says which way it goes. "≈" means no difference the repetitions can show — not proof of equality. A lower value is better for every metric except the heap trend.',
    '',
    `## Differences that pass the test (p < ${ALPHA})`,
    '',
    ...(findings.length ? findings : ['- None.']),
    '',
  ];
  return [...head, ...body].join('\n');
}
