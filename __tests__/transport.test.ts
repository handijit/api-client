import { describe, expect, test, vi } from "vitest";
import type { ZodType } from "zod";
import { z } from "zod";

import type { ApiTransport } from "../lib/client/client-options.helper";
import createApiClient from "../lib/client/create-api-client";
import type { FetchLike } from "../lib/client/exchange.helper";
import {
  deferred,
  empty,
  fetchReturning,
  initOf,
  json,
  problem,
} from "./support/http";

const BASE_URL = "https://api.example.com";
const okSchema = z.object({ ok: z.literal(true) });

const clientWith = (fetch: FetchLike, transport: ApiTransport) =>
  createApiClient({ baseUrl: BASE_URL, fetch, transport });

/** A server that accepts exactly one bearer token and refuses every other with an empty 401. */
const serverAccepting = (token: () => string) =>
  fetchReturning((_url, init) =>
    (init.headers as Record<string, string>).Authorization ===
    `Bearer ${token()}`
      ? json(200, { ok: true })
      : empty(401)
  );

describe("cookie transport", () => {
  test("should send cookies and no Authorization header", async () => {
    const fetch = fetchReturning(() => json(200, { ok: true }));
    await clientWith(fetch, { type: "cookie" }).request({
      method: "GET",
      path: "/me",
      schema: okSchema,
    });
    expect(initOf(fetch).credentials).toBe("include");
    expect(initOf(fetch).headers).not.toHaveProperty("Authorization");
  });

  test("should send a request marked auth: false without cookies", async () => {
    const fetch = fetchReturning(() => empty(204));
    await clientWith(fetch, { type: "cookie" }).request({
      method: "GET",
      path: "/public",
      auth: false,
    });
    expect(initOf(fetch).credentials).toBe("omit");
  });

  test("should read only a real true as auth", async () => {
    const fetch = fetchReturning(() => empty(204));
    await clientWith(fetch, { type: "cookie" }).request({
      method: "GET",
      path: "/public",
      auth: "yes" as unknown as boolean,
    });
    expect(initOf(fetch).credentials).toBe("omit");
  });

  test("should throw a 401 as it is without a refresh hook", async () => {
    const fetch = fetchReturning(() => empty(401));
    await expect(
      clientWith(fetch, { type: "cookie" }).request({
        method: "GET",
        path: "/me",
      })
    ).rejects.toMatchObject({ kind: "unexpected-response", status: 401 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("should refresh once on a 401 and send the request again", async () => {
    let isSessionValid = false;
    const fetch = fetchReturning(() =>
      isSessionValid ? json(200, { ok: true }) : empty(401)
    );
    const refresh = vi.fn(async () => {
      isSessionValid = true;
      return true;
    });
    await expect(
      clientWith(fetch, { type: "cookie", refresh }).request({
        method: "GET",
        path: "/me",
        schema: okSchema,
      })
    ).resolves.toEqual({ ok: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(initOf(fetch, 1).credentials).toBe("include");
  });

  test("should throw the 401 when the refresh says the session is over", async () => {
    const fetch = fetchReturning(() => problem(401, { code: "INVALID_TOKEN" }));
    const refresh = vi.fn(() => false);
    await expect(
      clientWith(fetch, { type: "cookie", refresh }).request({
        method: "GET",
        path: "/me",
      })
    ).rejects.toMatchObject({ kind: "problem", code: "INVALID_TOKEN" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("should take a second 401 as the answer", async () => {
    const fetch = fetchReturning(() => empty(401));
    const refresh = vi.fn(() => true);
    await expect(
      clientWith(fetch, { type: "cookie", refresh }).request({
        method: "GET",
        path: "/me",
      })
    ).rejects.toMatchObject({ status: 401 });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test("should read a refresh answer that is not true as false", async () => {
    const fetch = fetchReturning(() => empty(401));
    const refresh = vi.fn(() => "yes" as unknown as boolean);
    await expect(
      clientWith(fetch, { type: "cookie", refresh }).request({
        method: "GET",
        path: "/me",
      })
    ).rejects.toMatchObject({ status: 401 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("bearer transport", () => {
  test("should send the access token and no cookies", async () => {
    const fetch = serverAccepting(() => "token-1");
    await clientWith(fetch, {
      type: "bearer",
      getAccessToken: async () => "token-1",
    }).request({ method: "GET", path: "/me" });
    expect(initOf(fetch).headers.Authorization).toBe("Bearer token-1");
    expect(initOf(fetch).credentials).toBe("omit");
  });

  test("should not send the token on a request marked auth: false", async () => {
    const getAccessToken = vi.fn(() => "token-1");
    const fetch = fetchReturning(() => empty(204));
    await clientWith(fetch, { type: "bearer", getAccessToken }).request({
      method: "GET",
      path: "/public",
      auth: false,
    });
    expect(initOf(fetch).headers).not.toHaveProperty("Authorization");
    expect(getAccessToken).not.toHaveBeenCalled();
  });

  test.each([
    ["undefined", undefined],
    ["an empty string", ""],
    ["a number", 42],
  ])("should renew first when the token is %s", async (_label, missing) => {
    let token: unknown = missing;
    const fetch = serverAccepting(() => "fresh");
    const refresh = vi.fn(async () => {
      token = "fresh";
      return true;
    });
    await clientWith(fetch, {
      type: "bearer",
      getAccessToken: () => token as string,
      refresh,
    }).request({ method: "GET", path: "/me" });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(initOf(fetch).headers.Authorization).toBe("Bearer fresh");
  });

  test("should send without a token when there is none and no refresh hook", async () => {
    const fetch = fetchReturning(() => empty(204));
    await clientWith(fetch, {
      type: "bearer",
      getAccessToken: () => undefined,
    }).request({ method: "GET", path: "/me" });
    expect(initOf(fetch).headers).not.toHaveProperty("Authorization");
  });

  test("should not renew twice when the first renewal brought no token", async () => {
    const fetch = fetchReturning(() => empty(401));
    const refresh = vi.fn(() => true);
    await expect(
      clientWith(fetch, {
        type: "bearer",
        getAccessToken: () => undefined,
        refresh,
      }).request({ method: "GET", path: "/me" })
    ).rejects.toMatchObject({ status: 401 });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("should send without a token when the first renewal fails", async () => {
    const fetch = fetchReturning(() => empty(204));
    const refresh = vi.fn(() => false);
    await clientWith(fetch, {
      type: "bearer",
      getAccessToken: () => undefined,
      refresh,
    }).request({ method: "GET", path: "/public-or-not" });
    expect(initOf(fetch).headers).not.toHaveProperty("Authorization");
  });

  test.each([
    ["an empty 401", () => empty(401)],
    ["a 401 problem", () => problem(401, { code: "INVALID_TOKEN" })],
  ])(
    "should renew on %s and send again with the new token",
    async (_label, refusal) => {
      let token = "old";
      const fetch = fetchReturning((_url, init) =>
        (init.headers as Record<string, string>).Authorization === "Bearer new"
          ? json(200, { ok: true })
          : refusal()
      );
      const refresh = vi.fn(async () => {
        token = "new";
        return true;
      });
      await expect(
        clientWith(fetch, {
          type: "bearer",
          getAccessToken: () => token,
          refresh,
        }).request({
          method: "POST",
          path: "/orders",
          body: {},
          schema: okSchema,
        })
      ).resolves.toEqual({ ok: true });
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(initOf(fetch, 1).headers.Authorization).toBe("Bearer new");
    }
  );

  test("should share one refresh among concurrent 401s and send each again once", async () => {
    let token = "old";
    const fetch = serverAccepting(() => "new");
    const refreshed = deferred<boolean>();
    const refresh = vi.fn(async () => {
      const isRenewed = await refreshed.promise;
      token = "new";
      return isRenewed;
    });
    const client = clientWith(fetch, {
      type: "bearer",
      getAccessToken: () => token,
      refresh,
    });

    const results = Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        client.request({ method: "GET", path: `/items/${i}`, schema: okSchema })
      )
    );
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    refreshed.resolve(true);

    await expect(results).resolves.toEqual(Array(5).fill({ ok: true }));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(10);
  });

  test("should not refresh again for a 401 that arrives after another request renewed", async () => {
    let token = "old";
    const lateRefusal = deferred<Response>();
    let call = 0;
    const fetch = vi.fn<FetchLike>(async (_url, init) => {
      call++;
      const auth = (init.headers as Record<string, string>).Authorization;
      if (auth === "Bearer new") return json(200, { ok: true });
      // The second request's 401 is held back until the first one has renewed.
      return call === 2 ? lateRefusal.promise : empty(401);
    });
    const refresh = vi.fn(async () => {
      token = "new";
      return true;
    });
    const client = clientWith(fetch, {
      type: "bearer",
      getAccessToken: () => token,
      refresh,
    });

    const first = client.request({
      method: "GET",
      path: "/a",
      schema: okSchema,
    });
    const second = client.request({
      method: "GET",
      path: "/b",
      schema: okSchema,
    });
    await expect(first).resolves.toEqual({ ok: true });
    lateRefusal.resolve(empty(401));
    await expect(second).resolves.toEqual({ ok: true });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  test("should not refresh again for a cookie 401 that arrives after another renewal", async () => {
    let isSessionValid = false;
    const lateRefusal = deferred<Response>();
    let call = 0;
    const fetch = vi.fn<FetchLike>(async () => {
      call++;
      if (isSessionValid && call > 2) return json(200, { ok: true });
      return call === 2 ? lateRefusal.promise : empty(401);
    });
    const refresh = vi.fn(async () => {
      isSessionValid = true;
      return true;
    });
    const client = clientWith(fetch, { type: "cookie", refresh });

    const first = client.request({
      method: "GET",
      path: "/a",
      schema: okSchema,
    });
    const second = client.request({
      method: "GET",
      path: "/b",
      schema: okSchema,
    });
    await expect(first).resolves.toEqual({ ok: true });
    lateRefusal.resolve(empty(401));
    await expect(second).resolves.toEqual({ ok: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  test("should use a token the caller put in place meanwhile without refreshing", async () => {
    const tokens = ["old", "new"];
    const getAccessToken = vi.fn(() => tokens.shift() ?? "new");
    const fetch = serverAccepting(() => "new");
    const refresh = vi.fn(() => true);
    await clientWith(fetch, {
      type: "bearer",
      getAccessToken,
      refresh,
    }).request({
      method: "GET",
      path: "/me",
    });
    expect(refresh).not.toHaveBeenCalled();
    expect(initOf(fetch, 1).headers.Authorization).toBe("Bearer new");
  });

  test("should start a new refresh once the previous one has settled", async () => {
    let token = "a";
    let generation = 0;
    const fetch = serverAccepting(() => `valid-${generation}`);
    const refresh = vi.fn(async () => {
      token = `valid-${generation}`;
      return true;
    });
    const client = clientWith(fetch, {
      type: "bearer",
      getAccessToken: () => token,
      refresh,
    });
    await client.request({ method: "GET", path: "/x" });
    generation++;
    await client.request({ method: "GET", path: "/x" });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  test("should pass an error of the refresh hook on", async () => {
    const fetch = fetchReturning(() => empty(401));
    const failure = new Error("storage locked");
    const refresh = vi.fn(async () => {
      throw failure;
    });
    const controller = new AbortController();
    await expect(
      clientWith(fetch, {
        type: "bearer",
        getAccessToken: () => "t",
        refresh,
      }).request({ method: "GET", path: "/me" }, { signal: controller.signal })
    ).rejects.toBe(failure);
  });

  test("should pass an error of the token provider on", async () => {
    const fetch = fetchReturning(() => empty(204));
    const failure = new Error("keychain");
    await expect(
      clientWith(fetch, {
        type: "bearer",
        getAccessToken: () => {
          throw failure;
        },
      }).request({ method: "GET", path: "/me" })
    ).rejects.toBe(failure);
    expect(fetch).not.toHaveBeenCalled();
  });

  test("should throw an answer other than 401 as it is", async () => {
    const fetch = fetchReturning(() => problem(403, { code: "FORBIDDEN" }));
    const refresh = vi.fn(() => true);
    await expect(
      clientWith(fetch, {
        type: "bearer",
        getAccessToken: () => "t",
        refresh,
      }).request({
        method: "GET",
        path: "/admin",
      })
    ).rejects.toMatchObject({ status: 403 });
    expect(refresh).not.toHaveBeenCalled();
  });

  test("should let an error of the schema's own code through on an authorized request", async () => {
    const fetch = fetchReturning(() => json(200, {}));
    const schema = {
      safeParse: () => {
        throw new Error("schema bug");
      },
    } as unknown as ZodType;
    await expect(
      clientWith(fetch, { type: "bearer", getAccessToken: () => "t" }).request({
        method: "GET",
        path: "/x",
        schema,
      })
    ).rejects.toThrow("schema bug");
  });
});

describe("cancellation around a refresh", () => {
  test("should not start a refresh for a call cancelled before its 401 was read", async () => {
    const controller = new AbortController();
    const fetch = fetchReturning(() => {
      controller.abort();
      return empty(401);
    });
    const refresh = vi.fn(() => true);
    await expect(
      clientWith(fetch, {
        type: "bearer",
        getAccessToken: () => "t",
        refresh,
      }).request({ method: "GET", path: "/me" }, { signal: controller.signal })
    ).rejects.toMatchObject({ kind: "aborted" });
    expect(refresh).not.toHaveBeenCalled();
  });

  test("should let one caller stop waiting for a shared refresh while the others go on", async () => {
    let token = "old";
    const fetch = serverAccepting(() => "new");
    const refreshed = deferred<boolean>();
    const refresh = vi.fn(async () => {
      const isRenewed = await refreshed.promise;
      token = "new";
      return isRenewed;
    });
    const client = clientWith(fetch, {
      type: "bearer",
      getAccessToken: () => token,
      refresh,
    });
    const controller = new AbortController();

    const cancelled = client
      .request({ method: "GET", path: "/a" }, { signal: controller.signal })
      .catch((caught: unknown) => caught);
    const patient = client.request({
      method: "GET",
      path: "/b",
      schema: okSchema,
    });
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));

    controller.abort();
    await expect(cancelled).resolves.toMatchObject({
      kind: "aborted",
      path: "/a",
    });
    refreshed.resolve(true);
    await expect(patient).resolves.toEqual({ ok: true });
  });
});
