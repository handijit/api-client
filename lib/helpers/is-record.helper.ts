/** A non-null object that is not an array: what a JSON object parses to. */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export default isRecord;
