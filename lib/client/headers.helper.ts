import describeType from "../helpers/describe-type.helper";
import isRecord from "../helpers/is-record.helper";

/** Extra headers: an `undefined` value is left out, like an `undefined` query parameter. */
type ApiHeaders = Readonly<Record<string, string | undefined>>;

/** A header name: an RFC 9110 token. */
const HEADER_NAME_PATTERN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

/** A header value that cannot break out of its line: printable ASCII. */
const HEADER_VALUE_PATTERN = /^[\x20-\x7E]+$/;

/**
 * The headers that carry the transport's credentials. A request that sends those credentials
 * must not carry a second, conflicting set (lower case: header names ignore case).
 */
const RESERVED_HEADERS: readonly string[] = ["authorization", "cookie"];

/**
 * Checks a set of extra headers and returns its defined members. A wrong set is a `TypeError`
 * that names where it came from and the header, never the value (which may be a secret).
 */
const readHeaders = (value: unknown, where: string): Record<string, string> => {
  if (value === undefined) return {};
  if (!isRecord(value)) {
    throw new TypeError(
      `${where} must be an object of header values, received ${describeType(value)}`
    );
  }
  const headers: Record<string, string> = {};
  const seen = new Set<string>();
  for (const [name, headerValue] of Object.entries(value)) {
    if (headerValue === undefined) continue;
    if (!HEADER_NAME_PATTERN.test(name)) {
      throw new TypeError(
        `${where}: ${JSON.stringify(name)} is not a header name`
      );
    }
    if (
      typeof headerValue !== "string" ||
      !HEADER_VALUE_PATTERN.test(headerValue)
    ) {
      throw new TypeError(
        `${where}: the value of ${name} must be a header value in printable ASCII, received ${
          typeof headerValue === "string"
            ? "a string that is not one"
            : describeType(headerValue)
        }`
      );
    }
    // `fetch` would join two spellings of one name into "a, b"; one set must say it once.
    const key = name.toLowerCase();
    if (seen.has(key)) {
      throw new TypeError(`${where}: ${name} is given twice`);
    }
    seen.add(key);
    headers[name] = headerValue;
  }
  return headers;
};

/** The first reserved header of a set, or `undefined` when it has none. */
const findReservedHeader = (
  headers: Readonly<Record<string, string>>
): string | undefined =>
  Object.keys(headers).find((name) =>
    RESERVED_HEADERS.includes(name.toLowerCase())
  );

/**
 * Merges header sets from left to right. A later set replaces an earlier header whatever the
 * case of its name, so that one name is never sent twice.
 */
const mergeHeaders = (
  ...sets: readonly Readonly<Record<string, string>>[]
): Record<string, string> => {
  const byKey = new Map<string, [string, string]>();
  for (const set of sets) {
    for (const [name, value] of Object.entries(set)) {
      byKey.set(name.toLowerCase(), [name, value]);
    }
  }
  return Object.fromEntries(byKey.values());
};

export type { ApiHeaders };
export { HEADER_VALUE_PATTERN, findReservedHeader, mergeHeaders };
export default readHeaders;
