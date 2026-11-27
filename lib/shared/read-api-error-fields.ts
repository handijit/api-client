import isRecord from "../helpers/is-record.helper";
import type { ApiErrorFields, ContractIssue, JsonValue } from "../types";
import { API_ERROR_NAME } from "./api-error.constants";

const isOptionalString = (value: unknown): value is string | undefined =>
  value === undefined || typeof value === "string";

const isOptionalSeconds = (value: unknown): value is number | undefined =>
  value === undefined ||
  (typeof value === "number" && Number.isFinite(value) && value >= 0);

const isStatus = (value: unknown): value is number => Number.isInteger(value);

const isString = (value: unknown): value is string => typeof value === "string";

const isContractIssue = (value: unknown): value is ContractIssue =>
  isRecord(value) &&
  typeof value.path === "string" &&
  typeof value.message === "string";

// A plain form must not carry `key: undefined`: JSON drops such a member, a structured clone
// keeps it, and the two forms of one error would stop being equal.
const withoutUndefined = <T extends Record<string, unknown>>(record: T): T =>
  Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined)
  ) as T;

const read = (
  value: Record<string, unknown>,
  isBrandRequired: boolean
): ApiErrorFields | undefined => {
  if (
    isBrandRequired &&
    (value.name !== API_ERROR_NAME || typeof value.message !== "string")
  ) {
    return undefined;
  }
  const { method, path } = value;
  if (typeof method !== "string" || typeof path !== "string") return undefined;

  switch (value.kind) {
    case "problem": {
      const { status, code, title, detail, fields, extensions } = value;
      const { retryAfterSeconds } = value;
      if (
        !isStatus(status) ||
        !isOptionalString(code) ||
        !isOptionalString(title) ||
        !isOptionalString(detail) ||
        !Array.isArray(fields) ||
        !fields.every(isString) ||
        !isRecord(extensions) ||
        !isOptionalSeconds(retryAfterSeconds)
      ) {
        return undefined;
      }
      return withoutUndefined({
        kind: "problem" as const,
        method,
        path,
        status,
        code,
        title,
        detail,
        fields: [...fields],
        extensions: { ...extensions } as Record<string, JsonValue>,
        retryAfterSeconds,
      });
    }
    case "unexpected-response": {
      const { status, contentType, retryAfterSeconds } = value;
      if (
        !isStatus(status) ||
        !isOptionalString(contentType) ||
        !isOptionalSeconds(retryAfterSeconds)
      ) {
        return undefined;
      }
      return withoutUndefined({
        kind: "unexpected-response" as const,
        method,
        path,
        status,
        contentType,
        retryAfterSeconds,
      });
    }
    case "contract": {
      const { status, issues } = value;
      if (
        !isStatus(status) ||
        !Array.isArray(issues) ||
        !issues.every(isContractIssue)
      ) {
        return undefined;
      }
      return {
        kind: "contract" as const,
        method,
        path,
        status,
        issues: issues.map((issue) => ({
          path: issue.path,
          message: issue.message,
        })),
      };
    }
    case "network": {
      const { reason } = value;
      if (!isOptionalString(reason)) return undefined;
      return withoutUndefined({
        kind: "network" as const,
        method,
        path,
        reason,
      });
    }
    case "timeout": {
      const { timeoutMs } = value;
      // A limit that is not a finite positive number would not survive JSON (NaN becomes null).
      if (
        typeof timeoutMs !== "number" ||
        !Number.isFinite(timeoutMs) ||
        timeoutMs <= 0
      ) {
        return undefined;
      }
      return { kind: "timeout" as const, method, path, timeoutMs };
    }
    case "aborted":
      return { kind: "aborted" as const, method, path };
    default:
      return undefined;
  }
};

/**
 * The known fields of a value, or `undefined` when they do not make an `ApiError`. Without the
 * brand check it reads the input of `createApiError`, which has no `name` or `message` yet.
 */
const readKnownFields = (
  value: unknown,
  isBrandRequired: boolean
): ApiErrorFields | undefined => {
  try {
    // Inside the try as well: `Array.isArray` itself throws on a revoked Proxy.
    return isRecord(value) ? read(value, isBrandRequired) : undefined;
  } catch {
    // A getter that throws or a revoked Proxy is not an ApiError; the guards must not throw.
    return undefined;
  }
};

/**
 * The fields of an `ApiError`, copied out of a thrown error or of its plain form, or `undefined`
 * when the value is not one. The copy holds the known fields only, so whatever else was attached
 * to the value does not travel with it. Never throws.
 */
const readApiErrorFields = (value: unknown): ApiErrorFields | undefined =>
  readKnownFields(value, true);

export { readKnownFields };
export default readApiErrorFields;
