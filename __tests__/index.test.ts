import { describe, expect, test } from "vitest";

import * as main from "../lib/index";
import * as errors from "../lib/errors";
import * as pkce from "../lib/pkce";
import * as version from "../lib/version";
import { fetchReturning, json } from "./support/http";

const EXPECTED_EXPORTS = {
  ".": ["createApiClient", "getUpdatePolicy", "updatePolicySchema"],
  "./errors": [
    "API_ERROR_NAME",
    "ERROR_CODES",
    "createApiError",
    "deserializeApiError",
    "hasErrorCode",
    "isApiError",
    "isRateLimited",
    "isUnauthorized",
    "readApiErrorFields",
    "serializeApiError",
  ],
  "./pkce": [
    "codeChallengeOf",
    "createCodeVerifier",
    "createState",
    "isLoopbackRedirectUri",
    "loopbackRedirectUri",
  ],
  "./version": [
    "compareVersions",
    "evaluateUpdatePolicy",
    "isVersion",
    "parseVersion",
  ],
} as const;

const ENTRIES = {
  ".": main,
  "./errors": errors,
  "./pkce": pkce,
  "./version": version,
};

describe("public entry points", () => {
  test.each(Object.entries(ENTRIES))(
    "%s should expose exactly the documented surface",
    (entry, api) => {
      expect(Object.keys(api).sort()).toEqual(
        [...EXPECTED_EXPORTS[entry as keyof typeof EXPECTED_EXPORTS]].sort()
      );
    }
  );

  test("should work together through the entries", async () => {
    const fetch = fetchReturning(() =>
      json(200, { latestVersion: "1.4.0", minSupportedVersion: "1.2.0" })
    );
    const client = main.createApiClient({
      baseUrl: "https://api.example.com",
      fetch,
    });
    const policy = await main.getUpdatePolicy(client, "/update-policy");
    expect(version.evaluateUpdatePolicy("1.1.0", policy)).toBe(
      "update-required"
    );

    const failing = main.createApiClient({
      baseUrl: "https://api.example.com",
      fetch: fetchReturning(() => json(404, { code: "RELEASE_NOT_FOUND" })),
    });
    const error = await main
      .getUpdatePolicy(failing, "/update-policy")
      .catch((caught: unknown) => caught);
    expect(
      errors.hasErrorCode(error, errors.ERROR_CODES.RELEASE_NOT_FOUND)
    ).toBe(true);
    expect(
      errors.isApiError(
        errors.deserializeApiError(
          JSON.parse(JSON.stringify(errors.serializeApiError(error as never)))
        )
      )
    ).toBe(true);

    expect(pkce.isLoopbackRedirectUri(pkce.loopbackRedirectUri(5000))).toBe(
      true
    );
  });
});
