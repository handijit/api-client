/**
 * Waits for a time, or rejects with `abortError()` as soon as the signal aborts. The timer is
 * cleared either way: a client leaves nothing running behind an aborted request.
 */
const waitFor = (
  delayMs: number,
  signal: AbortSignal | undefined,
  abortError: () => Error
): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(abortError());
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, delayMs);
    signal?.addEventListener("abort", onAbort, { once: true });
  });

/**
 * Settles as the promise does, or rejects with `abortError()` as soon as the signal aborts. The
 * promise itself goes on: it is work shared with other requests, which one caller cannot cancel.
 */
const settleUnlessAborted = <T>(
  promise: Promise<T>,
  signal: AbortSignal | undefined,
  abortError: () => Error
): Promise<T> => {
  if (signal === undefined) return promise;
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(abortError());
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
    // Attached even when already aborted, so the shared promise never rejects unobserved.
    void promise
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", onAbort));
  });
};

export { settleUnlessAborted, waitFor };
