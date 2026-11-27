import type { ApiProblemError, ApiUnexpectedResponseError } from "../types";
import readApiErrorFields from "../shared/read-api-error-fields";

/** A 429, from the service or from a proxy in front of it. */
type ApiRateLimitedError = (ApiProblemError | ApiUnexpectedResponseError) & {
  status: 429;
};

/**
 * Whether a value is a 429 answer. `error.retryAfterSeconds` says how long to wait when the
 * response had a `Retry-After` header; a service usually sends one.
 */
const isRateLimited = (value: unknown): value is ApiRateLimitedError => {
  const fields = readApiErrorFields(value);
  return (
    (fields?.kind === "problem" || fields?.kind === "unexpected-response") &&
    fields.status === 429
  );
};

export type { ApiRateLimitedError };
export default isRateLimited;
