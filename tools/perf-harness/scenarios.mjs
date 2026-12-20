/*
 * Measurement scenarios. Data profiles drive the mock server; dashboards are
 * built fresh per repeat (unique widget uuids).
 *
 * category:
 *   - load:   start of a typical dashboard, with the caches filled (warm-load,
 *             what users get most) and without (cold-load), short window after it.
 *   - usage:  normal use, long enough for mean CPU and memory and their trend.
 *   - stress: each exercises a specific verified audit finding, so the numbers
 *             map to a named root cause.
 * repeats: default repetition count (the --repeats option overrides it), sized
 *   to check a direction during development; raise it with --repeats for a release.
 * primeLoads: loads before the measured one, in the same browser context.
 */
import { numericWidget, radialGaugeWidget, aisRadarWidget, buildDashboards, miniChartDataSets } from './lib/kip-config.mjs';

const POOL = [
  'navigation.speedOverGround', 'navigation.headingTrue', 'navigation.courseOverGroundTrue',
  'environment.depth.belowTransducer', 'environment.wind.angleApparent', 'environment.wind.speedApparent',
];

// Many extra paths to stress the delta parse + fan-out (widgets need not subscribe;
// data.service still upserts _skData and emits _pathUpdates$ for every path).
const manyPaths = (n) => [...POOL, ...Array.from({ length: Math.max(0, n - POOL.length) }, (_, i) => `sensors.mock.n${i}.value`)];

const numericGrid = (n) => buildDashboards(Array.from({ length: n }, (_, i) => numericWidget({ path: 'self.' + POOL[i % POOL.length], sampleTime: 500 })));
// A typical boat dashboard: 8 numerics, 4 radial gauges and an AIS radar.
const typicalDashboard = () => buildDashboards([
  ...Array.from({ length: 8 }, (_, i) => numericWidget({ path: 'self.' + POOL[i % POOL.length], sampleTime: 500 })),
  ...Array.from({ length: 4 }, (_, i) => radialGaugeWidget({ path: 'self.' + POOL[i % POOL.length], sampleTime: 500 })),
  aisRadarWidget({ w: 12, h: 12 }),
]);
const TYPICAL_CONTROL = {
  rateHz: 1,
  selfPaths: [...POOL, 'navigation.position'],
  ais: { count: 20, churnPerSec: 0 },
};

// 48 Numeric widgets with their mini-chart, small enough to fit one screen (8 x 6 of 3 x 4 cells).
const miniChartGrid = () => buildDashboards(Array.from({ length: 48 }, (_, i) => numericWidget({ path: 'self.' + POOL[i % POOL.length], miniChart: true, w: 3, h: 4 })));
// The mini-chart dashboard second, behind one plain Numeric: its datasets record, its charts are not drawn.
const miniChartBehind = () => [...buildDashboards([numericWidget()]), ...miniChartGrid()];

const gaugeGrid = (n) => buildDashboards(Array.from({ length: n }, (_, i) => radialGaugeWidget({ path: 'self.' + POOL[i % POOL.length], sampleTime: 500 })));

