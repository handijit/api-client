import { describe, expect, test } from "vitest";

import readHeaders, {
  findReservedHeader,
  mergeHeaders,
} from "../lib/client/headers.helper";

const WHERE = "request: options.headers";

describe("readHeaders", () => {
  test("should read nothing as no headers", () => {
    expect(readHeaders(undefined, WHERE)).toEqual({});
  });

  test("should keep the defined headers and leave out undefined ones", () => {
    expect(
      readHeaders(
        {
          "Idempotency-Key": "k-1",
          "X-Trace": undefined,
          "x-empty-ish": " a ",
        },
        WHERE
      )
    ).toEqual({ "Idempotency-Key": "k-1", "x-empty-ish": " a " });
  });

  test.each([
    [
      "null",
      null,
      `${WHERE} must be an object of header values, received null`,
    ],
    [
      "a string",
      "Idempotency-Key: 1",
      `${WHERE} must be an object of header values, received string`,
    ],
    [
      "an array",
      ["a"],
      `${WHERE} must be an object of header values, received array`,
    ],
    [
      "a name with a space",
      { "Idempotency Key": "1" },
      `${WHERE}: "Idempotency Key" is not a header name`,
    ],
    ["an empty name", { "": "1" }, `${WHERE}: "" is not a header name`],
    [
      "a name with a colon",
      { "X-A:": "1" },
      `${WHERE}: "X-A:" is not a header name`,
    ],
    [
      "a value with a line break",
      { "X-A": "1\r\nX-Evil: 2" },
      `${WHERE}: the value of X-A must be a header value in printable ASCII, received a string that is not one`,
    ],
    [
      "an empty value",
      { "X-A": "" },
      `${WHERE}: the value of X-A must be a header value in printable ASCII, received a string that is not one`,
    ],
    [
      "a value outside ASCII",
      { "X-A": "çay" },
      `${WHERE}: the value of X-A must be a header value in printable ASCII, received a string that is not one`,
    ],
    [
      "a number as the value",
      { "X-A": 5 },
      `${WHERE}: the value of X-A must be a header value in printable ASCII, received number`,
    ],
    [
      "one name in two spellings",
      { "X-A": "1", "x-a": "2" },
      `${WHERE}: x-a is given twice`,
    ],
  ])("should refuse %s", (_label, value, message) => {
    expect(() => readHeaders(value, WHERE)).toThrow(new TypeError(message));
  });
});

describe("findReservedHeader", () => {
  test.each([
    [{ Authorization: "Basic x" }, "Authorization"],
    [{ "X-A": "1", cookie: "a=1" }, "cookie"],
    [{ AUTHORIZATION: "x" }, "AUTHORIZATION"],
    [{ "X-Authorization": "x", "Set-Cookie": "a=1" }, undefined],
    [{}, undefined],
  ])("should find the reserved header of %o", (headers, expected) => {
    expect(findReservedHeader(headers)).toBe(expected);
  });
});

describe("mergeHeaders", () => {
  test("should let a later set replace a header whatever its case", () => {
    expect(
      mergeHeaders(
        { Accept: "application/json", "User-Agent": "a/1" },
        { accept: "text/csv", "X-A": "1" },
        { "x-a": "2" }
      )
    ).toEqual({ accept: "text/csv", "User-Agent": "a/1", "x-a": "2" });
  });

  test("should merge no sets into no headers", () => {
    expect(mergeHeaders()).toEqual({});
  });
});
