/*
 * Chrome trace recording over CDP. The categories are those of the DevTools
 * Performance panel plus the invalidation tracking that says which DOM node and
 * which script made layout or style dirty. A saved trace opens in DevTools
 * (Performance panel → Load profile). The sampling profiler gives the time
 * spent in each function, which the trace alone does not.
 */

const CATEGORIES = [
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-devtools.timeline.frame',
  'disabled-by-default-devtools.timeline.stack',
  'disabled-by-default-devtools.timeline.invalidationTracking',
  'v8.execute',
  'blink.user_timing',
  'loading',
  'latencyInfo',
];

/**
 * Start recording on a page's CDP session.
 * @param {import('playwright-core').CDPSession} cdp
 */
export async function startTrace(cdp) {
  await cdp.send('Tracing.start', {
    transferMode: 'ReturnAsStream',
    traceConfig: { recordMode: 'recordContinuously', includedCategories: CATEGORIES },
  });
}

/**
 * Stop recording and read the trace back.
 * @param {import('playwright-core').CDPSession} cdp
 * @returns {Promise<object[]>} the trace events
 */
export async function stopTrace(cdp) {
  const done = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve));
  await cdp.send('Tracing.end');
  const { stream } = await done;
  let text = '';
  for (;;) {
    const chunk = await cdp.send('IO.read', { handle: stream });
    text += chunk.base64Encoded ? Buffer.from(chunk.data, 'base64').toString('utf8') : chunk.data;
    if (chunk.eof) break;
  }
  await cdp.send('IO.close', { handle: stream });
  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : parsed.traceEvents;
}

/**
 * Start the V8 sampling profiler (one sample per `intervalUs`).
 * @param {import('playwright-core').CDPSession} cdp
 * @param {number} [intervalUs=1000]
 */
export async function startCpuProfile(cdp, intervalUs = 1000) {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: intervalUs });
  await cdp.send('Profiler.start');
}

/**
 * Stop the profiler.
 * @param {import('playwright-core').CDPSession} cdp
 * @returns {Promise<object>} the profile, in the .cpuprofile format DevTools opens
 */
export async function stopCpuProfile(cdp) {
  const { profile } = await cdp.send('Profiler.stop');
  await cdp.send('Profiler.disable');
  return profile;
}
