import { describe, expect, test } from "vitest";

import { ERROR_CODES } from "../lib/errors/error-codes.constants";
import deserializeApiError from "../lib/errors/deserialize-api-error";
import hasErrorCode from "../lib/errors/has-error-code";
import isApiError from "../lib/errors/is-api-error";
import isRateLimited from "../lib/errors/is-rate-limited";
import isUnauthorized from "../lib/errors/is-unauthorized";
import serializeApiError from "../lib/errors/serialize-api-error";
import { API_ERROR_NAME } from "../lib/shared/api-error.constants";
import createApiError from "../lib/shared/create-api-error";
import readApiErrorFields from "../lib/shared/read-api-error-fields";
import type { ApiErrorFields } from "../lib/types";

const BASE = { method: "GET", path: "/x" } as const;

const EVERY_KIND: readonly (readonly [ApiErrorFields, string])[] = [
  [
    {
      ...BASE,
      kind: "problem",
      status: 409,
      code: "CONFLICT",
      fields: [],
      extensions: {},
    },
    "GET /x was refused with 409 CONFLICT",
  ],
  [
    { ...BASE, kind: "problem", status: 404, fields: [], extensions: {} },
    "GET /x was refused with 404",
  ],
  [
    { ...BASE, kind: "unexpected-response", status: 502 },
    "GET /x was answered 502 without the body the API promises",
  ],
  [
    {
      ...BASE,
      kind: "contract",
      status: 200,
      issues: [
        { path: "id", message: "expected number" },
        { path: "", message: "expected object" },
      ],
    },
    "GET /x: the 200 response does not match its schema (id: expected number; : expected object)",
  ],
  [
    { ...BASE, kind: "network", reason: "Failed to fetch" },
    "GET /x got no answer (Failed to fetch)",
  ],
  [{ ...BASE, kind: "network" }, "GET /x got no answer"],
  [
    { ...BASE, kind: "timeout", timeoutMs: 500 },
    "GET /x got no answer within 500 ms",
  ],
  [{ ...BASE, kind: "aborted" }, "GET /x was aborted by the caller"],
];

const plainOf = (fields: ApiErrorFields): Record<string, unknown> => ({
  name: API_ERROR_NAME,
  message: "m",
  ...fields,
});

describe("createApiError", () => {
  test.each(EVERY_KIND)("should build an Error for %o", (fields, message) => {
    const error = createApiError(fields);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      ...fields,
      name: "HandijitApiError",
      message,
    });
    expect(Object.hasOwn(error, "cause")).toBe(false);
  });

  test("should keep the cause", () => {
    const cause = new TypeError("Failed to fetch");
    expect(createApiError({ ...BASE, kind: "aborted" }, cause).cause).toBe(
      cause
    );
  });

  test("should copy the known fields only", () => {
    const error = createApiError({
      ...BASE,
      kind: "aborted",
      token: "secret",
    } as unknown as ApiErrorFields);
    expect(Object.hasOwn(error, "token")).toBe(false);
  });

  test.each([
    ["null", null, "null"],
    ["a string", "network", "string"],
    ["an unknown kind", { ...BASE, kind: "teapot" }, "object"],
    ["a missing path", { kind: "aborted", method: "GET" }, "object"],
    ["a timeout without its limit", { ...BASE, kind: "timeout" }, "object"],
  ])("should refuse %s", (_label, fields, received) => {
    expect(() => createApiError(fields as unknown as ApiErrorFields)).toThrow(
      new TypeError(
        `createApiError: expected the fields of an ApiError (kind, method, path, ...), received ${received}`
      )
    );
  });
});

