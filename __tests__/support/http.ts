import { vi } from "vitest";

import type { FetchLike } from "../../lib/client/exchange.helper";

/** A JSON answer with the given status. */
const json = (
  status: number,
  body: unknown,
  headers: Record<string, string> = {}
): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

/** An RFC 9457 problem answer. */
const problem = (
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {}
): Response =>
  new Response(JSON.stringify({ status, ...body }), {
    status,
    headers: { "content-type": "application/problem+json", ...headers },
  });

/** An answer without a body, e.g. the empty 401 of an expired access token. */
const empty = (
  status: number,
  headers: Record<string, string> = {}
): Response => new Response(null, { status, headers });

/** A fetch double that answers every call with what `answer` returns. */
const fetchReturning = (
  answer: (url: string, init: RequestInit) => Response | Promise<Response>
) => vi.fn<FetchLike>(async (url, init) => answer(url, init));

/** A fetch double that never answers and fails like the platform once its signal aborts. */
const hangingFetch = () =>
  vi.fn<FetchLike>(
    (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () =>
          reject(new DOMException("This operation was aborted", "AbortError"))
        );
      })
  );

/** The init of the n-th call of a fetch double. */
const initOf = (fetch: ReturnType<typeof vi.fn<FetchLike>>, call = 0) =>
  fetch.mock.calls[call]?.[1] as RequestInit & {
    headers: Record<string, string>;
  };

/** A promise with its resolve function, to settle a step from the test. */
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
};

export { deferred, empty, fetchReturning, hangingFetch, initOf, json, problem };
