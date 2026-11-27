import { describe, expect, test, vi } from "vitest";

import createApiClient from "../lib/client/create-api-client";
import { json } from "./support/http";

describe("in a browser page behind a same-origin BFF", () => {
  test("should call the page's fetch without a receiver and send the cookies", async () => {
    expect(typeof window).toBe("object");
    // A browser's fetch throws "Illegal invocation" when called on anything but its window.
    const fetch = vi.fn(function (this: unknown) {
      if (this !== undefined && this !== globalThis)
        throw new TypeError("Illegal invocation");
      return Promise.resolve(json(200, { name: "Ada" }));
    });
    vi.stubGlobal("fetch", fetch);

    const client = createApiClient({
      baseUrl: "/bff",
      transport: { type: "cookie" },
    });
    await expect(
      client.request({ method: "GET", path: "/me" })
    ).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledWith(
      "/bff/me",
      expect.objectContaining({ credentials: "include", cache: "no-store" })
    );
    const init = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(init[1].headers).not.toHaveProperty("Authorization");
  });
});
