import { describe, expect, expectTypeOf, test } from "vitest";
import { z } from "zod";

import type {
  ApiClient,
  ApiClientOptions,
  ApiHeaders,
  BearerTransport,
  UpdatePolicy,
  getUpdatePolicy,
} from "../lib/index";
import { createApiClient } from "../lib/index";
import type {
  ApiError,
  ApiErrorFields,
  ApiProblemError,
  ApiRateLimitedError,
  ApiUnauthorizedError,
  ErrorCode,
} from "../lib/errors";
import {
  createApiError,
  hasErrorCode,
  isApiError,
  isRateLimited,
  isUnauthorized,
  readApiErrorFields,
} from "../lib/errors";
import type { UpdateStatus, Version } from "../lib/version";
import {
  compareVersions,
  evaluateUpdatePolicy,
  parseVersion,
} from "../lib/version";
import { fetchReturning, json } from "./support/http";

const fetch = fetchReturning(() => json(200, { id: 1 }));
const client = createApiClient({ baseUrl: "https://api.example.com", fetch });

describe("type surface", () => {
  test("request should resolve with the schema's output, or nothing without one", async () => {
    const withSchema = client.request({
      method: "GET",
      path: "/x",
      schema: z.object({ id: z.number() }),
    });
    expectTypeOf(withSchema).toEqualTypeOf<Promise<{ id: number }>>();
    await withSchema;
    expectTypeOf(client.request({ method: "POST", path: "/x" })).toEqualTypeOf<
      Promise<void>
    >();
    expectTypeOf<ReturnType<typeof getUpdatePolicy>>().toEqualTypeOf<
      Promise<UpdatePolicy>
    >();
    expectTypeOf<UpdatePolicy["latestVersion"]>().toEqualTypeOf<string>();
  });

  test("createApiClient should require a base URL", () => {
    // @ts-expect-error baseUrl is required
    expect(() => createApiClient({ fetch })).toThrow(TypeError);
    expectTypeOf(client).toEqualTypeOf<ApiClient>();
  });

  test("a bearer transport should require a token provider", () => {
    // @ts-expect-error getAccessToken is required for a bearer transport
    const transport: BearerTransport = { type: "bearer" };
    expect(() =>
      createApiClient({ baseUrl: "/api", transport, fetch })
    ).toThrow(TypeError);
    const cookie: ApiClientOptions = {
      baseUrl: "/api",
      transport: { type: "cookie" },
    };
    expect(createApiClient({ ...cookie, fetch })).toHaveProperty("request");
  });

  test("headers should be text, or undefined to leave one out", async () => {
    expectTypeOf<ApiClientOptions["headers"]>().toEqualTypeOf<
      ApiHeaders | undefined
    >();
    expectTypeOf<ApiHeaders>().toEqualTypeOf<
      Readonly<Record<string, string | undefined>>
    >();
    await client.request(
      { method: "GET", path: "/x" },
      { headers: { "Idempotency-Key": "k-1", "X-Optional": undefined } }
    );
    const numeric = { "X-Count": 1 } as const;
    const refused = client.request(
      { method: "GET", path: "/x" },
      // @ts-expect-error a header value is text
      { headers: numeric }
    );
    await expect(refused).rejects.toThrow(TypeError);
  });

  test("a request should refuse an unknown method", async () => {
    const unknownMethod = { method: "HEAD", path: "/x" } as const;
    // @ts-expect-error HEAD is not a method the client sends
    const refused = client.request(unknownMethod);
    await expect(refused).rejects.toThrow(TypeError);
  });

  test("the guards should narrow", () => {
    const value: unknown = createApiError({
      kind: "problem",
      method: "GET",
      path: "/x",
      status: 429,
      fields: [],
      extensions: {},
    });
    if (isApiError(value)) {
      expectTypeOf(value).toEqualTypeOf<ApiError>();
      if (value.kind === "timeout")
        expectTypeOf(value.timeoutMs).toEqualTypeOf<number>();
    }
    if (hasErrorCode(value, "CONFLICT")) {
      expectTypeOf(value).toEqualTypeOf<
        ApiProblemError & { code: "CONFLICT" }
      >();
    }
    if (isRateLimited(value)) {
      expectTypeOf(value).toEqualTypeOf<ApiRateLimitedError>();
      expectTypeOf(value.retryAfterSeconds).toEqualTypeOf<number | undefined>();
    }
    if (isUnauthorized(value))
      expectTypeOf(value).toEqualTypeOf<ApiUnauthorizedError>();
    expectTypeOf(readApiErrorFields(value)).toEqualTypeOf<
      ApiErrorFields | undefined
    >();
    expect(isRateLimited(value)).toBe(true);
  });

  test("an error code should autocomplete the known codes and still take others", () => {
    expectTypeOf<"NOT_FOUND">().toExtend<ErrorCode>();
    expectTypeOf<ApiProblemError["code"]>().toExtend<string | undefined>();
    expect(hasErrorCode(undefined, "SERVICE_OWN_CODE")).toBe(false);
  });

  test("createApiError should need the fields of the kind", () => {
    expectTypeOf(createApiError).returns.toEqualTypeOf<ApiError & Error>();
    const noLimit = { kind: "timeout", method: "GET", path: "/x" } as const;
    // @ts-expect-error a timeout error needs its limit
    expect(() => createApiError(noLimit)).toThrow(TypeError);
  });

  test("the version helpers should keep their contracts", () => {
    expectTypeOf(compareVersions("1.0.0", "1.0.1")).toEqualTypeOf<-1 | 0 | 1>();
    expectTypeOf(parseVersion("1.0.0")).toEqualTypeOf<Version | undefined>();
    expectTypeOf(
      evaluateUpdatePolicy("1.0.0", { latestVersion: "1.0.0" })
    ).toEqualTypeOf<UpdateStatus>();
    // @ts-expect-error a policy needs its latest version
    expect(() => evaluateUpdatePolicy("1.0.0", {})).toThrow(TypeError);
  });
});
