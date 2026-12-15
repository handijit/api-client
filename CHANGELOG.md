# Changelog

All notable changes to this package are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the package follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.2.0] - 2026-12-15

### Added

- `/pkce`: an `options.crypto` (`PkceCrypto`: `randomBytes`, `sha256`) on `createCodeVerifier`,
  `createState` and `codeChallengeOf` replaces WebCrypto, for React Native's Hermes, which has
  none: the app passes its native module's secure random source and SHA-256. A malformed option
  is a `TypeError`; a source that returns the wrong number of bytes fails the call. Without the
  option nothing changes. Types `PkceCrypto` and `PkceOptions` in `/pkce`.
- React Native (Hermes) is a supported environment for every entry: a README "Environments"
  table with its caveats, and a test that walks each entry's imports and fails on a DOM global,
  Node, `Intl`, `FormData`, `URL.createObjectURL` or WebCrypto outside the fallback, and runs
  `/pkce` without `globalThis.crypto`.

## [1.1.0] - 2026-11-28

### Added

- Custom headers: `headers` in the options of `client.request(...)` (e.g. `Idempotency-Key`)
  and in `createApiClient` options for every request. They are merged after the defaults
  (`Accept`, `Content-Type`, `User-Agent`), the call's over the client's, case-insensitively,
  and an `undefined` value is left out. `getUpdatePolicy` passes `headers` on.
- `Authorization` and `Cookie` are reserved on an authorized request: naming one there rejects
  with a `TypeError` instead of sending a second set of credentials. Anonymous requests may send
  their own.
- `ApiHeaders` type in the main entry.

## [1.0.0] - 2026-11-27

First release. Ported from `@handijit/core` 1.1.0 (deprecated): its generic client, error
model, PKCE and version code, with the Han Dijit subscription product parts removed and a
transport adapter added. See "Migrating from @handijit/core" in the README.

### Added

- Transports: `{ type: "cookie", refresh? }` for a page behind a same-origin BFF with httpOnly
  cookies (`credentials: "include"`, no token) and `{ type: "bearer", getAccessToken,
refresh? }` for bearer tokens. Concurrent 401s share one `refresh()` call (single flight) and
  each request is sent again once; a 401 that arrives after another request renewed the
  session is sent again without a second refresh.
- `baseUrl` may be a same-origin path (`/api`) for browser use.
- `getUpdatePolicy(client, path, options)`: the update policy request, with the path and query
  given by the caller.
- `createApiError` and `readApiErrorFields` are public in `/errors`.
- A build check (`scripts/verify-build.mjs`): each entry imports only what its process can
  load, and ESM and CommonJS export the same names.

### Changed

- Package name `@handijit/core` → `@handijitcom/api-client`; Node 24 or newer.
- `baseUrl` is a required option; there is no built-in base URL.
- `getAccessToken` and `refreshSession` moved into `transport`; `auth` defaults to `true` when
  the client has a transport, and `auth: true` without one is a `TypeError`.
- The client has `request` only; the typed endpoint methods are gone.
- The main entry exports the client only; the error model, PKCE and versions come from
  `/errors`, `/pkce` and `/version`.
- `updatePolicySchema` needs only `latestVersion`; `product`, `os`, `arch` and `channel` are
  optional strings instead of closed lists.
- `evaluateUpdatePolicy` checks every version before comparing and names the argument that is
  wrong (`evaluateUpdatePolicy: policy.latestVersion must be …`).

### Removed

- `/license` (`verifyLicense`, `PRODUCTION_LICENSE_KEYS`, `hashDeviceId`,
  `licenseKeysFromJwks`, `evaluateClockSkew`).
- `isTrialExpired`, `isSubscriptionDeviceMismatch`, `readBoundDevice`.
- The account, auth, license and plan schemas and their types; `OPERATING_SYSTEMS`,
  `ARCHITECTURES`, `RELEASE_CHANNELS`, `LICENSE_PLANS`, `PLAN_INTERVALS`, `USER_ROLES`;
  `PRODUCTION_BASE_URL`.
- Error codes that only those endpoints used: `INVALID_CREDENTIALS`, `WEAK_PASSWORD`,
  `EMAIL_IN_USE`, `EMAIL_CHANGE_NOT_ALLOWED`, `DESKTOP_CODE_INVALID`, `TRIAL_NOT_AVAILABLE`,
  `TRIAL_EXPIRED`, `SUBSCRIPTION_REQUIRED`, `SUBSCRIPTION_DEVICE_MISMATCH`,
  `PAYMENTS_UNAVAILABLE`.

### Fixed

- A `timeoutMs` above 2³¹−1 ms timed every request out at once (timers fire such a delay
  after 1 ms); it now falls back to the default.
- A `GET` with a body was reported as a `network` failure and retried; it is now a
  `TypeError` before anything is sent.
- A base URL ending in a bare `?` was accepted and swallowed every path; a base URL with
  credentials (`https://user:pass@…`) is refused too.
- A path starting with `//` or `/\` is refused: under a same-origin base path it would reach
  another origin.
- A `timeout` error with a `NaN`, zero or negative limit passed `isApiError` but did not
  survive JSON.

[Unreleased]: https://github.com/handijit/api-client/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/handijit/api-client/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/handijit/api-client/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/handijit/api-client/releases/tag/v1.0.0
