import { afterEach, describe, expect, test, vi } from "vitest";
import type { ZodType } from "zod";
import { z } from "zod";

import createApiClient from "../lib/client/create-api-client";
import type { ApiClientOptions } from "../lib/client/client-options.helper";
import {
  empty,
  fetchReturning,
  hangingFetch,
  initOf,
  json,
  problem,
} from "./support/http";

const BASE_URL = "https://api.example.com";
const userSchema = z.object({ id: z.number(), name: z.string() });

const clientWith = (
  fetch: ApiClientOptions["fetch"],
  options: Partial<ApiClientOptions> = {}
) => createApiClient({ baseUrl: BASE_URL, fetch, ...options });

// A schema whose own code fails: the consumer's error must come out as it is.
const throwingSchema = {
  safeParse: () => {
    throw new Error("schema bug");
  },
} as unknown as ZodType;

describe("createApiClient options", () => {
  const ok = fetchReturning(() => json(200, {}));

  test.each([
    ["undefined", undefined],
    ["null", null],
    ["a string", "https://api.example.com"],
  ])("should refuse %s as the options", (_label, options) => {
    expect(() =>
      createApiClient(options as unknown as ApiClientOptions)
    ).toThrow(/createApiClient: expected an options object with baseUrl/);
  });

  test.each([
    ["missing", undefined],
    ["a number", 5],
    ["a relative path without a slash", "api"],
    ["another protocol", "ftp://api.example.com"],
    ["a query", "https://api.example.com/?a=1"],
    ["a bare question mark", "https://api.example.com?"],
    ["a fragment", "https://api.example.com/#x"],
    ["a user name", "https://user@api.example.com"],
    ["a password", "https://:secret@api.example.com"],
    ["a protocol-relative URL", "//api.example.com"],
    ["a path that turns into another origin", "/\\api.example.com"],
  ])("should refuse %s as the base URL", (_label, baseUrl) => {
    expect(() =>
      createApiClient({ baseUrl, fetch: ok } as unknown as ApiClientOptions)
    ).toThrow(/options\.baseUrl must be an absolute http\(s\) URL/);
  });

  test("should not echo a refused base URL, which may hold a secret", () => {
    expect(() =>
      createApiClient({ baseUrl: "https://:secret@x.dev", fetch: ok })
    ).toThrow(/received a string that is not one$/);
    expect(() =>
      createApiClient({ baseUrl: 5, fetch: ok } as unknown as ApiClientOptions)
    ).toThrow(/received number$/);
  });

  test.each([
    ["https://api.example.com", "https://api.example.com/users"],
    ["https://api.example.com/", "https://api.example.com/users"],
    ["http://localhost:8080/api//", "http://localhost:8080/api/users"],
    ["/api", "/api/users"],
    ["/api/", "/api/users"],
    ["/", "/users"],
  ])("should join the base URL %s and a path", async (baseUrl, expected) => {
    const fetch = fetchReturning(() => empty(204));
    await createApiClient({ baseUrl, fetch }).request({
      method: "GET",
      path: "/users",
    });
    expect(fetch.mock.calls[0]?.[0]).toBe(expected);
  });

  test("should refuse a fetch that is not a function", () => {
    expect(() =>
      createApiClient({
        baseUrl: BASE_URL,
        fetch: "fetch",
      } as unknown as ApiClientOptions)
    ).toThrow(
      "createApiClient: options.fetch must be a function, received string"
    );
  });

  test("should use the global fetch by default", async () => {
    const fetch = fetchReturning(() => empty(204));
    vi.stubGlobal("fetch", fetch);
    await createApiClient({ baseUrl: BASE_URL }).request({
      method: "GET",
      path: "/x",
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("should say so when the platform has no fetch", () => {
    vi.stubGlobal("fetch", undefined);
    expect(() => createApiClient({ baseUrl: BASE_URL })).toThrow(
      "createApiClient: this platform has no global fetch; pass options.fetch"
    );
  });

  test("should send the user agent", async () => {
    const fetch = fetchReturning(() => empty(204));
    await clientWith(fetch, {
      userAgent: "my-app/1.0.0 (macos; arm64)",
    }).request({ method: "GET", path: "/x" });
    expect(initOf(fetch).headers["User-Agent"]).toBe(
      "my-app/1.0.0 (macos; arm64)"
    );
  });

  test.each([
    [
      "a line break",
      "my-app\r\nX-Evil: 1",
      /received a string that is not one/,
    ],
    ["an empty string", "", /received a string that is not one/],
    ["a number", 5, /received number/],
  ])("should refuse %s as the user agent", (_label, userAgent, message) => {
    expect(() =>
      clientWith(ok, { userAgent } as unknown as ApiClientOptions)
    ).toThrow(message);
  });

  test.each([
    ["a string", "cookie", /received string$/],
    [
      "an unknown type",
      { type: "basic" },
      /received an object without either type$/,
    ],
  ])("should refuse %s as the transport", (_label, transport, message) => {
    expect(() =>
      clientWith(ok, { transport } as unknown as ApiClientOptions)
    ).toThrow(message);
  });

  test("should refuse a refresh hook that is not a function", () => {
    expect(() =>
      clientWith(ok, {
        transport: { type: "cookie", refresh: true },
      } as unknown as ApiClientOptions)
    ).toThrow(
      "createApiClient: options.transport.refresh must be a function, received boolean"
    );
  });

  test("should require a token provider for a bearer transport", () => {
    expect(() =>
      clientWith(ok, {
        transport: { type: "bearer" },
      } as unknown as ApiClientOptions)
    ).toThrow(
      "createApiClient: options.transport.getAccessToken is required for a bearer transport"
    );
    expect(() =>
      clientWith(ok, {
        transport: { type: "bearer", getAccessToken: "token" },
      } as unknown as ApiClientOptions)
    ).toThrow(
      "createApiClient: options.transport.getAccessToken must be a function, received string"
    );
  });
});

describe("request validation", () => {
  const fetch = fetchReturning(() => empty(204));
  const client = clientWith(fetch);
  type AnyRequest = Parameters<typeof client.request>[0];

  test.each([
    [
      "no request",
      undefined,
      "request: expected a request object, received undefined",
    ],
    ["an array", [], "request: expected a request object, received array"],
    [
      "an unknown method",
      { method: "HEAD", path: "/x" },
      'request: method must be one of GET, POST, PUT, PATCH, DELETE, received "HEAD"',
    ],
    [
      "a method that is not text",
      { method: 1, path: "/x" },
      "request: method must be one of GET, POST, PUT, PATCH, DELETE, received number",
    ],
    [
      "a path without a slash",
      { method: "GET", path: "x" },
      'request: path must start with a single "/" and hold no query, received "x"',
    ],
    [
      "a path with a query",
      { method: "GET", path: "/x?a=1" },
      'request: path must start with a single "/" and hold no query, received "/x?a=1"',
    ],
    [
      "a protocol-relative path",
      { method: "GET", path: "//evil.example/x" },
      'request: path must start with a single "/" and hold no query, received "//evil.example/x"',
    ],
    [
      "a backslash path",
      { method: "GET", path: "/\\evil.example" },
      'request: path must start with a single "/" and hold no query, received "/\\\\evil.example"',
    ],
    [
      "a path that is not text",
      { method: "GET", path: null },
      'request: path must start with a single "/" and hold no query, received null',
    ],
    [
      "a query that is not an object",
      { method: "GET", path: "/x", query: "a=1" },
      "request: query must be an object of parameters, received string",
    ],
    [
      "auth without a transport",
      { method: "GET", path: "/x", auth: true },
      "request: auth needs a transport; pass options.transport to createApiClient (/x)",
    ],
  ])("should reject %s with a TypeError", async (_label, request, message) => {
    await expect(
      client.request(request as unknown as AnyRequest)
    ).rejects.toThrow(new TypeError(message));
    expect(fetch).not.toHaveBeenCalled();
  });

  test("should reject a body that JSON cannot hold", async () => {
    await expect(
      client.request({ method: "POST", path: "/x", body: { size: 1n } })
    ).rejects.toThrow(TypeError);
  });
});

describe("request on the wire", () => {
  test("should send a GET with the query and no body", async () => {
    const fetch = fetchReturning(() => empty(204));
    await clientWith(fetch).request({
      method: "GET",
      path: "/search",
      query: { q: "a b", page: 2, exact: false, sort: undefined },
    });
    expect(fetch.mock.calls[0]?.[0]).toBe(
      `${BASE_URL}/search?q=a+b&page=2&exact=false`
    );
    expect(initOf(fetch)).toMatchObject({
      method: "GET",
      body: undefined,
      credentials: "omit",
      cache: "no-store",
      headers: { Accept: "application/json, application/problem+json" },
    });
    expect(initOf(fetch).headers).not.toHaveProperty("Content-Type");
    expect(initOf(fetch).headers).not.toHaveProperty("Authorization");
    expect(initOf(fetch).headers).not.toHaveProperty("User-Agent");
  });

  test("should leave out the question mark when no parameter is left", async () => {
    const fetch = fetchReturning(() => empty(204));
    await clientWith(fetch).request({
      method: "GET",
      path: "/x",
      query: { a: undefined },
    });
    expect(fetch.mock.calls[0]?.[0]).toBe(`${BASE_URL}/x`);
  });

  test("should send a JSON body", async () => {
    const fetch = fetchReturning(() => empty(204));
    await clientWith(fetch).request({
      method: "PUT",
      path: "/users/1",
      body: { name: "Ada" },
    });
    expect(initOf(fetch)).toMatchObject({
      method: "PUT",
      body: '{"name":"Ada"}',
      headers: { "Content-Type": "application/json" },
    });
  });
});

describe("custom headers", () => {
  const send = async (
    options: Partial<ApiClientOptions>,
    request: Partial<
      Parameters<ReturnType<typeof createApiClient>["request"]>[0]
    > = {},
    headers?: Record<string, string | undefined>
  ) => {
    const fetch = fetchReturning(() => empty(204));
    await clientWith(fetch, options).request(
      { method: "POST", path: "/orders", body: {}, ...request },
      { headers }
    );
    return initOf(fetch).headers;
  };

  test("should send the client's headers and the call's on top of the defaults", async () => {
    expect(
      await send(
        { headers: { "Accept-Language": "tr", "X-Tenant": "beta" } },
        {},
        { "Idempotency-Key": "k-1", "X-Tenant": "beta-2" }
      )
    ).toEqual({
      Accept: "application/json, application/problem+json",
      "Content-Type": "application/json",
      "Accept-Language": "tr",
      "X-Tenant": "beta-2",
      "Idempotency-Key": "k-1",
    });
  });

  test("should let a header of another case replace a default, not join it", async () => {
    const headers = await send(
      { userAgent: "a/1", headers: { "user-agent": "b/2" } },
      {},
      { accept: "text/csv" }
    );
    expect(headers).toEqual({
      accept: "text/csv",
      "Content-Type": "application/json",
      "user-agent": "b/2",
    });
  });

  test("should leave out an undefined header", async () => {
    expect(
      await send(
        {},
        { method: "GET", body: undefined },
        { "Idempotency-Key": undefined }
      )
    ).toEqual({ Accept: "application/json, application/problem+json" });
  });

  test("should send the same headers on every attempt", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    let calls = 0;
    const fetch = fetchReturning(() => {
      calls++;
      if (calls === 1) throw new TypeError("fetch failed");
      return empty(204);
    });
    vi.useFakeTimers();
    const pending = clientWith(fetch).request(
      { method: "GET", path: "/x" },
      { headers: { "X-Request-Id": "r-1" } }
    );
    await vi.runAllTimersAsync();
    await pending;
    expect(initOf(fetch, 0).headers["X-Request-Id"]).toBe("r-1");
    expect(initOf(fetch, 1).headers["X-Request-Id"]).toBe("r-1");
  });

  test("should send the token and the call's headers together", async () => {
    const headers = await send(
      { transport: { type: "bearer", getAccessToken: () => "t-1" } },
      {},
      { "Idempotency-Key": "k-1" }
    );
    expect(headers).toMatchObject({
      Authorization: "Bearer t-1",
      "Idempotency-Key": "k-1",
    });
  });

  test("should let an anonymous call carry its own Authorization", async () => {
    expect(
      await send(
        { transport: { type: "bearer", getAccessToken: () => "t-1" } },
        { auth: false },
        { Authorization: "Basic dTpw" }
      )
    ).toMatchObject({ Authorization: "Basic dTpw" });
    expect(await send({}, {}, { Cookie: "a=1" })).toMatchObject({
      Cookie: "a=1",
    });
  });

  test.each([
    [
      "the call's Authorization beside a bearer transport",
      { transport: { type: "bearer", getAccessToken: () => "t-1" } },
      { authorization: "Bearer other" },
      "request: authorization is set by the transport; send it only with auth: false (/orders)",
    ],
    [
      "the client's Cookie beside a cookie transport",
      { transport: { type: "cookie" }, headers: { Cookie: "a=1" } },
      undefined,
      "request: Cookie is set by the transport; send it only with auth: false (/orders)",
    ],
  ] as const)("should refuse %s", async (_label, options, headers, message) => {
    const fetch = fetchReturning(() => empty(204));
    await expect(
      clientWith(fetch, options as Partial<ApiClientOptions>).request(
        { method: "POST", path: "/orders" },
        { headers }
      )
    ).rejects.toThrow(new TypeError(message));
    expect(fetch).not.toHaveBeenCalled();
  });

  test("should refuse wrong headers of a call as a rejection and of a client at once", async () => {
    const fetch = fetchReturning(() => empty(204));
    await expect(
      clientWith(fetch).request(
        { method: "GET", path: "/x" },
        { headers: { "X-A": "1\n" } }
      )
    ).rejects.toThrow(
      new TypeError(
        "request: options.headers: the value of X-A must be a header value in printable ASCII, received a string that is not one"
      )
    );
    expect(() =>
      clientWith(fetch, {
        headers: "X-A: 1",
      } as unknown as Partial<ApiClientOptions>)
    ).toThrow(
      new TypeError(
        "createApiClient: options.headers must be an object of header values, received string"
      )
    );
  });
});

describe("answers", () => {
  test("should resolve with the validated body and drop unknown fields", async () => {
    const fetch = fetchReturning(() =>
      json(200, { id: 1, name: "Ada", extra: true })
    );
    await expect(
      clientWith(fetch).request({
        method: "GET",
        path: "/me",
        schema: userSchema,
      })
    ).resolves.toEqual({ id: 1, name: "Ada" });
  });

  test("should accept every JSON media type", async () => {
    const fetch = fetchReturning(
      () =>
        new Response('{"id":1,"name":"Ada"}', {
          headers: {
            "content-type": "application/vnd.api+json; charset=utf-8",
          },
        })
    );
    await expect(
      clientWith(fetch).request({
        method: "GET",
        path: "/me",
        schema: userSchema,
      })
    ).resolves.toEqual({ id: 1, name: "Ada" });
  });

  test("should resolve with nothing and not read the body without a schema", async () => {
    const response = json(200, { ignored: true });
    const text = vi.spyOn(response, "text");
    const fetch = fetchReturning(() => response);
    await expect(
      clientWith(fetch).request({ method: "POST", path: "/x" })
    ).resolves.toBeUndefined();
    // Read to the end within the limit, but not interpreted.
    expect(text).toHaveBeenCalledTimes(1);
  });

  test("should reject a success of the wrong shape as a contract error", async () => {
    const fetch = fetchReturning(() => json(200, { id: "1" }));
    const error = await clientWith(fetch)
      .request({ method: "GET", path: "/me", schema: userSchema })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      name: "HandijitApiError",
      kind: "contract",
      method: "GET",
      path: "/me",
      status: 200,
      issues: [
        { path: "id", message: expect.stringContaining("number") },
        { path: "name", message: expect.stringContaining("string") },
      ],
    });
  });

  test("should name at most ten issues and the body itself as an empty path", async () => {
    const wide = z.object(
      Object.fromEntries(
        Array.from({ length: 12 }, (_, i) => [`f${i}`, z.string()])
      )
    );
    const fetch = fetchReturning(() => json(200, {}));
    await expect(
      clientWith(fetch).request({ method: "GET", path: "/x", schema: wide })
    ).rejects.toMatchObject({ issues: { length: 10 } });

    const list = fetchReturning(() => json(200, "text"));
    await expect(
      clientWith(list).request({
        method: "GET",
        path: "/x",
        schema: z.array(z.number()),
      })
    ).rejects.toMatchObject({ issues: [{ path: "" }] });
  });

  test.each([
    [
      "no JSON media type",
      () => new Response("{}", { headers: { "content-type": "text/plain" } }),
      "text/plain",
    ],
    ["no content type", () => empty(204), undefined],
    [
      "broken JSON",
      () =>
        new Response("{", { headers: { "content-type": "application/json" } }),
      "application/json",
    ],
  ])(
    "should reject a success with %s as unexpected",
    async (_label, answer, contentType) => {
      const fetch = fetchReturning(answer);
      const error = await clientWith(fetch)
        .request({ method: "GET", path: "/me", schema: userSchema })
        .catch((caught: unknown) => caught);
      expect(error).toMatchObject({
        kind: "unexpected-response",
        status: expect.any(Number),
      });
      expect((error as { contentType?: string }).contentType).toBe(contentType);
    }
  );

  test("should read a problem body", async () => {
    const fetch = fetchReturning(() =>
      problem(
        422,
        {
          type: "about:blank",
          title: "Unprocessable",
          detail: "Check the name.",
          instance: "/users",
          code: "VALIDATION_ERROR",
          fields: ["name", 5, "email"],
          limit: 3,
        },
        { "retry-after": "30" }
      )
    );
    const error = await clientWith(fetch)
      .request({ method: "POST", path: "/users", body: {} })
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({
      kind: "problem",
      status: 422,
      code: "VALIDATION_ERROR",
      title: "Unprocessable",
      detail: "Check the name.",
      fields: ["name", "email"],
      extensions: { limit: 3 },
      retryAfterSeconds: 30,
      message: "POST /users was refused with 422 VALIDATION_ERROR",
    });
  });

  test("should leave out problem members of the wrong type", async () => {
    const fetch = fetchReturning(() =>
      problem(404, { code: 7, title: null, fields: "name" })
    );
    const error = (await clientWith(fetch)
      .request({ method: "GET", path: "/x" })
      .catch((caught: unknown) => caught)) as Record<string, unknown>;
    expect(error).toMatchObject({
      kind: "problem",
      fields: [],
      extensions: {},
    });
    expect(Object.hasOwn(error, "code")).toBe(false);
    expect(Object.hasOwn(error, "title")).toBe(false);
    expect(Object.hasOwn(error, "retryAfterSeconds")).toBe(false);
  });

  test.each([
    ["an empty body", () => empty(401), undefined],
    [
      "an HTML page",
      () =>
        new Response("<h1>502</h1>", {
          status: 502,
          headers: { "content-type": "text/html" },
        }),
      "text/html",
    ],
    ["a JSON list", () => json(500, ["error"]), "application/json"],
  ])(
    "should reject an error status with %s as unexpected",
    async (_label, answer, contentType) => {
      const fetch = fetchReturning(answer);
      const error = await clientWith(fetch)
        .request({ method: "GET", path: "/x" })
        .catch((caught: unknown) => caught);
      expect(error).toMatchObject({ kind: "unexpected-response" });
      expect((error as { contentType?: string }).contentType).toBe(contentType);
    }
  );

  test("should carry Retry-After on an unexpected answer", async () => {
    const fetch = fetchReturning(() => empty(429, { "retry-after": "5" }));
    await expect(
      clientWith(fetch).request({ method: "GET", path: "/x" })
    ).rejects.toMatchObject({ status: 429, retryAfterSeconds: 5 });
  });

  test("should let an error of the schema's own code through", async () => {
    const fetch = fetchReturning(() => json(200, {}));
    await expect(
      clientWith(fetch).request({
        method: "GET",
        path: "/x",
        schema: throwingSchema,
      })
    ).rejects.toThrow("schema bug");
    // A GET is sent again after a network failure only.
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("network failures and retries", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test.each([
    [
      "Node's message with the system code",
      new TypeError("fetch failed", {
        cause: Object.assign(new Error("connect"), { code: "ECONNREFUSED" }),
      }),
      "fetch failed (ECONNREFUSED)",
    ],
    [
      "a browser's message",
      new TypeError("Failed to fetch"),
      "Failed to fetch",
    ],
    [
      "a cause without a code",
      new TypeError("fetch failed", { cause: new Error("x") }),
      "fetch failed",
    ],
  ])("should keep %s as the reason", async (_label, failure, reason) => {
    const fetch = vi.fn(async () => {
      throw failure;
    });
    const error = await clientWith(fetch, { retries: 0 })
      .request({ method: "GET", path: "/x" })
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({ kind: "network", reason });
    expect((error as Error).cause).toBe(failure);
    expect((error as Error).message).toBe(`GET /x got no answer (${reason})`);
  });

  test.each([
    ["a string", "offline"],
    ["an object without a message", { message: 1 }],
  ])(
    "should leave out the reason when the failure is %s",
    async (_label, failure) => {
      const fetch = vi.fn(async () => {
        throw failure;
      });
      const error = (await clientWith(fetch, { retries: 0 })
        .request({ method: "GET", path: "/x" })
        .catch((caught: unknown) => caught)) as Record<string, unknown>;
      expect(error.kind).toBe("network");
      expect(Object.hasOwn(error, "reason")).toBe(false);
    }
  );

  test("should send a GET again with growing, jittered waits", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0);
    let calls = 0;
    const fetch = vi.fn(async () => {
      calls++;
      if (calls < 3) throw new TypeError("Failed to fetch");
      return json(200, { id: 1, name: "Ada" });
    });
    const result = clientWith(fetch).request({
      method: "GET",
      path: "/me",
      schema: userSchema,
    });
    await vi.advanceTimersByTimeAsync(149);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(300);
    expect(fetch).toHaveBeenCalledTimes(3);
    await expect(result).resolves.toEqual({ id: 1, name: "Ada" });
  });

  test("should cap the wait and give up after the retries", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.999999);
    const fetch = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const result = clientWith(fetch, { retries: 5 })
      .request({ method: "GET", path: "/x" })
      .catch((caught: unknown) => caught);
    // 300 + 600 + 1200 + 2000 + 2000, each at the top of its jitter.
    await vi.advanceTimersByTimeAsync(6100);
    expect(fetch).toHaveBeenCalledTimes(6);
    await expect(result).resolves.toMatchObject({ kind: "network" });
    expect(vi.getTimerCount()).toBe(0);
  });

  test.each([
    ["a fraction", 1.5],
    ["a negative count", -1],
    ["more than five", 6],
    ["a string", "2"],
  ])("should fall back to two retries for %s", async (_label, retries) => {
    vi.useFakeTimers();
    const fetch = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const result = clientWith(fetch, { retries } as unknown as ApiClientOptions)
      .request({ method: "GET", path: "/x" })
      .catch((caught: unknown) => caught);
    await vi.advanceTimersByTimeAsync(10_000);
    await result;
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  test.each(["POST", "PUT", "PATCH", "DELETE"] as const)(
    "should send a %s once",
    async (method) => {
      const fetch = vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      });
      await expect(
        clientWith(fetch).request({ method, path: "/x" })
      ).rejects.toMatchObject({ kind: "network" });
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  );

  test("should not send a GET again after an answer", async () => {
    const fetch = fetchReturning(() => empty(503));
    await expect(
      clientWith(fetch).request({ method: "GET", path: "/x" })
    ).rejects.toMatchObject({ kind: "unexpected-response", status: 503 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("time limits and cancellation", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test("should time an attempt out after 15 s by default", async () => {
    vi.useFakeTimers();
    const fetch = hangingFetch();
    const result = clientWith(fetch, { retries: 0 })
      .request({ method: "GET", path: "/slow" })
      .catch((caught: unknown) => caught);
    await vi.advanceTimersByTimeAsync(15_000);
    const error = await result;
    expect(error).toMatchObject({ kind: "timeout", timeoutMs: 15_000 });
    expect((error as Error).message).toBe(
      "GET /slow got no answer within 15000 ms"
    );
    expect((error as Error).cause).toBeInstanceOf(DOMException);
  });

  test("should take the limit of the call over the client's", async () => {
    vi.useFakeTimers();
    const result = clientWith(hangingFetch(), { timeoutMs: 5_000 })
      .request({ method: "POST", path: "/x" }, { timeoutMs: 100 })
      .catch((caught: unknown) => caught);
    await vi.advanceTimersByTimeAsync(100);
    await expect(result).resolves.toMatchObject({ timeoutMs: 100 });
  });

  test.each([
    ["zero", 0],
    ["a negative limit", -5],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["a string", "100"],
  ])("should fall back to the default for %s", async (_label, timeoutMs) => {
    vi.useFakeTimers();
    const client = clientWith(hangingFetch(), {
      timeoutMs,
    } as unknown as ApiClientOptions);
    const result = client
      .request({ method: "POST", path: "/x" }, { timeoutMs } as {
        timeoutMs: number;
      })
      .catch((caught: unknown) => caught);
    await vi.advanceTimersByTimeAsync(15_000);
    await expect(result).resolves.toMatchObject({ timeoutMs: 15_000 });
  });

  test("should count a body that stalls against the limit", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const stalled = new Promise<string>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError"))
        );
      });
      return {
        status: 200,
        headers: new Headers(),
        text: () => stalled,
      } as unknown as Response;
    });
    const result = clientWith(fetch)
      .request({ method: "GET", path: "/x" }, { timeoutMs: 50 })
      .catch((caught: unknown) => caught);
    await vi.advanceTimersByTimeAsync(50);
    await expect(result).resolves.toMatchObject({ kind: "timeout" });
  });

  test("should not call fetch for a signal that is already aborted", async () => {
    const fetch = fetchReturning(() => empty(204));
    const error = await clientWith(fetch)
      .request({ method: "GET", path: "/x" }, { signal: AbortSignal.abort() })
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({ kind: "aborted", method: "GET", path: "/x" });
    expect((error as Error).message).toBe("GET /x was aborted by the caller");
    expect(fetch).not.toHaveBeenCalled();
  });

  test("should abort a request on its way", async () => {
    const controller = new AbortController();
    const fetch = hangingFetch();
    const result = clientWith(fetch)
      .request({ method: "GET", path: "/x" }, { signal: controller.signal })
      .catch((caught: unknown) => caught);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    controller.abort();
    await expect(result).resolves.toMatchObject({ kind: "aborted" });
  });

  test("should abort the wait before a retry and leave no timer", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const fetch = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const result = clientWith(fetch)
      .request({ method: "GET", path: "/x" }, { signal: controller.signal })
      .catch((caught: unknown) => caught);
    await vi.advanceTimersByTimeAsync(10);
    expect(vi.getTimerCount()).toBe(1);
    controller.abort();
    await expect(result).resolves.toMatchObject({ kind: "aborted" });
    expect(vi.getTimerCount()).toBe(0);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
