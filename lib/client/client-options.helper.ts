import describeType from "../helpers/describe-type.helper";
import isRecord from "../helpers/is-record.helper";
import {
  DEFAULT_RETRIES,
  DEFAULT_TIMEOUT_MS,
  MAX_RETRIES,
  MAX_TIMEOUT_MS,
} from "./client.constants";
import type { FetchLike } from "./exchange.helper";
import type { ApiHeaders } from "./headers.helper";
import readHeaders, { HEADER_VALUE_PATTERN } from "./headers.helper";

/** A same-origin base path such as `/api`: one leading slash (`//host` is another origin). */
const BASE_PATH_PATTERN = /^\/(?!\/)[^?#\\]*$/;

/**
 * Renews the session after a 401 and resolves `true` when it is renewed, `false` when it is
 * over. Requests that meet a 401 at the same moment share one run of it.
 */
type RefreshSession = () => boolean | Promise<boolean>;

/**
 * Credentials in cookies: for a page behind a same-origin BFF that keeps the tokens in httpOnly
 * cookies the page cannot read. Authorized requests are sent with `credentials: "include"` and
 * no `Authorization` header.
 */
type CookieTransport = {
  type: "cookie";
  /** Renews the session after a 401, e.g. by calling the BFF's refresh route. Optional. */
  refresh?: RefreshSession;
};

/**
 * Credentials as a bearer token: for Electron's main process, a server or any caller that holds
 * the tokens itself. Authorized requests carry `Authorization: Bearer <token>` and no cookie.
 */
type BearerTransport = {
  type: "bearer";
  /** Reads the current access token, or `undefined` when there is none. Called for every authorized request. */
  getAccessToken: () => string | undefined | Promise<string | undefined>;
  /** Renews the session after a 401 (and before a request when there is no token). Optional. */
  refresh?: RefreshSession;
};

/** How authorized requests prove who is calling. */
type ApiTransport = CookieTransport | BearerTransport;

/** How `createApiClient` is set up. Only `baseUrl` is required. */
type ApiClientOptions = {
  /**
   * Where the API lives: an absolute http(s) URL (`https://api.example.com`, `https://x.dev/api`)
   * or, in a browser, a same-origin path (`/api`). No query, no fragment, no credentials.
   */
  baseUrl: string;
  /**
   * The `fetch` to send with. Default: the global `fetch`. In Electron's main process pass
   * `net.fetch`: Node's global `fetch` ignores the system's proxy settings (and its certificate
   * store), so behind a corporate proxy every request would fail as `network`.
   */
  fetch?: FetchLike;
  /** How authorized requests prove who is calling. Default: none; every request is anonymous. */
  transport?: ApiTransport;
  /** The `User-Agent` header, e.g. `my-app/1.4.0 (macos; arm64)`. Only a main process or a server can set one; a browser ignores it. */
  userAgent?: string;
  /**
   * Headers sent with every request, e.g. `{ "Accept-Language": "tr" }`. They replace the
   * client's own (`Accept`, `Content-Type`, `User-Agent`) and are replaced by a request's
   * `headers`; `Authorization` and `Cookie` are refused on an authorized request. Default: none.
   */
  headers?: ApiHeaders;
  /** How long one attempt may take, in milliseconds, body included. Default: 15000. */
  timeoutMs?: number;
  /** How many times a `GET` is sent again after a network failure (0 to 5). Default: 2. */
  retries?: number;
};

/** The options with their defaults in place. */
type ClientSettings = {
  baseUrl: string;
  fetch: FetchLike;
  transport: ApiTransport | undefined;
  userAgent: string | undefined;
  headers: Record<string, string>;
  timeoutMs: number;
  retries: number;
};

/** Whether a value can be a time limit: milliseconds above zero that a timer can hold. */
const isTimeout = (value: unknown): value is number =>
  typeof value === "number" && value > 0 && value <= MAX_TIMEOUT_MS;

const readBaseUrl = (value: unknown): string => {
  if (typeof value === "string" && BASE_PATH_PATTERN.test(value)) {
    // Paths start with a slash; the base must not end with one ("/" becomes "").
    return value.replace(/\/+$/, "");
  }
  let url: URL | undefined;
  try {
    url = new URL(value as string);
  } catch {
    // Not an absolute URL; reported below.
  }
  if (
    typeof value !== "string" ||
    url === undefined ||
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    // The text, not `url.search`: a bare "?" parses to an empty search and would swallow every path.
    /[?#]/.test(value) ||
    url.username !== "" ||
    url.password !== ""
  ) {
    throw new TypeError(
      `createApiClient: options.baseUrl must be an absolute http(s) URL or a path like "/api", without a query or credentials, received ${
        typeof value === "string"
          ? "a string that is not one"
          : describeType(value)
      }`
    );
  }
  return value.replace(/\/+$/, "");
};

const optionalFunction = <F>(value: unknown, name: string): F | undefined => {
  if (value !== undefined && typeof value !== "function") {
    throw new TypeError(
      `createApiClient: options.${name} must be a function, received ${describeType(value)}`
    );
  }
  return value as F | undefined;
};

const readTransport = (value: unknown): ApiTransport | undefined => {
  if (value === undefined) return undefined;
  if (
    !isRecord(value) ||
    (value.type !== "cookie" && value.type !== "bearer")
  ) {
    throw new TypeError(
      `createApiClient: options.transport must be { type: "cookie" } or { type: "bearer", getAccessToken }, received ${
        isRecord(value) ? "an object without either type" : describeType(value)
      }`
    );
  }
  const refresh = optionalFunction<RefreshSession>(
    value.refresh,
    "transport.refresh"
  );
  if (value.type === "cookie") return { type: "cookie", refresh };

  const getAccessToken = optionalFunction<BearerTransport["getAccessToken"]>(
    value.getAccessToken,
    "transport.getAccessToken"
  );
  if (getAccessToken === undefined) {
    throw new TypeError(
      "createApiClient: options.transport.getAccessToken is required for a bearer transport"
    );
  }
  return { type: "bearer", getAccessToken, refresh };
};

/** Checks the options of `createApiClient` and fills in the defaults. A wrong option is a `TypeError`. */
const readClientOptions = (options: unknown): ClientSettings => {
  if (!isRecord(options)) {
    throw new TypeError(
      `createApiClient: expected an options object with baseUrl, received ${describeType(options)}`
    );
  }
  const { userAgent, timeoutMs, retries } = options;

  const fetchFunction =
    optionalFunction<FetchLike>(options.fetch, "fetch") ??
    (globalThis.fetch as FetchLike | undefined);
  if (fetchFunction === undefined) {
    throw new TypeError(
      "createApiClient: this platform has no global fetch; pass options.fetch"
    );
  }

  if (
    userAgent !== undefined &&
    (typeof userAgent !== "string" || !HEADER_VALUE_PATTERN.test(userAgent))
  ) {
    throw new TypeError(
      `createApiClient: options.userAgent must be a header value in printable ASCII, received ${
        typeof userAgent === "string"
          ? "a string that is not one"
          : describeType(userAgent)
      }`
    );
  }

  return {
    baseUrl: readBaseUrl(options.baseUrl),
    fetch: fetchFunction,
    transport: readTransport(options.transport),
    userAgent,
    headers: readHeaders(options.headers, "createApiClient: options.headers"),
    // A limit or a count that is not one is not a setting; the documented default stands in.
    timeoutMs: isTimeout(timeoutMs) ? timeoutMs : DEFAULT_TIMEOUT_MS,
    retries:
      Number.isInteger(retries) &&
      (retries as number) >= 0 &&
      (retries as number) <= MAX_RETRIES
        ? (retries as number)
        : DEFAULT_RETRIES,
  };
};

export type {
  ApiClientOptions,
  ApiTransport,
  BearerTransport,
  ClientSettings,
  CookieTransport,
  RefreshSession,
};
export { isTimeout };
export default readClientOptions;
