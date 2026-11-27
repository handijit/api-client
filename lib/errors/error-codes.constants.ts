/**
 * The error codes Han Dijit services answer with on every endpoint, by name. A service may send
 * codes of its own; an unknown code still arrives as a string in `error.code`.
 */
const ERROR_CODES = {
  INTERNAL_ERROR: "INTERNAL_ERROR",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  TOO_MANY_REQUESTS: "TOO_MANY_REQUESTS",
  INVALID_TOKEN: "INVALID_TOKEN",
  RELEASE_NOT_FOUND: "RELEASE_NOT_FOUND",
} as const;

export { ERROR_CODES };
