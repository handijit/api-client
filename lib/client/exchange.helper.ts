import createApiError from "../shared/create-api-error";
import isRecord from "../helpers/is-record.helper";

/** `fetch`, or anything that can stand in for it (Electron's `net.fetch`, a test double). */
type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** One request as it goes on the wire. */
type Outgoing = {
  fetch: FetchLike;
  url: string;
  method: string;
  /** The request's path without its query: what an error names. */
  path: string;
  headers: Record<string, string>;
  body: string | undefined;
  /** `include` for the cookie transport's authorized requests, `omit` for everything else. */
  credentials: RequestCredentials;
  timeoutMs: number;
  signal: AbortSignal | undefined;
};

/** What came back, read to the end but not yet interpreted. */
type Incoming = {
  status: number;
  contentType: string | undefined;
  retryAfter: string | null;
  text: string;
};

// What the platform says about a failed fetch. Node says "fetch failed" and puts the reason
// (ECONNREFUSED, ENOTFOUND) on the cause; a browser says it all in the message.
const reasonOf = (cause: unknown): string | undefined => {
  if (!isRecord(cause) || typeof cause.message !== "string") return undefined;
  const inner = cause.cause;
  return isRecord(inner) && typeof inner.code === "string"
    ? `${cause.message} (${inner.code})`
    : cause.message;
};

/**
 * Sends one request and reads the whole answer, within the time limit and under the caller's
 * signal. It fails with a `timeout`, `aborted` or `network` error and with nothing else; what
 * the answer means is decided by the caller.
 */
const exchange = async (outgoing: Outgoing): Promise<Incoming> => {
  const { method, path, timeoutMs, signal } = outgoing;
  // Taken off the object before it is called: a browser's fetch refuses any `this` but its window.
  const { fetch: sendRequest } = outgoing;
  // A function, so that each call reads the signal anew: it changes while the request runs.
  const isAborted = (): boolean => signal?.aborted === true;
  if (isAborted()) throw createApiError({ kind: "aborted", method, path });

  // One controller per attempt: it is aborted by the timer or by the caller's signal, and the
  // error says which of the two it was.
  const controller = new AbortController();
  let isTimedOut = false;
  const timer = setTimeout(() => {
    isTimedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = (): void => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const response = await sendRequest(outgoing.url, {
      method,
      headers: outgoing.headers,
      body: outgoing.body,
      signal: controller.signal,
      // Cookies travel only when the transport says so; an API answer is never a cached one.
      credentials: outgoing.credentials,
      cache: "no-store",
    });
    // The limit covers the body too: a server that sends headers and then stalls is a timeout.
    const text = await response.text();
    return {
      status: response.status,
      contentType: response.headers.get("content-type") ?? undefined,
      retryAfter: response.headers.get("retry-after"),
      text,
    };
  } catch (cause) {
    if (isTimedOut) {
      throw createApiError({ kind: "timeout", method, path, timeoutMs }, cause);
    }
    if (isAborted()) {
      throw createApiError({ kind: "aborted", method, path }, cause);
    }
    const reason = reasonOf(cause);
    throw createApiError(
      {
        kind: "network",
        method,
        path,
        ...(reason !== undefined && { reason }),
      },
      cause
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
};

export type { FetchLike, Incoming, Outgoing };
export default exchange;
