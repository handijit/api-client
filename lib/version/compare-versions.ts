import describeType from "../helpers/describe-type.helper";
import type { Version } from "../types";
import parseVersion from "../shared/parse-version";

const NUMERIC_PATTERN = /^[0-9]+$/;

/** The parsed version, or a `TypeError` that names the caller and the argument. */
const requireVersion = (
  value: unknown,
  caller: string,
  name: string
): Version => {
  const version = parseVersion(value);
  if (version === undefined) {
    throw new TypeError(
      `${caller}: ${name} must be a semantic version like "1.4.0" or "1.4.0-beta.2", received ${
        typeof value === "string" ? JSON.stringify(value) : describeType(value)
      }`
    );
  }
  return version;
};

const compareIdentifiers = (left: string, right: string): number => {
  const isLeftNumeric = NUMERIC_PATTERN.test(left);
  const isRightNumeric = NUMERIC_PATTERN.test(right);
  if (isLeftNumeric && isRightNumeric) {
    // No leading zeros, so the longer number is the larger one and equal lengths compare as
    // text. This also orders numbers beyond 2^53, which `Number` would not.
    if (left.length !== right.length) return left.length - right.length;
  } else if (isLeftNumeric !== isRightNumeric) {
    // A numeric identifier ranks below an alphanumeric one.
    return isLeftNumeric ? -1 : 1;
  }
  if (left === right) return 0;
  // ASCII order; the identifiers hold nothing outside ASCII.
  return left < right ? -1 : 1;
};

const precedence = (left: Version, right: Version): number => {
  const numbers =
    left.major - right.major ||
    left.minor - right.minor ||
    left.patch - right.patch;
  if (numbers !== 0) return numbers;

  const leftLength = left.prerelease.length;
  const rightLength = right.prerelease.length;
  // A release outranks its own pre-releases.
  if (leftLength === 0 || rightLength === 0) {
    return Number(leftLength === 0) - Number(rightLength === 0);
  }
  for (let i = 0; i < Math.min(leftLength, rightLength); i++) {
    const identifiers = compareIdentifiers(
      left.prerelease[i] as string,
      right.prerelease[i] as string
    );
    if (identifiers !== 0) return identifiers;
  }
  // The longer identifier list outranks its own prefix.
  return leftLength - rightLength;
};

/**
 * Orders two semantic versions by precedence (SemVer 2.0.0 §11): `-1` when `left` is the older
 * one, `1` when it is the newer one, `0` when they are equal. Usable as a sort comparator. A
 * text that is not a version is a caller error and throws a `TypeError`: there is no order for
 * it (`v1.4.0`, `1.4`, `1.4.0+build`). Check a version that does not come from an API with
 * `isVersion` first.
 */
const compareVersions = (left: string, right: string): -1 | 0 | 1 =>
  Math.sign(
    precedence(
      requireVersion(left, "compareVersions", "left"),
      requireVersion(right, "compareVersions", "right")
    )
  ) as -1 | 0 | 1;

export { precedence, requireVersion };
export default compareVersions;
