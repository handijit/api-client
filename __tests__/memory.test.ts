import { afterEach, describe, expect, test, vi } from "vitest";

import createApiClient from "../lib/client/create-api-client";
import { empty, fetchReturning, json } from "./support/http";

const BASE_URL = "https://api.example.com";

describe("bounded resources", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test("should leave no listener on a long-lived signal and no timer after 1 000 requests", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const added = vi.spyOn(controller.signal, "addEventListener");
    const removed = vi.spyOn(controller.signal, "removeEventListener");
    let token = "old";
    const fetch = fetchReturning((_url, init) =>
      (init.headers as Record<string, string>).Authorization ===
        `Bearer ${token}` && token === "new"
        ? json(200, { ok: true })
        : empty(401)
    );
    const client = createApiClient({
      baseUrl: BASE_URL,
      fetch,
      transport: {
        type: "bearer",
        getAccessToken: () => token,
        refresh: async () => {
          token = "new";
          return true;
        },
      },
    });

    for (let i = 0; i < 1_000; i++) {
      await client.request(
        { method: "GET", path: `/items/${i}` },
        { signal: controller.signal }
      );
    }
    expect(added.mock.calls.length).toBe(removed.mock.calls.length);
    expect(vi.getTimerCount()).toBe(0);
  });
});
