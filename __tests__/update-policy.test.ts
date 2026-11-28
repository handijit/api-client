import { describe, expect, test } from "vitest";

import createApiClient from "../lib/client/create-api-client";
import getUpdatePolicy from "../lib/update-policy/get-update-policy";
import { updatePolicySchema } from "../lib/update-policy/update-policy.schemas";
import { fetchReturning, hangingFetch, initOf, json } from "./support/http";

const BASE_URL = "https://api.example.com";
const PATH = "/api/public/products/my-app/update-policy";
const POLICY = {
  product: "my-app",
  os: "windows",
  arch: "x64",
  channel: "stable",
  latestVersion: "1.4.0",
  minSupportedVersion: "1.2.0",
  publishedAt: "2026-11-10T09:00:00.512Z",
};

describe("updatePolicySchema", () => {
  test("should accept a full policy and drop unknown members", () => {
    expect(updatePolicySchema.parse({ ...POLICY, notes: "x" })).toEqual(POLICY);
  });

  test("should need only the latest version", () => {
    expect(updatePolicySchema.parse({ latestVersion: "2.0.0-rc.1" })).toEqual({
      latestVersion: "2.0.0-rc.1",
    });
  });

  test("should take a platform value it does not know yet", () => {
    expect(
      updatePolicySchema.safeParse({
        ...POLICY,
        os: "linux",
        channel: "nightly",
      }).success
    ).toBe(true);
  });

  test.each([
    ["no latest version", { minSupportedVersion: "1.0.0" }],
    ["a latest version that is not one", { latestVersion: "v1.4.0" }],
    [
      "a floor that is not a version",
      { latestVersion: "1.4.0", minSupportedVersion: "1.2" },
    ],
    [
      "a moment without an offset",
      { latestVersion: "1.4.0", publishedAt: "2026-11-10T09:00:00" },
    ],
  ])("should refuse %s", (_label, policy) => {
    expect(updatePolicySchema.safeParse(policy).success).toBe(false);
  });
});

describe("getUpdatePolicy", () => {
  test("should GET the path with the query and validate the answer", async () => {
    const fetch = fetchReturning(() => json(200, POLICY));
    const client = createApiClient({ baseUrl: BASE_URL, fetch });
    await expect(
      getUpdatePolicy(client, PATH, {
        query: { os: "windows", arch: "x64", channel: undefined },
      })
    ).resolves.toEqual(POLICY);
    expect(fetch.mock.calls[0]?.[0]).toBe(
      `${BASE_URL}${PATH}?os=windows&arch=x64`
    );
    expect(initOf(fetch).method).toBe("GET");
  });

  test("should not send the transport's credentials unless asked to", async () => {
    const fetch = fetchReturning(() => json(200, POLICY));
    const client = createApiClient({
      baseUrl: BASE_URL,
      fetch,
      transport: { type: "bearer", getAccessToken: () => "t" },
    });
    await getUpdatePolicy(client, PATH);
    expect(initOf(fetch, 0).headers).not.toHaveProperty("Authorization");
    await getUpdatePolicy(client, PATH, { auth: true });
    expect(initOf(fetch, 1).headers.Authorization).toBe("Bearer t");
  });

  test("should pass the headers on", async () => {
    const fetch = fetchReturning(() => json(200, POLICY));
    await getUpdatePolicy(createApiClient({ baseUrl: BASE_URL, fetch }), PATH, {
      headers: { "X-Install-Id": "i-1" },
    });
    expect(initOf(fetch).headers["X-Install-Id"]).toBe("i-1");
  });

  test("should reject an answer that is not a policy as a contract error", async () => {
    const fetch = fetchReturning(() => json(200, { latestVersion: "latest" }));
    await expect(
      getUpdatePolicy(createApiClient({ baseUrl: BASE_URL, fetch }), PATH)
    ).rejects.toMatchObject({
      kind: "contract",
      issues: [{ path: "latestVersion" }],
    });
  });

  test("should pass the signal and the time limit on", async () => {
    const client = createApiClient({
      baseUrl: BASE_URL,
      fetch: hangingFetch(),
    });
    await expect(
      getUpdatePolicy(client, PATH, { signal: AbortSignal.abort() })
    ).rejects.toMatchObject({ kind: "aborted" });
    await expect(
      getUpdatePolicy(client, PATH, { timeoutMs: 1 })
    ).rejects.toMatchObject({ kind: "timeout", timeoutMs: 1 });
  });

  test.each([
    ["no client", undefined, "undefined"],
    ["an object without request", {}, "object"],
  ])("should reject %s with a TypeError", async (_label, client, received) => {
    await expect(getUpdatePolicy(client as never, PATH)).rejects.toThrow(
      new TypeError(
        `getUpdatePolicy: expected a client from createApiClient, received ${received}`
      )
    );
  });

  test("should reject a path the client refuses", async () => {
    const client = createApiClient({
      baseUrl: BASE_URL,
      fetch: fetchReturning(() => json(200, POLICY)),
    });
    await expect(getUpdatePolicy(client, "update-policy")).rejects.toThrow(
      TypeError
    );
  });
});
