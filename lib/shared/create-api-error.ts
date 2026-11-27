import describeType from "../helpers/describe-type.helper";
import type { ApiError, ApiErrorFields } from "../types";
import { API_ERROR_NAME } from "./api-error.constants";
import { readKnownFields } from "./read-api-error-fields";

// For logs only. The text for the user is the service's `detail`; this package writes none.
const describe = (fields: ApiErrorFields): string => {
  const request = `${fields.method} ${fields.path}`;
  switch (fields.kind) {
    case "problem":
      return `${request} was refused with ${fields.status}${
        fields.code === undefined ? "" : ` ${fields.code}`
      }`;
    case "unexpected-response":
      return `${request} was answered ${fields.status} without the body the API promises`;
    case "contract":
      return `${request}: the ${fields.status} response does not match its schema (${fields.issues
        .map((issue) => `${issue.path}: ${issue.message}`)
        .join("; ")})`;
    case "network":
      return `${request} got no answer${
        fields.reason === undefined ? "" : ` (${fields.reason})`
      }`;
    case "timeout":
      return `${request} got no answer within ${fields.timeoutMs} ms`;
    case "aborted":
      return `${request} was aborted by the caller`;
  }
};

/**
 * Builds an `ApiError` to throw: a real `Error` (it has a stack) that carries a copy of the
 * known fields, with `name` and a log `message` filled in. Useful for test doubles and for a
 * server or BFF that rethrows. Fields that do not make an `ApiError` are a `TypeError`.
 */
const createApiError = (
  fields: ApiErrorFields,
  cause?: unknown
): ApiError & Error => {
  const known = readKnownFields(fields, false);
  if (known === undefined) {
    throw new TypeError(
      `createApiError: expected the fields of an ApiError (kind, method, path, ...), received ${describeType(fields)}`
    );
  }
  const message = describe(known);
  const error =
    cause === undefined ? new Error(message) : new Error(message, { cause });
  return Object.assign(error, known, {
    name: API_ERROR_NAME,
  }) as ApiError & Error;
};

export default createApiError;
