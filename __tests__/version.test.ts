import { describe, expect, test } from "vitest";

import parseVersion from "../lib/shared/parse-version";
import compareVersions from "../lib/version/compare-versions";
import evaluateUpdatePolicy from "../lib/version/evaluate-update-policy";
import isVersion from "../lib/version/is-version";

describe("parseVersion and isVersion", () => {
  test.each([
    ["1.4.0", { major: 1, minor: 4, patch: 0, prerelease: [] }],
    ["0.0.0", { major: 0, minor: 0, patch: 0, prerelease: [] }],
    [
      "1.4.0-beta.2",
      { major: 1, minor: 4, patch: 0, prerelease: ["beta", "2"] },
    ],
    ["1.0.0-x-y.0", { major: 1, minor: 0, patch: 0, prerelease: ["x-y", "0"] }],
    [
      "999999999.0.0",
      { major: 999_999_999, minor: 0, patch: 0, prerelease: [] },
    ],
  ])("should read %s", (text, version) => {
    expect(parseVersion(text)).toEqual(version);
    expect(isVersion(text)).toBe(true);
  });

  test.each([
    ["a v prefix", "v1.4.0"],
    ["two numbers", "1.4"],
    ["four numbers", "1.4.0.1"],
    ["build metadata", "1.4.0+build"],
    ["a leading zero", "01.4.0"],
    ["a number past 32 bits", "1000000000.0.0"],
    ["an empty pre-release", "1.4.0-"],
    ["an empty identifier", "1.4.0-beta..1"],
    ["a numeric identifier with a leading zero", "1.4.0-01"],
    ["a character outside the alphabet", "1.4.0-beta_1"],
    ["more than 64 characters", `1.0.0-${"a".repeat(59)}`],
    ["white space", " 1.4.0"],
    ["a number", 140],
    ["null", null],
  ])("should refuse %s", (_label, value) => {
    expect(parseVersion(value)).toBeUndefined();
    expect(isVersion(value)).toBe(false);
  });

  test("should accept exactly 64 characters", () => {
    expect(isVersion(`1.0.0-${"a".repeat(58)}`)).toBe(true);
  });
});

describe("compareVersions", () => {
  test("should order the SemVer 2.0.0 precedence example", () => {
    const ordered = [
      "1.0.0-alpha",
      "1.0.0-alpha.1",
      "1.0.0-alpha.beta",
      "1.0.0-beta",
      "1.0.0-beta.2",
      "1.0.0-beta.11",
      "1.0.0-rc.1",
      "1.0.0",
      "1.0.1",
      "1.1.0",
      "2.0.0",
    ];
    expect([...ordered].reverse().sort(compareVersions)).toEqual(ordered);
  });

  test.each([
    ["1.0.0", "1.0.0", 0],
    ["1.0.0-beta.2", "1.0.0-beta.2", 0],
    ["2.0.0", "1.9.9", 1],
    ["1.0.0-1", "1.0.0-a", -1],
    ["1.0.0-a", "1.0.0-1", 1],
    ["1.0.0-12345678901234567890", "1.0.0-9", 1],
    ["1.0.0-12345678901234567890", "1.0.0-12345678901234567891", -1],
    ["1.0.0-B", "1.0.0-a", -1],
    ["1.0.0-beta", "1.0.0-alpha", 1],
    ["1.0.0-12", "1.0.0-11", 1],
  ])("should compare %s with %s as %i", (left, right, expected) => {
    expect(compareVersions(left, right)).toBe(expected);
  });

  test("should refuse what is not a version, naming the argument", () => {
    expect(() => compareVersions("v1.0.0", "1.0.0")).toThrow(
      new TypeError(
        'compareVersions: left must be a semantic version like "1.4.0" or "1.4.0-beta.2", received "v1.0.0"'
      )
    );
    expect(() => compareVersions("1.0.0", null as unknown as string)).toThrow(
      /compareVersions: right must be a semantic version .* received null$/
    );
  });
});

describe("evaluateUpdatePolicy", () => {
  test.each([
    [
      "1.0.0",
      { latestVersion: "1.2.0", minSupportedVersion: "1.1.0" },
      "update-required",
    ],
    [
      "1.1.0",
      { latestVersion: "1.2.0", minSupportedVersion: "1.1.0" },
      "update-available",
    ],
    [
      "1.2.0",
      { latestVersion: "1.2.0", minSupportedVersion: "1.1.0" },
      "up-to-date",
    ],
    ["1.3.0-dev.1", { latestVersion: "1.2.0" }, "up-to-date"],
    ["1.2.0-beta.1", { latestVersion: "1.2.0" }, "update-available"],
    [
      "0.1.0",
      { latestVersion: "1.2.0", minSupportedVersion: undefined },
      "update-available",
    ],
  ] as const)("should tell %s against %o: %s", (current, policy, status) => {
    expect(evaluateUpdatePolicy(current, policy)).toBe(status);
  });

  test.each([
    ["null", null, "null"],
    ["a string", "1.2.0", "string"],
  ])("should refuse %s as the policy", (_label, policy, received) => {
    expect(() => evaluateUpdatePolicy("1.0.0", policy as never)).toThrow(
      new TypeError(
        `evaluateUpdatePolicy: expected a policy object with latestVersion, received ${received}`
      )
    );
  });

  test.each([
    ["currentVersion", "1.0", { latestVersion: "1.2.0" }],
    ["policy.latestVersion", "1.0.0", { latestVersion: 2 }],
    [
      "policy.minSupportedVersion",
      "9.0.0",
      { latestVersion: "1.2.0", minSupportedVersion: "x" },
    ],
  ])("should check %s before deciding", (name, current, policy) => {
    expect(() => evaluateUpdatePolicy(current, policy as never)).toThrow(
      new RegExp(
        `^evaluateUpdatePolicy: ${name.replace(".", "\\.")} must be a semantic version`
      )
    );
  });
});
