import type { output, ZodType } from "zod";

import describeType from "../helpers/describe-type.helper";
import isRecord from "../helpers/is-record.helper";
import createApiError from "../shared/create-api-error";
import readApiErrorFields from "../shared/read-api-error-fields";
import { settleUnlessAborted, waitFor } from "./abortable.helper";
import type {
  ApiClientOptions,
  ApiTransport,
  BearerTransport,
} from "./client-options.helper";
import readClientOptions, { isTimeout } from "./client-options.helper";
import { RETRY_BASE_DELAY_MS, RETRY_MAX_DELAY_MS } from "./client.constants";
import exchange from "./exchange.helper";
import type { ApiHeaders } from "./headers.helper";
import readHeaders, {
  findReservedHeader,
  mergeHeaders,
} from "./headers.helper";
import interpret from "./interpret.helper";

const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

/**
 * A path from the API's root: one leading slash, no query or fragment. `//host` and `/\host`
 * are refused: under a same-origin base path they would resolve to another origin.
 */
const PATH_PATTERN = /^\/(?![/\\])[^?#]*$/;

/** An HTTP method the client sends. */
type HttpMethod = (typeof HTTP_METHODS)[number];

/** What a single call may set on top of the client's options. */
type RequestOptions = {
  /** Cancels the call: the request, the wait before a retry and the wait for a session refresh. */
  signal?: AbortSignal;
  /** How long one attempt of this call may take, in milliseconds. Default: the client's `timeoutMs`. */
  timeoutMs?: number;
  /**
   * Headers of this call, e.g. `{ "Idempotency-Key": key }`. They replace the client's headers
   * and its defaults of the same name (whatever the case); an `undefined` one is left out.
   * `Authorization` and `Cookie` are refused when the call carries the transport's credentials.
   */
  headers?: ApiHeaders;
};

/** A request to send (see `ApiClient.request`). */
type ApiRequest = {
  /** The HTTP method. Only a `GET` is sent again after a network failure. */
  method: HttpMethod;
  /** The path from the base URL, starting with a slash and without a query: `/users/42`. */
  path: string;
  /** The query parameters; an `undefined` one is left out. */
  query?: Readonly<Record<string, string | number | boolean | undefined>>;
  /** The JSON body. A `GET` has none. */
  body?: unknown;
  /**
   * Whether the request carries the transport's credentials (the bearer token or the cookies)
   * and renews the session once on a 401. Default: `true` when the client has a transport.
   */
  auth?: boolean;
};

/** `ApiClient.request`: with a schema it resolves with the validated body, without one with nothing. */
type SendApiRequest = {
  <S extends ZodType>(
    request: ApiRequest & {
      /** The schema of the successful answer; the body is validated with it. */
      schema: S;
    },
    options?: RequestOptions
  ): Promise<output<S>>;
  (request: ApiRequest, options?: RequestOptions): Promise<void>;
};

/**
 * A client of one API. `request` rejects with an `ApiError` (see `isApiError` in
 * `@handijitcom/api-client/errors`), or with a `TypeError` when the call itself is wrong.
 */
type ApiClient = {
  /**
   * Sends a request with the time limit, the retries, the transport's credentials, the session
   * refresh and the typed errors, and validates the answer against `schema`.
   */
  request: SendApiRequest;
};

/** A request with its schema, before it is checked. */
type Descriptor = ApiRequest & { schema?: ZodType };

/** A checked request, ready to be sent any number of times. */
type Prepared = {
  method: HttpMethod;
  path: string;
  url: string;
  body: string | undefined;
  schema: ZodType | undefined;
  isAuthorized: boolean;
  /** The client's and the call's headers, merged. */
  headers: Record<string, string>;
  timeoutMs: number;
  signal: AbortSignal | undefined;
};

/** What one attempt sends to prove who is calling. */
type Credentials = { token: string | undefined; withCookies: boolean };

const ANONYMOUS: Credentials = { token: undefined, withCookies: false };

const describeText = (value: unknown): string =>
  typeof value === "string" ? JSON.stringify(value) : describeType(value);

// The client reads its own errors by their fields, like every other consumer does.
const isNetworkFailure = (error: unknown): boolean =>
  readApiErrorFields(error)?.kind === "network";

const isUnauthorizedAnswer = (error: unknown): boolean => {
  const fields = readApiErrorFields(error);
  return (
    (fields?.kind === "problem" || fields?.kind === "unexpected-response") &&
    fields.status === 401
  );
};

const readToken = async (
  transport: BearerTransport
): Promise<string | undefined> => {
  const token = await transport.getAccessToken();
  return typeof token === "string" && token !== "" ? token : undefined;
};

const readCredentials = async (
  transport: ApiTransport
): Promise<Credentials> =>
  transport.type === "bearer"
    ? { token: await readToken(transport), withCookies: false }
    : { token: undefined, withCookies: true };

/**
 * Creates the client of one API. It keeps no state but the session refresh that is running,
 * opens nothing and starts no timer of its own, so a program may create as many as it likes;
 * requests that should share one refresh must share one client.
 */
const createApiClient = (options: ApiClientOptions): ApiClient => {
  const settings = readClientOptions(options);
  const { transport } = settings;

  // The only state: the refresh every request that met a 401 is waiting for, and how many
  // refreshes have succeeded (a request that started before one need not start another).
  let refreshInFlight: Promise<boolean> | undefined;
  let renewalCount = 0;

  const prepare = (
    descriptor: Descriptor,
    requestOptions: RequestOptions | undefined
  ): Prepared => {
    if (!isRecord(descriptor)) {
      throw new TypeError(
        `request: expected a request object, received ${describeType(descriptor)}`
      );
    }
    const { method, path, query, body, schema, auth } = descriptor;
    if (!HTTP_METHODS.includes(method)) {
      throw new TypeError(
        `request: method must be one of ${HTTP_METHODS.join(", ")}, received ${describeText(method)}`
      );
    }
    // The query has its own field, so that a path is one thing in every error and log line.
    if (typeof path !== "string" || !PATH_PATTERN.test(path)) {
      throw new TypeError(
        `request: path must start with a single "/" and hold no query, received ${describeText(path)}`
      );
    }
    if (query !== undefined && !isRecord(query)) {
      throw new TypeError(
        `request: query must be an object of parameters, received ${describeType(query)}`
      );
    }
    // fetch refuses a GET with a body; that would surface as a network failure and be retried.
    if (method === "GET" && body !== undefined) {
      throw new TypeError(`request: a GET has no body (${path})`);
    }
    const isAuthorized =
      auth === undefined ? transport !== undefined : auth === true;
    if (isAuthorized && transport === undefined) {
      throw new TypeError(
        `request: auth needs a transport; pass options.transport to createApiClient (${path})`
      );
    }

    const headers = mergeHeaders(
      settings.headers,
      readHeaders(requestOptions?.headers, "request: options.headers")
    );
    // The transport owns the credentials: a second set would go out beside them or replace them.
    const reserved = isAuthorized ? findReservedHeader(headers) : undefined;
    if (reserved !== undefined) {
      throw new TypeError(
        `request: ${reserved} is set by the transport; send it only with auth: false (${path})`
      );
    }

    const parameters = new URLSearchParams();
    for (const [name, value] of Object.entries(query ?? {})) {
      if (value !== undefined) parameters.append(name, String(value));
    }
    const search = parameters.toString();

    return {
      method,
      path,
      url: `${settings.baseUrl}${path}${search === "" ? "" : `?${search}`}`,
      body: body === undefined ? undefined : JSON.stringify(body),
      schema,
      isAuthorized,
      headers,
      timeoutMs: isTimeout(requestOptions?.timeoutMs)
        ? requestOptions.timeoutMs
        : settings.timeoutMs,
      signal: requestOptions?.signal,
    };
  };

  const abortError = (prepared: Prepared) => (): Error =>
    createApiError({
      kind: "aborted",
      method: prepared.method,
      path: prepared.path,
    });

  // One request with one set of credentials: sent again only when it is safe to and the
  // network failed.
  const send = async (
    prepared: Prepared,
    credentials: Credentials
  ): Promise<unknown> => {
    const { method, path, body, timeoutMs, signal } = prepared;
    const { token } = credentials;
    // The defaults, then the caller's headers, then the credentials (which no caller header
    // can name on an authorized request).
    const headers = mergeHeaders(
      {
        Accept: "application/json, application/problem+json",
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...(settings.userAgent !== undefined && {
          "User-Agent": settings.userAgent,
        }),
      },
      prepared.headers,
      token === undefined ? {} : { Authorization: `Bearer ${token}` }
    );
    // Only a GET changes nothing on the server; whether anything else arrived is not known.
    const retries = method === "GET" ? settings.retries : 0;

    for (let attempt = 0; ; attempt++) {
      try {
        const incoming = await exchange({
          fetch: settings.fetch,
          url: prepared.url,
          method,
          path,
          headers,
          body,
          credentials: credentials.withCookies ? "include" : "omit",
          timeoutMs,
          signal,
        });
        return interpret(incoming, prepared);
      } catch (error) {
        if (attempt >= retries || !isNetworkFailure(error)) throw error;
        // Exponential, capped, and jittered over its upper half so that the clients that lost
        // the network together do not come back together.
        const ceiling = Math.min(
          RETRY_MAX_DELAY_MS,
          RETRY_BASE_DELAY_MS * 2 ** attempt
        );
        await waitFor(
          ceiling * (0.5 + Math.random() / 2),
          signal,
          abortError(prepared)
        );
      }
    }
  };

  // Single flight: the requests that need a renewal at the same moment share one refresh. A
  // server that rotates refresh tokens without a grace period would end the session on a
  // second refresh in parallel, which presents a token the first has just retired.
  const renewSession = (
    prepared: Prepared,
    activeTransport: ApiTransport
  ): Promise<boolean> => {
    const { refresh } = activeTransport;
    if (refresh === undefined) return Promise.resolve(false);
    // A call that is already cancelled must not start a refresh nobody asked for.
    if (prepared.signal?.aborted === true) {
      return Promise.reject(abortError(prepared)());
    }
    refreshInFlight ??= Promise.resolve()
      .then(() => refresh())
      .then((isRenewed) => {
        if (isRenewed !== true) return false;
        renewalCount++;
        return true;
      })
      .finally(() => {
        refreshInFlight = undefined;
      });
    return settleUnlessAborted(
      refreshInFlight,
      prepared.signal,
      abortError(prepared)
    );
  };

  const sendAuthorized = async (
    prepared: Prepared,
    activeTransport: ApiTransport
  ): Promise<unknown> => {
    let credentials = await readCredentials(activeTransport);
    let hasRenewed = false;
    // No access token, e.g. right after a start with only a stored refresh token: renew first
    // instead of sending a request that can only be refused.
    if (activeTransport.type === "bearer" && credentials.token === undefined) {
      hasRenewed = true;
      if (await renewSession(prepared, activeTransport)) {
        credentials = await readCredentials(activeTransport);
      }
    }
    const renewalsBefore = renewalCount;

    try {
      return await send(prepared, credentials);
    } catch (error) {
      if (!isUnauthorizedAnswer(error)) throw error;
      const current = await readCredentials(activeTransport);
      // Another request renewed the session while this one was on its way (or the caller put
      // a new token in place): use the new credentials, do not renew again.
      const isRenewedMeanwhile =
        renewalCount !== renewalsBefore || current.token !== credentials.token;
      if (isRenewedMeanwhile) return send(prepared, current);
      if (hasRenewed || !(await renewSession(prepared, activeTransport))) {
        throw error;
      }
      // Once. A second 401 is the answer.
      return send(prepared, await readCredentials(activeTransport));
    }
  };

  // async, so that a wrong request (a bug in the caller) is a rejection like every other failure:
  // one `catch` sees them all.
  const request = (async (
    descriptor: Descriptor,
    requestOptions?: RequestOptions
  ): Promise<unknown> => {
    const prepared = prepare(descriptor, requestOptions);
    return prepared.isAuthorized && transport !== undefined
      ? sendAuthorized(prepared, transport)
      : send(prepared, ANONYMOUS);
  }) as SendApiRequest;

  return { request };
};

export type {
  ApiClient,
  ApiRequest,
  HttpMethod,
  RequestOptions,
  SendApiRequest,
};
export default createApiClient;