describe("readApiErrorFields", () => {
  test.each(EVERY_KIND)("should copy the fields of %o", (fields) => {
    expect(readApiErrorFields(createApiError(fields))).toEqual(fields);
    expect(readApiErrorFields(plainOf(fields))).toEqual(fields);
  });

  test("should copy the lists and the extensions, not share them", () => {
    const plain = plainOf({
      ...BASE,
      kind: "problem",
      status: 400,
      fields: ["name"],
      extensions: { limit: 1 },
    }) as { fields: string[]; extensions: object };
    const copy = readApiErrorFields(plain) as unknown as {
      fields: string[];
      extensions: object;
    };
    expect(copy.fields).not.toBe(plain.fields);
    expect(copy.extensions).not.toBe(plain.extensions);
  });

  test("should drop members that are undefined so JSON and structured clone agree", () => {
    const copy = readApiErrorFields(
      plainOf({ ...BASE, kind: "network", reason: undefined })
    ) as object;
    expect(Object.hasOwn(copy, "reason")).toBe(false);
  });

  test.each([
    ["undefined", undefined],
    ["null", null],
    ["a string", "HandijitApiError"],
    ["an array", []],
    ["a plain Error", new Error("x")],
    [
      "another brand",
      { ...plainOf({ ...BASE, kind: "aborted" }), name: "Error" },
    ],
    [
      "a missing message",
      { ...plainOf({ ...BASE, kind: "aborted" }), message: undefined },
    ],
    [
      "a method that is not text",
      { ...plainOf({ ...BASE, kind: "aborted" }), method: 1 },
    ],
    [
      "a path that is not text",
      { ...plainOf({ ...BASE, kind: "aborted" }), path: null },
    ],
    [
      "an unknown kind",
      { ...plainOf({ ...BASE, kind: "aborted" }), kind: "teapot" },
    ],
  ])("should read %s as no ApiError", (_label, value) => {
    expect(readApiErrorFields(value)).toBeUndefined();
  });

  const problemOf = (patch: Record<string, unknown>) => ({
    ...plainOf({
      ...BASE,
      kind: "problem",
      status: 400,
      fields: [],
      extensions: {},
    }),
    ...patch,
  });

  test.each([
    ["a status that is not an integer", { status: 400.5 }],
    ["a code that is not text", { code: 1 }],
    ["a title that is not text", { title: false }],
    ["a detail that is not text", { detail: {} }],
    ["fields that are not a list", { fields: "name" }],
    ["fields that are not text", { fields: [1] }],
    ["extensions that are not an object", { extensions: [] }],
    ["a negative Retry-After", { retryAfterSeconds: -1 }],
    [
      "an infinite Retry-After",
      { retryAfterSeconds: Number.POSITIVE_INFINITY },
    ],
    ["a Retry-After that is not a number", { retryAfterSeconds: "5" }],
  ])("should refuse a problem with %s", (_label, patch) => {
    expect(readApiErrorFields(problemOf(patch))).toBeUndefined();
  });

  const unexpectedOf = (patch: Record<string, unknown>) => ({
    ...plainOf({ ...BASE, kind: "unexpected-response", status: 500 }),
    ...patch,
  });

  test.each([
    ["a status that is not a number", { status: "500" }],
    ["a content type that is not text", { contentType: 1 }],
    ["a Retry-After that is not a number", { retryAfterSeconds: null }],
  ])("should refuse an unexpected response with %s", (_label, patch) => {
    expect(readApiErrorFields(unexpectedOf(patch))).toBeUndefined();
  });

  const contractOf = (patch: Record<string, unknown>) => ({
    ...plainOf({ ...BASE, kind: "contract", status: 200, issues: [] }),
    ...patch,
  });

  test.each([
    ["no status", { status: undefined }],
    ["issues that are not a list", { issues: {} }],
    ["an issue without a path", { issues: [{ message: "m" }] }],
    ["an issue without a message", { issues: [{ path: "p" }] }],
    ["an issue that is not an object", { issues: ["p: m"] }],
  ])("should refuse a contract error with %s", (_label, patch) => {
    expect(readApiErrorFields(contractOf(patch))).toBeUndefined();
  });

  test("should copy only the path and message of each issue", () => {
    const copy = readApiErrorFields(
      contractOf({ issues: [{ path: "a", message: "m", value: "secret" }] })
    );
    expect(copy).toMatchObject({ issues: [{ path: "a", message: "m" }] });
    expect(
      Object.keys((copy as unknown as { issues: object[] }).issues[0] ?? {})
    ).toEqual(["path", "message"]);
  });

  test("should refuse a network error whose reason is not text", () => {
    expect(
      readApiErrorFields({
        ...plainOf({ ...BASE, kind: "network" }),
        reason: 1,
      })
    ).toBeUndefined();
  });

  test.each([
    ["not a number", "500"],
    ["zero", 0],
    ["negative", -1],
    ["NaN", Number.NaN],
    ["infinite", Number.POSITIVE_INFINITY],
  ])("should refuse a timeout error whose limit is %s", (_label, timeoutMs) => {
    expect(
      readApiErrorFields({
        ...plainOf({ ...BASE, kind: "timeout", timeoutMs: 1 }),
        timeoutMs,
      })
    ).toBeUndefined();
  });

  test("should read a throwing getter or a revoked Proxy as no ApiError, without throwing", () => {
    const hostile = Object.defineProperty(
      plainOf({ ...BASE, kind: "aborted" }),
      "kind",
      {
        get: () => {
          throw new Error("boom");
        },
      }
    );
    expect(readApiErrorFields(hostile)).toBeUndefined();

    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    expect(readApiErrorFields(proxy)).toBeUndefined();
  });
});

