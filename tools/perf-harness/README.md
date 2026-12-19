# KIP Performance Measurement Harness

Reproducible before/after measurement of KIP builds: how fast the app loads, how much CPU and memory it uses in normal use and whether that memory grows, and how it holds up in the stress cases behind the main-thread **freezes**. Self-contained: its deps live in `tools/perf-harness/package.json` and never touch the app's `package.json`.

### What it measures

The same probe (`probe.js`) is injected into every build under test via Playwright `addInitScript`, so measurement code is identical across branches. `lib/measure.mjs` adds what the page cannot see itself (CDP metrics, process CPU and memory). Every metric is defined in `lib/metrics.mjs`.

| Group | Metrics | Source |
|---|---|---|
| Load | First contentful paint (KIP's splash text counts), largest contentful paint, first widget in the DOM, all widgets in the DOM, dashboard painted, DOMContentLoaded, load event, downloaded and JavaScript size, requests | Navigation and paint timing, a `MutationObserver` on `widget-host2`, resource timing |
| CPU | Main thread busy (%), script / layout / style recalculation time per second, renderer and GPU process CPU (% of a core) | CDP `Performance.getMetrics`, CDP `SystemInfo.getProcessInfo` |
| Memory | JS heap mean, peak and trend (least-squares slope), heap kept after GC end − start, DOM nodes and event listeners after GC end − start, resident memory (RSS) of the page's renderer, mean and peak | Probe heap samples every 500 ms, CDP `HeapProfiler.collectGarbage` + `Runtime.getHeapUsage`, `ps` once a second |
| Freezes | Longest task, total blocking time (Σ max(0, dur−50)), handler wait max and p95 (a 16 ms self-rescheduling timer's lateness: how long a queued handler, such as the exit-fullscreen keydown, waits), dropped frames (rAF gaps > 50 ms) | Probe: `longtask` observer, timer canary, rAF |

CPU is throttled (10× by default) to stand in for low-power marine hardware, so times and CPU shares are those of a device about that many times slower than the test machine.

### How it works

Each build's **production** bundle, with source maps, is built in an isolated git worktree (`lib/build-serve.mjs`) and served with a **mock Signal K server** on one origin (`lib/server.mjs`, no CORS). A localStorage config puts KIP in anonymous local mode (`lib/kip-config.mjs`), in the config shape the build expects: `configVersion` 12 for builds before the GridStack 14 upgrade, 13 after. The version is read from the build's `src/default-config/config.blank.const.ts`.

A repetition (`lib/measure.mjs`):
1. opens a fresh browser context (no cache, no storage) and loads the dashboard; the probe records the load milestones;
2. starts the scenario's data stream and warms up;
3. forces a GC, starts the counters, runs the measured window (the scenario's action or a wait), stops the counters, forces a GC again.

### Scenarios (`scenarios.mjs`)

| Scenario | Category | Repeats | What it shows |
|---|---|---|---|
| `warm-load` | load | 8 | Reload of a typical dashboard (8 numerics, 4 radial gauges, AIS radar) after two loads in the same browser context: HTTP cache and V8 code cache filled. This is what crews get most: they open KIP again and again. |
| `cold-load` | load | 8 | First start of the typical dashboard: fresh browser context, no cache, no storage. |
| `typical-1min` | usage | 4 | Normal use for 1 minute: the typical dashboard, own-ship data at 1 Hz, 20 AIS targets. Mean CPU and memory, and whether memory grows. |
| `idle-numeric-24` | usage | 5 | 24 numeric widgets at a low data rate. |
| `resize-storm` | stress | 5 | Rank 1: every widget lays out and fits its text again on each resize (the fullscreen enter/exit storm). |
| `delta-storm-30x10` / `reconnect-backlog` | stress | 5 | Rank 2: delta ingestion / reconnect snapshot fan-out. |
| `ais-radar-150` | stress | 5 | Ranks 4/5: AIS radar full re-render loops. |
| `gauges-24` | stress | 5 | Rank 7: SVG radial gauge animation duty cycle. |
| `ais-growth-churn` | stress | 5 | Ranks 8/9: unbounded AIS/track growth. |

The default repetitions are sized to check a direction during development: a full comparison of two builds takes about 35 minutes. `--category` runs one part only (about 5 minutes for `load`, 12 for `usage`, 18 for `stress`); `--scenarios` and `--repeats` shorten or lengthen it (raise `--repeats` for release measurements).

The mock server caches files as the Signal K server serves a webapp (Express static defaults: `Cache-Control: public, max-age=0` with an ETag), so a reload revalidates each file (304) instead of downloading it again.

## Using the harness

Install the harness dependencies and its browser once:

```bash
cd tools/perf-harness
npm install
npx playwright-core install chromium
```

The harness runs Playwright's Chromium (Chrome for Testing). It has no auto-updater: an installed Google Chrome with a pending update can quit in the middle of a run. Set `CHROME_BIN` to use another Chrome or Chromium binary.

### Compare two builds (`compare.mjs`)

```bash
node compare.mjs --a master --b modern-ui
```

This builds both refs, serves each with its own mock server (ports 4399 and 4400), and runs the repetitions of each scenario on both builds in alternating order (A B, B A, …), so drift of the machine over the run (heat, background work) weighs on both sides alike. Keep the machine otherwise idle while it runs. It writes, after each scenario:

- `results/master.json` and `results/modern-ui.json` (every repetition plus aggregates);
- `results/report-master-vs-modern-ui.md`.

One part only:

```bash
node compare.mjs --a master --b modern-ui --category load
node compare.mjs --a master --b modern-ui --category usage,stress
```

Fast iteration on builds that already exist:

```bash
# reuse worktrees/master and worktrees/modern-ui
node compare.mjs --a master --b modern-ui --no-rebuild
# or point at built folders
node compare.mjs --a-public worktrees/master/public --a-label master --b-public ../../public --b-label dev --scenarios cold-load --repeats 5
```

### Measure on a Raspberry Pi (`--remote`)

`compare.mjs` and `run.mjs` can run the browser on another machine, through an ssh Docker context, so the numbers are those of the hardware KIP runs on. The builds, the mock Signal K server and the reports stay on this machine.

```bash
node compare.mjs --a master --b modern-ui --remote pi                  # the Pi itself
node compare.mjs --a master --b modern-ui --remote pi --throttle 2.5   # about a Pi 4, on a Pi 5
node compare.mjs --remote pi --remote-cleanup                          # remove the image from the Pi
```

- The first run builds a small Debian image with Chromium on the remote machine (`perf-harness-chromium`, about 1 GB). A container from it runs headless for the run and is removed at the end, also after an error or Ctrl-C. `--remote-cleanup` removes the image.
- The browser's DevTools port listens on the remote localhost only and is reached through an ssh tunnel: it is never open on the network.
- The browser loads KIP and the mock server from this machine's address on the remote machine's network (`--app-host` sets it). Allow incoming connections to `node` if the firewall asks. Load times include that network.
- No CPU throttling by default (`--throttle` slows the device further, e.g. a Pi 5 standing in for a slower Pi). Process CPU is reported, since it is not distorted by throttling.
- The browser is headless, without the GPU: painting is done in software, as on a Pi whose Chromium runs without GPU acceleration.
- Renderer memory is read on the remote machine every 10 s.

### Measure one build (`run.mjs`)

```bash
node run.mjs --branch master --label master
node run.mjs --public ../../public --label dev --scenarios ais-radar-150 --repeats 2
```

This writes `results/<label>.json`. Two runs made this way are measured one after the other; compare them with `report.mjs`, knowing that machine drift between the runs can bias the difference.

`--shots` captures post-run screenshots for scenarios with `generateScreenshot: true` to `results/shots/<label>-<scenario>.png`.

### Find what costs (`profile.mjs`)

When the report shows a difference, `profile.mjs` says where it comes from:

```bash
node profile.mjs --branch modern-ui --label modern-ui --scenario idle-numeric-24
node profile.mjs --branch master --label master --scenario typical-1min --duration 20000 --no-rebuild
```

It runs the scenario twice on one build: once with a Chrome trace (layout and style invalidation tracking, with stacks), once with the V8 sampling profiler (tracing inflates DOM calls, so script time comes from the untraced run). It writes to `results/traces/`:

- `<label>-<scenario>.md`: the summary.
  - Main-thread time by activity: script, layout, style recalculation, paint, GC.
  - Layouts by layout root: `#document` means the whole page was laid out again; a smaller root means CSS containment kept the work local.
  - Forced (synchronous) layouts.
  - What makes layout and style dirty: reason, DOM node and source line.
  - Script time by KIP source file and by function.
- `<label>-<scenario>.json` (the trace) and `.cpuprofile`: open them in Chrome DevTools, Performance panel → Load profile.

Source lines come from the source maps that the harness builds include (`--source-map`; the browser does not download them, so measurements are unaffected). A build made before the harness added them gives bundle positions instead: rebuild it (leave out `--no-rebuild`). `--load` profiles the cold start instead (navigation to dashboard painted) and adds the load milestones and the downloads, largest first: `node profile.mjs --branch modern-ui --scenario cold-load --load`. `--duration <ms>` shortens a long scenario; `--throttle`, `--port`, `--public`, `--config-version` and `--headed` work as for `run.mjs`.

### Report (`report.mjs`)

```bash
node report.mjs --a master --b modern-ui
```

Reads `results/master.json` and `results/modern-ui.json` and writes `results/report-master-vs-modern-ui.md` (`--out` picks another path). `compare.mjs` writes the same report itself.

The report has three sections: load time, normal use, stress cases. Each metric shows, for both builds, the median with the interquartile range [p25–p75], the change of the median, and a p-value: a two-sided Mann-Whitney test computed by permutation (`lib/stats.mjs`), exact with small samples and ties. Below p = 0.05 the report names the direction (better / worse); otherwise it shows "≈", meaning the repetitions cannot show a difference. A list of the differences that pass the test opens the report.

### Screenshot (`screenshot.mjs`)

A standalone deterministic radar screenshot:

```bash
node screenshot.mjs --public ../../public --label before
```

Writes `results/shots/before.png`.

## Command parameter reference

#### `compare.mjs`

| Parameter | Default | Description |
|---|---|---|
| `--a <ref>` / `--b <ref>` | none | Git refs to build and compare (A = baseline). |
| `--a-public <dir>` / `--b-public <dir>` | none | Use a built app folder instead of building a ref. |
| `--a-label` / `--b-label` | the ref or folder | Names for the results files and the report. |
| `--a-config-version` / `--b-config-version` | read from the sources | App config version of the build (12 or 13). Needed only for a built folder without `src/` next to it. |
| `--category <a,b,...>` | all | Run only these categories: `load`, `usage`, `stress`. |
| `--scenarios <a,b,...>` | all | Comma-separated scenario labels. |
| `--repeats <n>` | each scenario's own | Repetitions per scenario and build. |
| `--throttle <n>` | `10` | CPU throttling rate. |
| `--port <n>` | `4399` | Port of build A; build B uses the next one. |
| `--no-rebuild` | off | Reuse existing worktree builds. |
| `--headed` | off | Run Chromium headed. |
| `--remote <docker context>` | off | Run the browser on that machine (ssh:// Docker context, e.g. `pi`); throttle defaults to 1. |
| `--app-host <ip>` | detected | This machine's address as the remote browser reaches it. |
| `--remote-cleanup` | off | Remove the remote Chromium image after the run, or alone to only remove it. |

#### `run.mjs`

| Parameter | Default | Description |
|---|---|---|
| `--branch <ref>` | `master` | Git ref to build and measure (ignored with `--public`). |
| `--public <path>` | none | Use an existing built app folder. |
| `--label <name>` | `<branch>-<UTC timestamp>` | Output label for `results/<label>.json` and screenshot names. |
| `--config-version <n>` | read from the sources | App config version of the build (12 or 13). |
| `--category <a,b,...>` | all | Run only these categories: `load`, `usage`, `stress`. |
| `--scenarios <a,b,...>` | all | Comma-separated scenario labels. |
| `--repeats <n>` | each scenario's own | Repetitions per scenario. |
| `--throttle <n>` | `10` | CPU throttling rate. |
| `--port <n>` | `4399` | Port of the app and mock server. |
| `--no-rebuild` | off | Reuse an existing worktree build. |
| `--headed` | off | Run Chromium headed. |
| `--remote <docker context>` | off | Run the browser on that machine (ssh:// Docker context, e.g. `pi`); throttle defaults to 1. |
| `--app-host <ip>` | detected | This machine's address as the remote browser reaches it. |
| `--remote-cleanup` | off | Remove the remote Chromium image after the run, or alone to only remove it. |
| `--shots` | off | Post-run screenshots for scenarios with `generateScreenshot: true`. |

#### `report.mjs`

| Parameter | Default | Description |
|---|---|---|
| `--a <label>` | `master` | Baseline (reads `results/<a>.json`). |
| `--b <label>` | `perf-preview` | Candidate (reads `results/<b>.json`). |
| `--out <path>` | `results/report-<a>-vs-<b>.md` | Output path. Parent folders are created. |

#### `screenshot.mjs`

| Parameter | Default | Description |
|---|---|---|
| `--public <path>` | `../public` | Built app folder (from `tools/perf-harness`, use `../../public`). |
| `--label <name>` | `radar` | Output name for `results/shots/<label>.png`. |
| `--port <n>` | `4420` | Port of the screenshot server. |

## Honesty safeguards

- Identical probe, scenarios, mock data and CPU throttle for every build; the browser version and each build's config version are recorded in the results.
- Each build gets the config shape it expects, so neither pays for a config upgrade at load.
- `compare.mjs` interleaves the builds' repetitions; every raw repetition is kept in the JSON.
- Medians with interquartile ranges, and a significance test instead of a bare percentage: a change the repetitions cannot separate from noise is reported as "≈".
- Negative results are reported too (e.g. the delta fan-out is *not* a measurable freeze at realistic rates; the rendering loops are).
