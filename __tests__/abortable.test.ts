import { afterEach, describe, expect, test, vi } from "vitest";

import { settleUnlessAborted, waitFor } from "../lib/client/abortable.helper";

const abortError = () => new Error("aborted");

describe("waitFor", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test("should resolve after the delay and let go of the signal", async () => {
    vi.useFakeTimers();
    const signal = new AbortController().signal;
    const removed = vi.spyOn(signal, "removeEventListener");
    const waiting = waitFor(100, signal, abortError);
    await vi.advanceTimersByTimeAsync(100);
    await expect(waiting).resolves.toBeUndefined();
    expect(removed).toHaveBeenCalledTimes(1);
  });

  test("should resolve without a signal", async () => {
    vi.useFakeTimers();
    const waiting = waitFor(10, undefined, abortError);
    await vi.advanceTimersByTimeAsync(10);
    await expect(waiting).resolves.toBeUndefined();
  });

  test("should reject at once for an aborted signal and start no timer", async () => {
    vi.useFakeTimers();
    await expect(waitFor(100, AbortSignal.abort(), abortError)).rejects.toThrow(
      "aborted"
    );
    expect(vi.getTimerCount()).toBe(0);
  });

  test("should reject on abort and clear its timer", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const waiting = waitFor(100, controller.signal, abortError);
    controller.abort();
    await expect(waiting).rejects.toThrow("aborted");
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("settleUnlessAborted", () => {
  test("should hand back the promise itself without a signal", () => {
    const promise = Promise.resolve(1);
    expect(settleUnlessAborted(promise, undefined, abortError)).toBe(promise);
  });

  test("should settle as the promise does and let go of the signal", async () => {
    const signal = new AbortController().signal;
    const removed = vi.spyOn(signal, "removeEventListener");
    await expect(
      settleUnlessAborted(Promise.resolve(1), signal, abortError)
    ).resolves.toBe(1);
    await expect(
      settleUnlessAborted(
        Promise.reject(new Error("failed")),
        signal,
        abortError
      )
    ).rejects.toThrow("failed");
    expect(removed).toHaveBeenCalledTimes(2);
  });

  test("should reject at once for an aborted signal and still observe the promise", async () => {
    const failing = Promise.reject(new Error("shared work failed"));
    await expect(
      settleUnlessAborted(failing, AbortSignal.abort(), abortError)
    ).rejects.toThrow("aborted");
  });

  test("should reject on abort while the promise goes on", async () => {
    const controller = new AbortController();
    let finish!: (value: number) => void;
    const work = new Promise<number>((resolve) => {
      finish = resolve;
    });
    const waiting = settleUnlessAborted(work, controller.signal, abortError);
    controller.abort();
    await expect(waiting).rejects.toThrow("aborted");
    finish(2);
    await expect(work).resolves.toBe(2);
  });
});
