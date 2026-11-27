import type { Version } from "../types";

/** Han Dijit services store versions in 64 characters; longer text is not one. */
const MAX_VERSION_LENGTH = 64;
/** A number without a leading zero that fits a signed 32-bit integer. */
const NUMBER_PATTERN = /^(?:0|[1-9][0-9]{0,8})$/;
const NUMERIC_IDENTIFIER_PATTERN = /^(?:0|[1-9][0-9]*)$/;
/** Letters, digits and hyphens with at least one that is not a digit. */
const ALPHANUMERIC_IDENTIFIER_PATTERN = /^[0-9]*[A-Za-z-][0-9A-Za-z-]*$/;

/**
 * The version a text spells, or `undefined` when it is not a semantic version (SemVer 2.0.0)
 * as Han Dijit services read one: `MAJOR.MINOR.PATCH` with an optional pre-release
 * (`1.4.0-beta.2`), no `v` prefix, no leading zeros and no build metadata (`+build` takes no
 * part in ordering, so it is refused).
 */
const parseVersion = (value: unknown): Version | undefined => {
  if (typeof value !== "string" || value.length > MAX_VERSION_LENGTH) {
    return undefined;
  }
  // The first hyphen ends the numbers; a pre-release identifier may hold hyphens of its own.
  const hyphenIndex = value.indexOf("-");
  const core = hyphenIndex === -1 ? value : value.slice(0, hyphenIndex);
  const numbers = core.split(".");
  if (
    numbers.length !== 3 ||
    !numbers.every((number) => NUMBER_PATTERN.test(number))
  ) {
    return undefined;
  }

  const prerelease =
    hyphenIndex === -1 ? [] : value.slice(hyphenIndex + 1).split(".");
  const isIdentifier = (identifier: string): boolean =>
    NUMERIC_IDENTIFIER_PATTERN.test(identifier) ||
    ALPHANUMERIC_IDENTIFIER_PATTERN.test(identifier);
  if (!prerelease.every(isIdentifier)) return undefined;

  const [major, minor, patch] = numbers.map(Number) as [number, number, number];
  return { major, minor, patch, prerelease };
};

export default parseVersion;
