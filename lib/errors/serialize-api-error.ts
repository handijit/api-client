import describeType from "../helpers/describe-type.helper";
import type { ApiError } from "../types";
import { API_ERROR_NAME } from "../shared/api-error.constants";
import readApiErrorFields from "../shared/read-api-error-fields";

/**
 * The plain form of an `ApiError`: an object of JSON values that survives a structured clone
 * (Electron IPC, `postMessage`) and `JSON.stringify`, where a thrown error loses everything but
 * its message. The stack and the cause stay behind.
 */
const serializeApiError = (error: ApiError): ApiError => {
  const fields = readApiErrorFields(error);
  if (fields === undefined) {
    throw new TypeError(
      `serializeApiError: expected an ApiError, received ${describeType(error)}`
    );
  }
  return { name: API_ERROR_NAME, message: error.message, ...fields };
};

export default serializeApiError;
