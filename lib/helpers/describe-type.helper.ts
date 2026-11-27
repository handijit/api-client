/** How an error message names what it received: never the value itself, which may be a secret. */
const describeType = (value: unknown): string => {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
};

export default describeType;
