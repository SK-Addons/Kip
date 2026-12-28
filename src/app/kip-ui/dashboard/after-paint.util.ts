/**
 * Runs an action once the browser has drawn what has just changed.
 * @param action What to run.
 * @param delayMs How long to wait after that frame.
 * @returns Cancels it.
 * @example effect(onCleanup => { this.page(); onCleanup(afterPaint(() => this.load())); });
 */
export function afterPaint(action: () => void, delayMs = 0): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const frame = requestAnimationFrame(() => {
    timer = setTimeout(action, delayMs);
  });
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
  };
}
