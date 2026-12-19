/*
 * The metrics the harness reports, in one place: how each is read from a
 * repetition's snapshot, its unit, and which way is better. run.mjs and
 * compare.mjs aggregate with it; the report reads the aggregates back.
 *
 * `better`: 'lower' when a smaller value is an improvement, null when the
 * direction carries no judgement (a trend can be negative noise).
 */

const mb = (bytes) => (bytes == null ? null : Math.round((bytes / 1048576) * 10) / 10);
const round1 = (v) => (v == null || Number.isNaN(v) ? null : Math.round(v * 10) / 10);

export const METRICS = [
  // Freezes (main-thread blocking and responsiveness)
  { key: 'longTaskCount', group: 'freeze', label: 'Long tasks (count)', better: 'lower', pick: (r) => r.longTasks.count },
  { key: 'longTaskMaxMs', group: 'freeze', label: 'Longest task (ms)', better: 'lower', pick: (r) => r.longTasks.maxMs },
  { key: 'blockingTimeMs', group: 'freeze', label: 'Blocking time (ms)', better: 'lower', pick: (r) => r.longTasks.blockingTimeMs },
  { key: 'taskLatencyMaxMs', group: 'freeze', label: 'Max handler wait (ms)', better: 'lower', pick: (r) => r.taskLatencyMs.maxMs },
  { key: 'taskLatencyP95Ms', group: 'freeze', label: 'p95 handler wait (ms)', better: 'lower', pick: (r) => r.taskLatencyMs.p95Ms },
  { key: 'frameMaxGapMs', group: 'freeze', label: 'Longest frame gap (ms)', better: 'lower', pick: (r) => r.frames.maxGapMs },
  { key: 'framesDropped', group: 'freeze', label: 'Dropped frames', better: 'lower', pick: (r) => r.frames.droppedOver50ms },

  // Cold load, measured from navigation start
  { key: 'fcpMs', group: 'load', label: 'First contentful paint, splash included (ms)', better: 'lower', pick: (r) => r.load?.fcpMs },
  { key: 'lcpMs', group: 'load', label: 'Largest contentful paint (ms)', better: 'lower', pick: (r) => r.load?.lcpMs },
  { key: 'firstWidgetMs', group: 'load', label: 'First widget in the DOM (ms)', better: 'lower', pick: (r) => r.load?.firstWidgetMs },
  { key: 'appReadyMs', group: 'load', label: 'All widgets in the DOM (ms)', better: 'lower', pick: (r) => r.load?.appReadyMs },
  { key: 'appPaintedMs', group: 'load', label: 'Dashboard painted, all widgets (ms)', better: 'lower', pick: (r) => r.load?.appPaintedMs },
  { key: 'domContentLoadedMs', group: 'load', label: 'DOMContentLoaded (ms)', better: 'lower', pick: (r) => r.load?.domContentLoadedMs },
  { key: 'loadEventMs', group: 'load', label: 'Load event (ms)', better: 'lower', pick: (r) => r.load?.loadEventMs },
  { key: 'downloadedKB', group: 'load', label: 'Response bodies, uncompressed (KB; cached files may count 0)', better: 'lower', pick: (r) => r.load?.downloadedKB },
  { key: 'transferredKB', group: 'load', label: 'Transferred over the network (KB)', better: 'lower', pick: (r) => r.load?.transferredKB },
  { key: 'scriptKB', group: 'load', label: 'JavaScript, uncompressed (KB)', better: 'lower', pick: (r) => r.load?.scriptKB },
  { key: 'requests', group: 'load', label: 'Requests', better: 'lower', pick: (r) => r.load?.requests },

  // CPU over the measured window
  { key: 'cpuBusyPct', group: 'cpu', label: 'Main thread busy (%)', better: 'lower', pick: (r) => round1(r.cpu?.busyPct) },
  { key: 'scriptMsPerSec', group: 'cpu', label: 'Script (ms per s)', better: 'lower', pick: (r) => round1(r.cpu?.scriptMsPerSec) },
  { key: 'layoutMsPerSec', group: 'cpu', label: 'Layout (ms per s)', better: 'lower', pick: (r) => round1(r.cpu?.layoutMsPerSec) },
  { key: 'styleMsPerSec', group: 'cpu', label: 'Style recalc (ms per s)', better: 'lower', pick: (r) => round1(r.cpu?.styleMsPerSec) },
  { key: 'rendererCpuPct', group: 'cpu', label: 'Renderer process CPU (% of a core)', better: 'lower', pick: (r) => round1(r.cpu?.rendererCpuPct) },
  { key: 'gpuCpuPct', group: 'cpu', label: 'GPU process CPU (% of a core)', better: 'lower', pick: (r) => round1(r.cpu?.gpuCpuPct) },

  // Memory over the measured window
  { key: 'heapMeanMB', group: 'memory', label: 'JS heap, mean (MB)', better: 'lower', pick: (r) => mb(r.heap.window?.meanBytes) },
  { key: 'heapPeakMB', group: 'memory', label: 'JS heap, peak (MB)', better: 'lower', pick: (r) => mb(r.heap.window?.peakBytes) },
  { key: 'heapTrendKBpm', group: 'memory', label: 'JS heap trend (KB per min)', better: null, pick: (r) => (r.heap.window?.trendBytesPerSec == null ? null : Math.round((r.heap.window.trendBytesPerSec * 60) / 1024)) },
  { key: 'retainedHeapDeltaMB', group: 'memory', label: 'Heap kept after GC, end − start (MB)', better: 'lower', pick: (r) => r.memory?.retainedDeltaMB },
  { key: 'rssMeanMB', group: 'memory', label: 'Page renderer memory (RSS), mean (MB)', better: 'lower', pick: (r) => r.memory?.rssMeanMB },
  { key: 'rssPeakMB', group: 'memory', label: 'Page renderer memory (RSS), peak (MB)', better: 'lower', pick: (r) => r.memory?.rssPeakMB },
  { key: 'domNodesDelta', group: 'memory', label: 'DOM nodes after GC, end − start', better: 'lower', pick: (r) => r.memory?.domNodesDelta },
  { key: 'listenersDelta', group: 'memory', label: 'Event listeners after GC, end − start', better: 'lower', pick: (r) => r.memory?.listenersDelta },
  { key: 'heapSlopeKBps', group: 'memory', label: 'JS heap, last − first sample (KB per s)', better: 'lower', pick: (r) => Math.round(r.heap.slopeBytesPerSec / 1024) },
  { key: 'heapGrowthMB', group: 'memory', label: 'JS heap growth since boot (MB)', better: 'lower', pick: (r) => (r.heap.firstBytes != null ? Math.round((r.heap.lastBytes - r.heap.firstBytes) / 1048576) : 0) },

  // Context
  { key: 'deltasSent', group: 'context', label: 'Deltas sent', better: null, pick: (r) => r.deltasSent || 0 },
  { key: 'widgetCount', group: 'context', label: 'Widgets', better: null, pick: (r) => r.widgetCount || 0 },
];

const sorted = (a) => [...a].sort((x, y) => x - y);

/** Value at quantile q (0..1) of the numbers in `values`, by nearest rank. */
export function quantile(values, q) {
  if (!values.length) return null;
  const s = sorted(values);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
}

/** Median (mean of the two middle values for an even count). */
export function median(values) {
  if (!values.length) return null;
  const s = sorted(values);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Aggregate the repetitions of one scenario: for each metric, every value plus
 * median, p25, p75 and p95. Metrics a snapshot does not carry are left out.
 * @param {object[]} reps snapshots returned by measureRep()
 * @returns {Record<string, {median:number, p25:number, p75:number, p95:number, all:number[]}>}
 */
export function aggregate(reps) {
  const out = {};
  for (const m of METRICS) {
    const all = reps.map((r) => { try { return m.pick(r); } catch { return null; } });
    const vals = all.filter((v) => v != null && !Number.isNaN(v));
    if (!vals.length) continue;
    out[m.key] = { median: median(vals), p25: quantile(vals, 0.25), p75: quantile(vals, 0.75), p95: quantile(vals, 0.95), all: vals };
  }
  return out;
}
