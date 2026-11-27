// The `/errors` entry: the typed error model (RFC 9457 problem details and every other way a
// request fails). No Zod and no client, so a renderer or a preload script can load it.
import { ERROR_CODES } from "./errors/error-codes.constants";
import deserializeApiError from "./errors/deserialize-api-error";
import hasErrorCode from "./errors/has-error-code";
import isApiError from "./errors/is-api-error";
import isRateLimited from "./errors/is-rate-limited";
import type { ApiRateLimitedError } from "./errors/is-rate-limited";
import isUnauthorized from "./errors/is-unauthorized";
import type { ApiUnauthorizedError } from "./errors/is-unauthorized";
import serializeApiError from "./errors/serialize-api-error";
import { API_ERROR_NAME } from "./shared/api-error.constants";
import createApiError from "./shared/create-api-error";
import readApiErrorFields from "./shared/read-api-error-fields";
import type {
  ApiAbortError,
  ApiContractError,
  ApiError,
  ApiErrorBase,
  ApiErrorFields,
  ApiErrorKind,
  ApiNetworkError,
  ApiProblemError,
  ApiTimeoutError,
  ApiUnexpectedResponseError,
  ContractIssue,
  ErrorCode,
  JsonValue,
} from "./types";

export {
  API_ERROR_NAME,
  ERROR_CODES,
  createApiError,
  deserializeApiError,
  hasErrorCode,
  isApiError,
  isRateLimited,
  isUnauthorized,
  readApiErrorFields,
  serializeApiError,
};
export type {
  ApiAbortError,
  ApiContractError,
  ApiError,
  ApiErrorBase,
  ApiErrorFields,
  ApiErrorKind,
  ApiNetworkError,
  ApiProblemError,
  ApiRateLimitedError,
  ApiTimeoutError,
  ApiUnauthorizedError,
  ApiUnexpectedResponseError,
  ContractIssue,
  ErrorCode,
  JsonValue,
};
