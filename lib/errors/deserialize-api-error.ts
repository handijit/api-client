import describeType from "../helpers/describe-type.helper";
import type { ApiError } from "../types";
import createApiError from "../shared/create-api-error";
import readApiErrorFields from "../shared/read-api-error-fields";

/**
 * Rebuilds a real `Error` from the plain form of an `ApiError`, to throw it again on the other
 * side of an IPC boundary. The stack is the one of the place it is rebuilt at.
 */
const deserializeApiError = (value: unknown): ApiError & Error => {
  const fields = readApiErrorFields(value);
  if (fields === undefined) {
    throw new TypeError(
      `deserializeApiError: expected the plain form of an ApiError, received ${describeType(value)}`
    );
  }
  return createApiError(fields);
};

export default deserializeApiError;