export const scenarios = [
  {
    label: 'warm-load',
    category: 'load', repeats: 8, primeLoads: 2,
    note: 'reload of the typical dashboard with the caches filled by two earlier loads: what a crew member gets each time KIP is opened again',
    subscribeAll: true, durationMs: 2000, warmupMs: 500,
    dashboards: typicalDashboard,
    control: TYPICAL_CONTROL,
  },
  {
    label: 'cold-load',
    category: 'load', repeats: 8,
    note: 'cold start of the typical dashboard (8 numerics, 4 gauges, AIS radar), fresh browser context: no cache, no storage',
    subscribeAll: true, durationMs: 2000, warmupMs: 500,
    dashboards: typicalDashboard,
    control: TYPICAL_CONTROL,
  },
  {
    label: 'typical-1min',
    category: 'usage', repeats: 4,
    note: 'normal use for 1 minute: the typical dashboard, own-ship data at 1 Hz, 20 AIS targets',
    subscribeAll: true, durationMs: 60000, warmupMs: 5000,
    dashboards: typicalDashboard,
    control: TYPICAL_CONTROL,
  },
  {
    label: 'idle-numeric-24',
    category: 'usage', repeats: 5,
    note: 'baseline render/CD load: 24 numeric widgets, low data rate (WS4 baseline)',
    subscribeAll: false, durationMs: 8000, warmupMs: 2000,
    dashboards: () => numericGrid(24),
    generateScreenshot: true,
    control: { rateHz: 2, selfPaths: POOL, ais: { count: 0, churnPerSec: 0 } },
  },
  {
    label: 'minichart-48',
    category: 'usage', repeats: 5,
    note: '48 Numeric widgets with their mini-chart on screen: sampling timers and chart drawing',
    subscribeAll: false, durationMs: 15000, warmupMs: 3000,
    dashboards: miniChartGrid,
    dataSets: miniChartDataSets,
    control: { rateHz: 2, selfPaths: POOL, ais: { count: 0, churnPerSec: 0 } },
  },
  {
    label: 'minichart-48-background',
    category: 'usage', repeats: 5,
    note: 'one Numeric on screen, 48 mini-charts on another dashboard: only their datasets record (sampling timers)',
    subscribeAll: false, durationMs: 15000, warmupMs: 3000,
    dashboards: miniChartBehind,
    dataSets: miniChartDataSets,
    control: { rateHz: 2, selfPaths: POOL, ais: { count: 0, churnPerSec: 0 } },
  },
  {
    label: 'delta-storm-30x10',
    category: 'stress', repeats: 5,
    note: 'sustained ingestion: 30 paths @ 10Hz over a dashboard of 20 numeric widgets (rank 2, delta coalescing)',
    subscribeAll: false, durationMs: 12000, warmupMs: 2000,
    dashboards: () => numericGrid(20),
    generateScreenshot: true,
    control: { rateHz: 10, selfPaths: manyPaths(30), ais: { count: 0, churnPerSec: 0 } },
  },
  {
    label: 'reconnect-backlog',
    category: 'stress', repeats: 5,
    note: 'reconnect snapshot: one frame carrying 6000 values (rank 2, single synchronous parse+fan-out long task)',
    subscribeAll: false, durationMs: 7000, warmupMs: 2000,
    dashboards: () => numericGrid(20),
    control: { rateHz: 4, selfPaths: manyPaths(20), ais: { count: 0, churnPerSec: 0 } },
    async action(page, server, durationMs) {
      await page.waitForTimeout(1000);
      server.blastBig(6000); // reconnect snapshot: one big frame => one long task
      await page.waitForTimeout(durationMs - 1000);
    },
  },
  {
    label: 'resize-storm',
    category: 'stress', repeats: 5,
    note: '28 numeric widgets + repeated viewport resizes: every widget lays out and fits its text again (rank 1, the fullscreen enter/exit storm)',
    subscribeAll: false, durationMs: 7000, warmupMs: 2500,
    dashboards: () => numericGrid(28),
    control: { rateHz: 2, selfPaths: POOL, ais: { count: 0, churnPerSec: 0 } },
    async action(page, server, durationMs) {
      const sizes = [[1600, 1000], [900, 1400], [1600, 1000], [1280, 800], [1920, 1080], [800, 1200], [1600, 1000], [1100, 900]];
      for (const [w, h] of sizes) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500); }
      await page.waitForTimeout(Math.max(0, durationMs - sizes.length * 500));
    },
  },
  {
    label: 'ais-radar-150',
    category: 'stress', repeats: 5,
    note: '150 AIS targets @ 4Hz + streaming own-ship (ranks 4/5, radar render loops)',
    subscribeAll: true, durationMs: 12000, warmupMs: 3000,
    dashboards: () => buildDashboards([aisRadarWidget()]),
    generateScreenshot: true,
    control: { rateHz: 4, selfPaths: ['navigation.position', 'navigation.headingTrue', 'navigation.courseOverGroundTrue', 'navigation.speedOverGround'], ais: { count: 150, churnPerSec: 0 } },
  },
  {
    label: 'gauges-24',
    category: 'stress', repeats: 5,
    note: '24 SVG radial gauges @ 4Hz (rank 7, animation duty cycle)',
    subscribeAll: false, durationMs: 10000, warmupMs: 2000,
    dashboards: () => gaugeGrid(24),
    generateScreenshot: true,
    control: { rateHz: 4, selfPaths: POOL, ais: { count: 0, churnPerSec: 0 } },
  },
  {
    label: 'ais-growth-churn',
    category: 'stress', repeats: 5,
    note: 'AIS radar with 40 targets + 40 new MMSIs/sec churn for 15s (ranks 8/9, heap growth)',
    subscribeAll: true, durationMs: 15000, warmupMs: 3000,
    dashboards: () => buildDashboards([aisRadarWidget()]),
    generateScreenshot: true,
    control: { rateHz: 5, selfPaths: ['navigation.position', 'navigation.headingTrue'], ais: { count: 40, churnPerSec: 40 } },
  },
];

/**
 * Pick the scenarios to run.
 * @param {{ labels?: string[], categories?: string[] }} filter empty lists mean "all"
 * @returns {object[]} the matching scenarios, in run order
 * @example selectScenarios({ categories: ['load', 'usage'] })
 */
export function selectScenarios({ labels = [], categories = [] } = {}) {
  const unknown = categories.filter((c) => !['load', 'usage', 'stress'].includes(c));
  if (unknown.length) throw new Error(`unknown category: ${unknown.join(', ')} (load, usage, stress)`);
  const missing = labels.filter((l) => !scenarios.some((s) => s.label === l));
  if (missing.length) throw new Error(`unknown scenario: ${missing.join(', ')}`);
  return scenarios.filter((s) => (!labels.length || labels.includes(s.label)) && (!categories.length || categories.includes(s.category)));
}
