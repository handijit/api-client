import type { ERROR_CODES } from "../errors/error-codes.constants";
import type { API_ERROR_NAME } from "../shared/api-error.constants";

/** Anything a JSON text can spell; it survives a structured clone unchanged. */
type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/** An error code this package knows by name. A service may send others. */
type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

/** What went wrong with a request; the discriminant of `ApiError`. */
type ApiErrorKind =
  | "problem"
  | "unexpected-response"
  | "contract"
  | "network"
  | "timeout"
  | "aborted";

/** What every `ApiError` carries. `message` is for logs, never for the user. */
type ApiErrorBase = {
  /** The brand the type guards read; `instanceof` does not survive IPC or a second copy of the package. */
  name: typeof API_ERROR_NAME;
  /** A developer-facing summary in English. */
  message: string;
  /** The HTTP method of the request. */
  method: string;
  /** The path of the request, without its query. */
  path: string;
};

/** The server refused the request and said why (RFC 9457 `application/problem+json`). */
type ApiProblemError = ApiErrorBase & {
  kind: "problem";
  /** The HTTP status. */
  status: number;
  /** The service's error code; absent on problems a framework writes itself (an unknown path, a wrong method). */
  code?: ErrorCode | (string & {});
  /** The problem's title, usually the status phrase. */
  title?: string;
  /** The service's text for the user. The only text meant to be shown. */
  detail?: string;
  /** The request fields the service rejected; empty when it named none. */
  fields: readonly string[];
  /** Every other member of the problem body (RFC 9457 extension members). */
  extensions: Readonly<Record<string, JsonValue>>;
  /** The `Retry-After` header in whole seconds, when the response had one. */
  retryAfterSeconds?: number;
};

/**
 * The server answered, but not in the API's terms: an error status without a problem body (the
 * empty 401 of an expired access token, a proxy's HTML page) or a success without the JSON the
 * endpoint promises.
 */
type ApiUnexpectedResponseError = ApiErrorBase & {
  kind: "unexpected-response";
  /** The HTTP status. */
  status: number;
  /** The response's `Content-Type`, when it had one. */
  contentType?: string;
  /** The `Retry-After` header in whole seconds, when the response had one. */
  retryAfterSeconds?: number;
};

/** One place where a response differs from its schema. Never carries the value itself. */
type ContractIssue = {
  /** The path of the field, dot separated; empty for the body itself. */
  path: string;
  /** What the schema expected there. */
  message: string;
};

/** A successful response that does not match its schema: the service and the caller disagree. */
type ApiContractError = ApiErrorBase & {
  kind: "contract";
  /** The HTTP status. */
  status: number;
  /** Where the response differs from the schema (the first few places). */
  issues: readonly ContractIssue[];
};

/** The request did not get an answer: offline, DNS, a refused or reset connection. */
type ApiNetworkError = ApiErrorBase & {
  kind: "network";
  /** The platform's own message for the failure, when it gave one. */
  reason?: string;
};

/** No complete answer arrived within the time limit. */
type ApiTimeoutError = ApiErrorBase & {
  kind: "timeout";
  /** The limit that ran out, in milliseconds. */
  timeoutMs: number;
};

/** The caller's `AbortSignal` cancelled the request. */
type ApiAbortError = ApiErrorBase & {
  kind: "aborted";
};

/**
 * Every failure of a request. It is thrown as a real `Error` carrying these fields; the same
 * fields as a plain object (see `serializeApiError`) are an `ApiError` too, so the guards work
 * on both sides of an IPC boundary.
 */
type ApiError =
  | ApiProblemError
  | ApiUnexpectedResponseError
  | ApiContractError
  | ApiNetworkError
  | ApiTimeoutError
  | ApiAbortError;

// `Omit` over a union would merge its members; this keeps each one apart.
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never;

/** The fields of an `ApiError` without `name` and `message`: what `createApiError` takes. */
type ApiErrorFields = DistributiveOmit<ApiError, "name" | "message">;

/** A parsed semantic version. */
type Version = {
  /** The major number. */
  major: number;
  /** The minor number. */
  minor: number;
  /** The patch number. */
  patch: number;
  /** The pre-release identifiers; empty for a release. */
  prerelease: readonly string[];
};

/** What an installed version should do about an update policy. */
type UpdateStatus = "up-to-date" | "update-available" | "update-required";

/**
 * The cryptography PKCE needs, from a source other than WebCrypto. React Native's Hermes has no
 * WebCrypto, so an app passes its native module's secure random source and SHA-256 (iOS
 * `SecRandomCopyBytes` and CommonCrypto, Android `SecureRandom` and `MessageDigest`).
 */
type PkceCrypto = {
  /** `byteCount` bytes from a cryptographically secure random source, never `Math.random`. */
  randomBytes: (byteCount: number) => Uint8Array | ArrayBuffer;
  /** The SHA-256 digest of `data`: 32 bytes. */
  sha256: (data: Uint8Array) => Promise<Uint8Array | ArrayBuffer>;
};

/** The options of the `/pkce` functions that need cryptography. */
type PkceOptions = {
  /** The cryptography to use instead of WebCrypto (`globalThis.crypto`). */
  crypto?: PkceCrypto;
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
  ApiTimeoutError,
  ApiUnexpectedResponseError,
  ContractIssue,
  ErrorCode,
  JsonValue,
  PkceCrypto,
  PkceOptions,
  UpdateStatus,
  Version,
};
