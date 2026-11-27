import { describe, expect, test } from "vitest";

import parseRetryAfter from "../lib/client/retry-after.helper";

const NOW = Date.parse("2026-11-10T09:00:00Z");

describe("parseRetryAfter", () => {
  test.each([
    ["no header", null, undefined],
    ["whole seconds", "30", 30],
    ["zero", "0", 0],
    ["seconds with white space", " 12 ", 12],
    ["an HTTP date in the future", "Tue, 10 Nov 2026 09:00:30 GMT", 30],
    [
      "an HTTP date with a fraction of a second left",
      "Tue, 10 Nov 2026 09:00:01 GMT",
      1,
    ],
    ["an HTTP date in the past", "Tue, 10 Nov 2026 08:59:00 GMT", 0],
    ["a negative number", "-5", undefined],
    ["a fraction", "1.5", undefined],
    ["more than nine digits", "1234567890", undefined],
    ["an ISO date", "2026-11-10T09:00:30Z", undefined],
    [
      "a date of the right shape that does not exist",
      "Xyz, 99 Abc 2026 99:99:99 GMT",
      undefined,
    ],
    ["text", "soon", undefined],
    ["an empty header", "", undefined],
  ])("should read %s", (_label, header, expected) => {
    expect(parseRetryAfter(header, NOW + (expected === 1 ? 500 : 0))).toBe(
      expected
    );
  });
});
