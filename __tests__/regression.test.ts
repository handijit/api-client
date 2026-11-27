import { describe, expect, test, vi } from "vitest";

import createApiClient from "../lib/client/create-api-client";
import isApiError from "../lib/errors/is-api-error";
import { API_ERROR_NAME } from "../lib/shared/api-error.constants";
import { empty, json } from "./support/http";

const BASE_URL = "https://api.example.com";

// Bugs found while porting @handijit/core 1.1.0; each test fails on that version's code.
describe("1.0.0", () => {
  test("a time limit beyond what a timer can hold timed every request out at once", async () => {
    // Node and browsers fire a delay above 2^31 - 1 ms after 1 ms; the limit must fall back.
    const fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) =>
          setTimeout(() => resolve(json(200, {})), 20)
        )
    );
    const client = createApiClient({
      baseUrl: BASE_URL,
      fetch,
      timeoutMs: 2 ** 31,
    });
    await expect(
      client.request({ method: "POST", path: "/x" })
    ).resolves.toBeUndefined();
    await expect(
      client.request({ method: "POST", path: "/x" }, { timeoutMs: 2 ** 32 })
    ).resolves.toBeUndefined();
  });

  test("a GET with a body was reported as a network failure and sent again", async () => {
    const fetch = vi.fn(async () => empty(204));
    const client = createApiClient({ baseUrl: BASE_URL, fetch });
    await expect(
      client.request({ method: "GET", path: "/x", body: { a: 1 } })
    ).rejects.toThrow(new TypeError("request: a GET has no body (/x)"));
    expect(fetch).not.toHaveBeenCalled();
  });

  test("a base URL ending in a bare question mark was accepted and swallowed every path", () => {
    expect(() =>
      createApiClient({ baseUrl: "https://api.example.com/?", fetch: vi.fn() })
    ).toThrow(TypeError);
  });

  test("a timeout error with a NaN limit passed isApiError but did not survive JSON", () => {
    const plain = {
      name: API_ERROR_NAME,
      message: "m",
      kind: "timeout",
      method: "GET",
      path: "/x",
      timeoutMs: Number.NaN,
    };
    expect(isApiError(plain)).toBe(false);
  });
});
