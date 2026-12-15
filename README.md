# @handijitcom/api-client

[![npm version](https://img.shields.io/npm/v/@handijitcom/api-client.svg)](https://www.npmjs.com/package/@handijitcom/api-client)
[![npm downloads](https://img.shields.io/npm/dm/@handijitcom/api-client.svg)](https://www.npmjs.com/package/@handijitcom/api-client)
[![license](https://img.shields.io/npm/l/@handijitcom/api-client.svg)](./LICENSE)

A typed `fetch` client for Han Dijit services and the projects built on them. Every answer is
validated against a Zod schema, every failure is a typed `ApiError` (RFC 9457 problem details
and five other kinds) that survives Electron IPC, and the same client works in a browser page
behind a same-origin BFF (httpOnly cookies) and in Electron's main process or a server (bearer
tokens with a single-flight refresh). PKCE and semantic version helpers come with it.

- **No runtime dependency.** `zod` (`^4`) is a peer dependency, and only the main entry uses it.
- **Four entry points.** `.` (the client, 10.61 kB gzipped), `/errors` (3.07 kB), `/pkce`
  (2.89 kB) and `/version` (2.36 kB). The last three load without Zod and without the client;
  a build check fails when one of them imports anything.
- **One code base for Node 24+, Electron, the browser and React Native (Hermes)**, on `fetch`,
  WebCrypto (or injected cryptography on Hermes) and the web globals that come with them. A lint
  rule keeps `node:*`, `process`, `Buffer`, `window` and `document` out of the source.
- **Two transports, one refresh.** Concurrent requests that meet a 401 share one call of your
  `refresh()` hook and are each sent again once.
- **ES modules and CommonJS**, with types for both (`attw` green in every resolution mode).
  Side-effect free.
- **371 tests, 100% coverage** (statements, branches, functions, lines).

Ported from `@handijit/core` 1.1.0; see [Migrating from @handijit/core](#migrating-from-handijitcore).

## Table of contents

- [Requirements](#requirements)
- [Environments](#environments)
- [Installation](#installation)
- [Quick start](#quick-start)
- [When to use it](#when-to-use-it)
- [API reference](#api-reference)
- [Guides](#guides)
- [Semantics](#semantics)
- [Bundle size](#bundle-size)
- [TypeScript](#typescript)
- [FAQ and troubleshooting](#faq-and-troubleshooting)
- [Migrating from @handijit/core](#migrating-from-handijitcore)
- [Contributing](#contributing)
- [Releasing](#releasing)
- [License](#license)

## Requirements

- Node.js 24 or newer, Electron, or an evergreen browser.
- `zod` 4 for the main entry. `/errors`, `/pkce` and `/version` need nothing.
- WebCrypto for `/pkce` (a browser exposes it in secure contexts only), or the cryptography you
  pass as `options.crypto` (React Native).

## Environments

| Environment                        | Entries                                   | Notes                                                                                                                                                                                     |
| ---------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js 24+                        | all                                       |                                                                                                                                                                                           |
| Electron (main, preload, renderer) | all; a preload takes no Zod entry         |                                                                                                                                                                                           |
| Evergreen browsers                 | all                                       | `/pkce` on WebCrypto needs a secure context (https or localhost).                                                                                                                         |
| React Native (Hermes)              | all (`.`, `/errors`, `/pkce`, `/version`) | Hermes has no WebCrypto: pass `options.crypto` to `createCodeVerifier`, `createState` and `codeChallengeOf` (1.2), see [React Native sign-in with PKCE](#react-native-sign-in-with-pkce). |

What the React Native claim rests on: the source reaches no DOM global, nothing of Node, no
`Intl`, no `FormData` and no `URL.createObjectURL`; the client needs only `fetch`,
`AbortController`, `URL`, `URLSearchParams`, `TextEncoder` and timers, which React Native has. A
test (`__tests__/react-native.test.ts`) walks each entry's imports and fails if one reaches what
Hermes lacks, and runs `/pkce` with `globalThis.crypto` removed. Caveats:

- React Native's `fetch` (the `whatwg-fetch` polyfill) turns `cache: "no-store"`, which the client sends, into an extra
  `_=<timestamp>` query parameter on `GET` and `HEAD` requests. Servers that ignore unknown
  parameters (Spring does) are unaffected.
- `loopbackRedirectUri` is for a desktop program's loopback listener; a mobile app returns
  through a universal link / app link or its own scheme instead.

## Installation

```sh
npm install @handijitcom/api-client zod
# yarn add @handijitcom/api-client zod
# pnpm add @handijitcom/api-client zod
```

## Quick start

```ts
import { z } from "zod";
import { createApiClient } from "@handijitcom/api-client";
import { isApiError, isUnauthorized } from "@handijitcom/api-client/errors";

const client = createApiClient({
  baseUrl: "/api", // a page behind a same-origin BFF
  transport: { type: "cookie" },
});

const user = z.object({ id: z.number(), name: z.string() });

try {
  const me = await client.request({ method: "GET", path: "/me", schema: user });
  console.log(me.name); // typed: string
} catch (error) {
  if (isUnauthorized(error)) redirectToSignIn();
  else if (isApiError(error) && error.kind === "problem")
    showMessage(error.detail);
  else throw error;
}
```

## When to use it

Use it to talk to a JSON API that answers errors as RFC 9457 problem details, from a page, an
Electron program or a Node service, when you want every answer validated and every failure
typed. Do not use it for streaming, file uploads or non-JSON bodies: it reads the whole answer
as text and parses JSON.

## API reference

### `.`: the client

#### `createApiClient(options): ApiClient`

| Option      | Type           | Default      | Description                                                                                          |
| ----------- | -------------- | ------------ | ---------------------------------------------------------------------------------------------------- |
| `baseUrl`   | `string`       | required     | An absolute http(s) URL (`https://api.example.com/v1`) or, in a browser, a same-origin path (`/api`) |
| `transport` | `ApiTransport` | none         | How authorized requests prove who is calling (below); without one every request is anonymous         |
| `fetch`     | `FetchLike`    | global fetch | The `fetch` to send with; pass `net.fetch` in Electron's main process                                |
| `userAgent` | `string`       | none         | The `User-Agent` header (printable ASCII); a browser ignores it                                      |
| `headers`   | `ApiHeaders`   | none         | Headers sent with every request (see [Custom headers](#custom-headers))                              |
| `timeoutMs` | `number`       | `15000`      | The limit of one attempt, body included; a value that is not 1 to 2³¹−1 ms falls back to the default |
| `retries`   | `number`       | `2`          | How many times a `GET` is sent again after a network failure (0 to 5)                                |

A wrong option throws a `TypeError` at once. The base URL must not hold a query, a fragment or
credentials.

`ApiTransport` is one of:

| Transport                                      | Authorized requests send                               | Use it for                                 |
| ---------------------------------------------- | ------------------------------------------------------ | ------------------------------------------ |
| `{ type: "cookie", refresh? }`                 | `credentials: "include"`, no `Authorization`           | a page behind a same-origin BFF (httpOnly) |
| `{ type: "bearer", getAccessToken, refresh? }` | `Authorization: Bearer <token>`, `credentials: "omit"` | Electron main, a server, any token holder  |

- `getAccessToken(): string | undefined | Promise<…>` is read before every authorized request.
  An empty or missing token makes the client call `refresh()` first.
- `refresh(): boolean | Promise<boolean>` renews the session and resolves `true` when it did.
  The client calls it on a 401, once for every 401 of the same moment, and then sends each
  request again once. `false` (or anything but `true`) throws the 401; an error it throws is
  passed on as it is.

#### `client.request(request, options?)`

| Field    | Type                                                       | Default                 | Description                                               |
| -------- | ---------------------------------------------------------- | ----------------------- | --------------------------------------------------------- |
| `method` | `"GET" \| "POST" \| "PUT" \| "PATCH" \| "DELETE"`          | required                | Only a `GET` is ever sent twice                           |
| `path`   | `string`                                                   | required                | From the base URL: `/users/42`; no query, no `//` start   |
| `query`  | `Record<string, string \| number \| boolean \| undefined>` | none                    | `undefined` members are left out                          |
| `body`   | `unknown`                                                  | none                    | Sent as JSON; a `GET` has none                            |
| `schema` | `ZodType`                                                  | none                    | Validates the answer; without it the call resolves `void` |
| `auth`   | `boolean`                                                  | `true` with a transport | Send the transport's credentials and refresh on a 401     |

`options` takes `signal` (an `AbortSignal`), `timeoutMs` and `headers` (see below). The promise
resolves with `z.output` of the schema and rejects with an `ApiError`, or with a `TypeError` for a
wrong call.

#### Custom headers

`ApiHeaders` is `Readonly<Record<string, string | undefined>>`; an `undefined` value is left out.

```ts
const api = createApiClient({
  baseUrl: "/api",
  transport: { type: "cookie" },
  headers: { "Accept-Language": "tr" },
});

await api.request(
  { method: "POST", path: "/orders", body: cart, schema: orderSchema },
  { headers: { "Idempotency-Key": crypto.randomUUID() } }
);
```

- Merge order: the client's defaults (`Accept`, `Content-Type`, `User-Agent`) → the client's
  `headers` → the call's `headers` → the transport's `Authorization`. A later header replaces an
  earlier one of the same name whatever its case, so a name is never sent twice.
- `Authorization` and `Cookie` (any case) are reserved on an authorized call: the transport sends
  the credentials, so a call that carries them and also names one of these headers rejects with
  a `TypeError` before anything is sent. An anonymous call (`auth: false`, or a client without a
  transport) may send its own, e.g. `Authorization: Basic …` to a third-party endpoint.
- Names must be RFC 9110 tokens and values printable ASCII; one name given twice in one set (in
  two spellings) is refused. A wrong client set throws at `createApiClient`, a wrong call set
  rejects. Error messages name the header, never its value.
- A retried `GET` and a request sent again after a refresh carry the same headers, so an
  `Idempotency-Key` stays the same across those attempts. A browser drops the headers it
  forbids (`Cookie`, `User-Agent`, …) on its own.

#### `getUpdatePolicy(client, path, options?): Promise<UpdatePolicy>`

`GET path` validated with `updatePolicySchema`. `options` takes `query`, `auth` (default
`false`: a policy is public), `signal`, `timeoutMs` and `headers`.

```ts
const policy = await getUpdatePolicy(
  client,
  "/api/public/products/my-app/update-policy",
  {
    query: { os: "windows", arch: "x64" },
  }
);
evaluateUpdatePolicy("1.3.0", policy); // "update-available"
```

#### `updatePolicySchema`

`latestVersion` (required) and `minSupportedVersion` are versions as `parseVersion` reads them,
`publishedAt` an ISO-8601 moment with an offset; `product`, `os`, `arch` and `channel` are
optional strings, so a value this package does not know is not a contract error.

### `/errors`: the error model

| Export                           | Description                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------- |
| `isApiError(value)`              | Whether a value is an `ApiError`, thrown or in its plain form; reads the shape, not the prototype |
| `hasErrorCode(value, code)`      | Whether a value is a `problem` with that `code` (known or not)                                    |
| `isUnauthorized(value)`          | Every 401, with a problem body or without one                                                     |
| `isRateLimited(value)`           | Every 429; read `error.retryAfterSeconds`                                                         |
| `readApiErrorFields(value)`      | A copy of the known fields, or `undefined`; never throws                                          |
| `createApiError(fields, cause?)` | A real `Error` carrying the fields (for test doubles, a BFF that rethrows)                        |
| `serializeApiError(error)`       | The plain form: JSON values only, survives IPC, `postMessage` and `JSON.stringify`                |
| `deserializeApiError(value)`     | A real `Error` again on the other side                                                            |
| `ERROR_CODES`, `API_ERROR_NAME`  | The generic codes by name; the `name` brand (`"HandijitApiError"`)                                |

`ApiError` is a union on `kind`:

| `kind`                | When                                                   | Fields beyond `method`, `path`, `message`                                            |
| --------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `problem`             | an error status with a JSON object body (RFC 9457)     | `status`, `code?`, `title?`, `detail?`, `fields`, `extensions`, `retryAfterSeconds?` |
| `unexpected-response` | an error status without one, or a success without JSON | `status`, `contentType?`, `retryAfterSeconds?`                                       |
| `contract`            | a success that does not match the schema               | `status`, `issues` (at most 10 `{ path, message }`, never the value)                 |
| `network`             | no answer: offline, DNS, refused                       | `reason?`                                                                            |
| `timeout`             | no complete answer within the limit                    | `timeoutMs`                                                                          |
| `aborted`             | the caller's signal aborted                            | none                                                                                 |

`detail` is the only text meant for the user; `message` is an English summary for logs.

### `/pkce`: sign-in values

| Export                                | Description                                                                         |
| ------------------------------------- | ----------------------------------------------------------------------------------- |
| `createCodeVerifier(options?)`        | 43 characters of unpadded base64url from 32 secure random bytes (RFC 7636 §4.1)     |
| `codeChallengeOf(verifier, options?)` | `Promise<string>`: the S256 challenge; a verifier outside RFC 7636 is a `TypeError` |
| `createState(options?)`               | 22 characters of unpadded base64url, for CSRF protection of the redirect            |
| `loopbackRedirectUri(port)`           | `http://127.0.0.1:<port>/callback`; a port outside 1024–65535 is a `RangeError`     |
| `isLoopbackRedirectUri(v)`            | Whether a value is exactly that shape (no `localhost`, no query, no leading zero)   |

`options.crypto` (1.2, type `PkceCrypto`) replaces WebCrypto: `{ randomBytes(byteCount) }`
returning that many secure random bytes (`Uint8Array` or `ArrayBuffer`) and
`{ sha256(data) }` resolving to the 32-byte digest. Without it the functions use
`globalThis.crypto`. A malformed option is a `TypeError`; a source that returns the wrong number
of bytes is an `Error`, never a shorter value (fail closed). Types: `PkceCrypto`, `PkceOptions`.

### `/version`: versions and the update decision

| Export                                  | Description                                                                                                      |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `parseVersion(value)`                   | `{ major, minor, patch, prerelease }` or `undefined`; SemVer 2.0.0 without `v` and build metadata                |
| `isVersion(value)`                      | Whether `parseVersion` reads it                                                                                  |
| `compareVersions(left, right)`          | `-1 \| 0 \| 1` by precedence; a sort comparator; a non-version is a `TypeError`                                  |
| `evaluateUpdatePolicy(current, policy)` | `"update-required"` below `minSupportedVersion`, `"update-available"` below `latestVersion`, else `"up-to-date"` |

## Guides

### Electron: main process with bearer tokens

```ts
import { net } from "electron";
import { createApiClient } from "@handijitcom/api-client";

const client = createApiClient({
  baseUrl: "https://api.example.com",
  fetch: (url, init) => net.fetch(url, init), // honours the system proxy and certificates
  userAgent: `my-app/${app.getVersion()} (${process.platform}; ${process.arch})`,
  transport: {
    type: "bearer",
    getAccessToken: () => tokens.access,
    refresh: async () => {
      const renewed = await renewWithStoredRefreshToken(); // your code
      if (renewed === undefined) return false;
      tokens.access = renewed.accessToken;
      return true;
    },
  },
});
```

Keep one client per session: requests share a refresh only when they share a client. A server
that rotates refresh tokens without a grace period would end the session on a second refresh
in parallel; the single flight prevents that.

### Across IPC

A thrown error arrives in the renderer as a bare message. Send the plain form:

```ts
// main
import { isApiError, serializeApiError } from "@handijitcom/api-client/errors";

ipcMain.handle("orders:list", async () => {
  try {
    return { ok: true, value: await listOrders() };
  } catch (error) {
    if (isApiError(error))
      return { ok: false, error: serializeApiError(error) };
    throw error;
  }
});

// renderer
import {
  deserializeApiError,
  isRateLimited,
} from "@handijitcom/api-client/errors";

const result = await window.desktop.invoke("orders:list");
if (!result.ok) {
  if (isRateLimited(result.error)) retryIn(result.error.retryAfterSeconds);
  else throw deserializeApiError(result.error);
}
```

### Desktop sign-in with PKCE and a loopback redirect

```ts
import {
  codeChallengeOf,
  createCodeVerifier,
  createState,
  loopbackRedirectUri,
} from "@handijitcom/api-client/pkce";

const verifier = createCodeVerifier();
const state = createState();
const redirectUri = loopbackRedirectUri(port); // the port your listener really bound
const challenge = await codeChallengeOf(verifier);
// open the sign-in page with challenge, state and redirectUri; on the callback compare the
// state, then exchange the code with the verifier through client.request.
```

### React Native sign-in with PKCE

Hermes has no WebCrypto, so the random bytes and the hash come from the app's native module
(iOS `SecRandomCopyBytes` and CommonCrypto, Android `SecureRandom` and `MessageDigest`), through
its wrapper in `src/native`. Never patch `globalThis.crypto` and never use `Math.random`.

```ts
import type { PkceCrypto } from "@handijitcom/api-client/pkce";
import {
  codeChallengeOf,
  createCodeVerifier,
  createState,
} from "@handijitcom/api-client/pkce";

import nativeCrypto from "@/native/crypto"; // your Turbo Native Module's wrapper

const crypto: PkceCrypto = {
  randomBytes: (byteCount) => nativeCrypto.randomBytes(byteCount),
  sha256: (data) => nativeCrypto.sha256(data),
};

const verifier = createCodeVerifier({ crypto });
const state = createState({ crypto });
const challenge = await codeChallengeOf(verifier, { crypto });
// open the system browser (ASWebAuthenticationSession / Custom Tabs) with challenge and state;
// on the return compare the state, then exchange the code with the verifier.
```

## Semantics

| What happens                              | `GET`                                                   | Everything else       |
| ----------------------------------------- | ------------------------------------------------------- | --------------------- |
| Network failure                           | sent again, `retries` times, then `network`             | `network`, sent once  |
| No answer within `timeoutMs`              | `timeout`, not sent again                               | `timeout`             |
| The caller's signal aborts                | `aborted`, at once, also between two attempts           | `aborted`             |
| 2xx matching the schema                   | the validated body (unknown fields dropped)             | the same              |
| 2xx not matching the schema               | `contract`                                              | `contract`            |
| 2xx without JSON where a body is promised | `unexpected-response`                                   | `unexpected-response` |
| 2xx without a schema                      | `void`; the body is read but not interpreted            | the same              |
| 4xx/5xx with a JSON object                | `problem`                                               | `problem`             |
| 4xx/5xx without one (empty, HTML, a list) | `unexpected-response`                                   | `unexpected-response` |
| 401 on an authorized call                 | one shared `refresh()`, then sent again once            | the same              |
| 401 on an anonymous call                  | thrown as it is                                         | thrown as it is       |
| 429, 5xx                                  | thrown (429 with `retryAfterSeconds`), never sent again | the same              |

- The waits before a retry are 300, 600, 1200, 2000 and 2000 ms, each jittered down to as
  little as half.
- `timeoutMs` is per attempt and covers the body: a server that sends headers and then stalls
  times out.
- `Retry-After` is read as whole seconds or as an HTTP date; anything else is ignored. The
  client never waits on it by itself.
- Requests go out with `cache: "no-store"`. Cookies travel only on authorized requests of the
  cookie transport.
- A 401 that arrives after another request already renewed the session (or after you put a new
  token in place) is sent again with the new credentials without a second refresh.
- Programmer errors throw a `TypeError` or `RangeError` naming the function, what it expected
  and the type it received (never the value, which may be a secret). From `request` they arrive
  as a rejection, so one `catch` sees everything.

## Bundle size

`npm run size` (unminified output; Zod not included, it is the consumer's):

| File                | Raw      | Gzip     | Brotli  |
| ------------------- | -------- | -------- | ------- |
| `build/index.mjs`   | 36.84 kB | 10.61 kB | 9.16 kB |
| `build/errors.mjs`  | 10.41 kB | 3.07 kB  | 2.57 kB |
| `build/pkce.mjs`    | 8.24 kB  | 2.89 kB  | 2.46 kB |
| `build/version.mjs` | 6.39 kB  | 2.36 kB  | 1.97 kB |

| Consumer                             | Resolves to                                   |
| ------------------------------------ | --------------------------------------------- |
| `import`                             | `build/<entry>.mjs` and `build/<entry>.d.mts` |
| `require`                            | `build/<entry>.cjs` and `build/<entry>.d.ts`  |
| TypeScript (old `node10` resolution) | `typesVersions` maps the subpaths             |

There is no `<script>` build. A client keeps one thing in memory, the refresh that is running,
and no call leaves a timer or a listener on the caller's signal behind (tested over a thousand
requests under one signal).

## TypeScript

- `client.request` returns `Promise<z.output<typeof schema>>`, and `Promise<void>` without a schema.
- `ApiError` is a discriminated union on `kind`; the guards narrow (`hasErrorCode(e, "CONFLICT")`
  gives `ApiProblemError & { code: "CONFLICT" }`).
- `error.code` is `ErrorCode | (string & {})`: the known codes autocomplete, any other is
  still a string.
- A bearer transport without `getAccessToken` does not compile; neither does an unknown method.
- `ApiHeaders` takes text values (or `undefined` to leave a header out); a number does not
  compile.

## FAQ and troubleshooting

**Why is a 401 `unexpected-response` and not `problem`?** Many servers refuse a missing or
expired token before any handler runs and write no body. `isUnauthorized(error)` is true for
both.

**Every request fails as `network` in Electron behind a proxy.** Pass `fetch: net.fetch`;
Node's global `fetch` ignores the system's proxy settings and certificate store.

**The `User-Agent` does not arrive in a page.** Browsers control that header. Set it from a
main process or a server only.

**Cookies are not sent.** Use `transport: { type: "cookie" }` and make sure the request is not
marked `auth: false`. Cross-origin cookies also need the server's CORS to allow credentials; a
same-origin BFF avoids that.

**`WebCrypto (globalThis.crypto.subtle) is not available`.** The page is not a secure context;
serve it over `https://` (or a custom protocol in Electron).

**A `contract` error in production.** The service and your schema disagree. `error.issues`
names the fields. Fix the schema or the service; do not catch and ignore it.

## Migrating from @handijit/core

`@handijitcom/api-client` 1.0.0 is the generic part of `@handijit/core` 1.1.0.

| `@handijit/core` 1.1.0                                                       | `@handijitcom/api-client` 1.0.0                                     |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `createApiClient()` talks to `https://api.handijit.com` by default           | `baseUrl` is required                                               |
| `getAccessToken` and `refreshSession` options                                | `transport: { type: "bearer", getAccessToken, refresh }`            |
| always `credentials: "omit"`                                                 | `transport: { type: "cookie" }` sends cookies (same-origin BFF)     |
| `auth: true` per request (default `false`)                                   | `auth` defaults to `true` when the client has a transport           |
| typed endpoint methods (`issueLicense`, `refresh`, `getCurrentUser`, …)      | `client.request({ method, path, schema })`                          |
| `client.getUpdatePolicy({ product, os, arch, channel })`                     | `getUpdatePolicy(client, path, { query })`                          |
| `.` re-exported the errors, PKCE and versions                                | import them from `/errors`, `/pkce`, `/version`                     |
| `/license`, `verifyLicense`, `PRODUCTION_LICENSE_KEYS`, `hashDeviceId`, …    | removed                                                             |
| `isTrialExpired`, `isSubscriptionDeviceMismatch`, `readBoundDevice`          | removed; use `hasErrorCode(error, "…")`                             |
| account, auth, license and plan schemas; `OPERATING_SYSTEMS` and other enums | removed; `updatePolicySchema` takes the platform members as strings |
| `PRODUCTION_BASE_URL`                                                        | removed                                                             |

## Contributing

```sh
npm install
npm run verify      # lint + format, type-check, 371 tests with 100% coverage, build,
                    # entry import check, size budgets, publint + attw
npm run test:smoke  # install the packed tarball in a clean project and load every entry
```

The ESLint, Prettier, TypeScript and Vitest settings come from
[`@handijitcom/config`](https://github.com/handijit/config)'s library presets; `eslint.config.mjs`
adds only the platform and entry-boundary rules. CI runs the gate on Node 24 (the engines floor)
and 26 (the Active LTS).

## Releasing

1. Add a `## [x.y.z]` section to `CHANGELOG.md`.
2. Bump `version` in `package.json`.
3. Push to `master`. `publish.yml` runs the same gates, smoke-tests the packed tarball (every
   entry, ESM and CommonJS), publishes with provenance using the `NPM_ACCESS_TOKEN` repository
   secret, tags `v<version>` and creates the GitHub Release. A push without a new version is a
   no-op.

## License

[MIT](./LICENSE)
