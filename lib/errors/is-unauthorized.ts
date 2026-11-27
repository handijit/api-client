import type { ApiProblemError, ApiUnexpectedResponseError } from "../types";
import readApiErrorFields from "../shared/read-api-error-fields";

/** A 401, whichever way the server wrote it. */
type ApiUnauthorizedError = (ApiProblemError | ApiUnexpectedResponseError) & {
  status: 401;
};

/**
 * Whether a value is a 401 answer. Servers write it two ways: a missing, expired or revoked
 * access token is often refused with an empty body (kind `unexpected-response`), a refused token
 * with a problem (`INVALID_TOKEN`). Both mean the same to a caller.
 */
const isUnauthorized = (value: unknown): value is ApiUnauthorizedError => {
  const fields = readApiErrorFields(value);
  return (
    (fields?.kind === "problem" || fields?.kind === "unexpected-response") &&
    fields.status === 401
  );
};

export type { ApiUnauthorizedError };
export default isUnauthorized;