describe("serializeApiError and deserializeApiError", () => {
  test.each(EVERY_KIND)(
    "should survive JSON and a structured clone: %o",
    (fields) => {
      const thrown = createApiError(fields, new Error("cause"));
      const plain = serializeApiError(thrown);
      expect(plain).toEqual({
        name: API_ERROR_NAME,
        message: thrown.message,
        ...fields,
      });
      expect(plain).not.toBeInstanceOf(Error);

      const viaJson: unknown = JSON.parse(JSON.stringify(plain));
      const viaClone: unknown = structuredClone(plain);
      expect(viaJson).toEqual(plain);
      expect(viaClone).toEqual(plain);

      const rebuilt = deserializeApiError(viaJson);
      expect(rebuilt).toBeInstanceOf(Error);
      expect(rebuilt).toMatchObject(plain);
      expect(isApiError(viaClone)).toBe(true);
    }
  );

  test("should refuse a value that is not an ApiError", () => {
    expect(() => serializeApiError(new Error("x") as never)).toThrow(
      new TypeError("serializeApiError: expected an ApiError, received object")
    );
    expect(() => deserializeApiError("boom")).toThrow(
      new TypeError(
        "deserializeApiError: expected the plain form of an ApiError, received string"
      )
    );
    expect(() => deserializeApiError([])).toThrow(/received array$/);
    expect(() => deserializeApiError(null)).toThrow(/received null$/);
  });
});

describe("guards", () => {
  const unauthorizedEmpty = createApiError({
    ...BASE,
    kind: "unexpected-response",
    status: 401,
  });
  const unauthorizedProblem = createApiError({
    ...BASE,
    kind: "problem",
    status: 401,
    code: ERROR_CODES.INVALID_TOKEN,
    fields: [],
    extensions: {},
  });
  const rateLimited = createApiError({
    ...BASE,
    kind: "problem",
    status: 429,
    code: ERROR_CODES.TOO_MANY_REQUESTS,
    fields: [],
    extensions: {},
    retryAfterSeconds: 10,
  });
  const proxyRateLimited = createApiError({
    ...BASE,
    kind: "unexpected-response",
    status: 429,
  });
  const network = createApiError({ ...BASE, kind: "network" });

  test("isApiError should read the shape, not the prototype", () => {
    expect(isApiError(network)).toBe(true);
    expect(isApiError(serializeApiError(network))).toBe(true);
    expect(isApiError(new Error("x"))).toBe(false);
    expect(isApiError(undefined)).toBe(false);
  });

  test("hasErrorCode should match a problem's code, known or not", () => {
    expect(hasErrorCode(unauthorizedProblem, "INVALID_TOKEN")).toBe(true);
    expect(hasErrorCode(unauthorizedProblem, "NOT_FOUND")).toBe(false);
    expect(
      hasErrorCode(
        { ...serializeApiError(rateLimited), code: "SERVICE_OWN" },
        "SERVICE_OWN"
      )
    ).toBe(true);
    expect(hasErrorCode(unauthorizedEmpty, "INVALID_TOKEN")).toBe(false);
    expect(hasErrorCode("INVALID_TOKEN", "INVALID_TOKEN")).toBe(false);
  });

  test("isUnauthorized should hold for every 401, with or without a body", () => {
    expect(isUnauthorized(unauthorizedEmpty)).toBe(true);
    expect(isUnauthorized(unauthorizedProblem)).toBe(true);
    expect(isUnauthorized(serializeApiError(unauthorizedEmpty))).toBe(true);
    expect(isUnauthorized(rateLimited)).toBe(false);
    expect(isUnauthorized(network)).toBe(false);
    expect(isUnauthorized({ status: 401 })).toBe(false);
  });

  test("isRateLimited should hold for a 429 from the service or a proxy", () => {
    expect(isRateLimited(rateLimited)).toBe(true);
    expect(isRateLimited(proxyRateLimited)).toBe(true);
    expect(isRateLimited(unauthorizedProblem)).toBe(false);
    expect(isRateLimited(network)).toBe(false);
    expect(isRateLimited(null)).toBe(false);
  });

  test("ERROR_CODES should name the generic codes only", () => {
    expect(Object.keys(ERROR_CODES)).toEqual([
      "INTERNAL_ERROR",
      "VALIDATION_ERROR",
      "UNAUTHORIZED",
      "FORBIDDEN",
      "NOT_FOUND",
      "CONFLICT",
      "TOO_MANY_REQUESTS",
      "INVALID_TOKEN",
      "RELEASE_NOT_FOUND",
    ]);
    for (const [name, value] of Object.entries(ERROR_CODES))
      expect(value).toBe(name);
  });
});
