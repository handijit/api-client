import parseVersion from "../shared/parse-version";

/** Whether a value is a semantic version this package accepts (see `parseVersion`). */
const isVersion = (value: unknown): value is string =>
  parseVersion(value) !== undefined;

export default isVersion;
