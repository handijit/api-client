import type { ApiError } from "../types";
import readApiErrorFields from "../shared/read-api-error-fields";

/**
 * Whether a value is an `ApiError`: one thrown by the client, or its plain form after
 * `serializeApiError` and a trip through IPC. It reads the shape, not the prototype, so it also
 * holds across two copies of the package. Narrow further with `error.kind`.
 */
const isApiError = (value: unknown): value is ApiError =>
  readApiErrorFields(value) !== undefined;

export default isApiError;
