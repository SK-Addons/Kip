import { bench, compose } from './support/bench';

/** Removes the test bench, unless asked to leave it running. */
export default function globalTeardown(): void {
  if (bench.keepRunning) return;
  compose(['down', '-v']);
}
