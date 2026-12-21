import { existsSync } from 'node:fs';
import { BUILD_FILES, compose } from './support/bench';

/** Starts a fresh test bench, serving the current build. */
export default function globalSetup(): void {
  const missing = BUILD_FILES.filter(file => !existsSync(file));
  if (missing.length) {
    throw new Error(`No KIP build to test (${missing.join(', ')}). Run npm run test:e2e, which builds first, or npm run build:all.`);
  }
  // --force-recreate: a bench left running (KIP_E2E_KEEP_BENCH) starts over too.
  compose(['up', '-d', '--wait', '--force-recreate']);
}
