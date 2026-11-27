import { createHash } from "node:crypto";

import { describe, expect, test, vi } from "vitest";

import encodeBase64Url from "../lib/helpers/base64url.helper";
import codeChallengeOf from "../lib/pkce/code-challenge-of";
import createCodeVerifier from "../lib/pkce/create-code-verifier";
import createState from "../lib/pkce/create-state";
import isLoopbackRedirectUri from "../lib/pkce/is-loopback-redirect-uri";
import loopbackRedirectUri from "../lib/pkce/loopback-redirect-uri";

const BASE64URL = /^[A-Za-z0-9_-]+$/;

describe("encodeBase64Url", () => {
  test.each([
    ["", ""],
    ["f", "Zg"],
    ["fo", "Zm8"],
    ["foo", "Zm9v"],
    ["foob", "Zm9vYg"],
  ])("should encode %j without padding", (text, expected) => {
    expect(encodeBase64Url(new TextEncoder().encode(text))).toBe(expected);
  });

  test("should use the URL alphabet", () => {
    expect(encodeBase64Url(new Uint8Array([0xfb, 0xff]))).toBe("-_8");
  });
});

describe("createCodeVerifier and createState", () => {
  test("should make a 43 character verifier from the secure random source", () => {
    const verifier = createCodeVerifier();
    expect(verifier).toHaveLength(43);
    expect(verifier).toMatch(BASE64URL);
    expect(createCodeVerifier()).not.toBe(verifier);
  });

  test("should make a 22 character state", () => {
    const state = createState();
    expect(state).toHaveLength(22);
    expect(state).toMatch(BASE64URL);
    expect(createState()).not.toBe(state);
  });

  test.each([
    ["no crypto", undefined],
    [
      "no subtle crypto (an insecure page)",
      { getRandomValues: () => undefined },
    ],
    ["no random source", { subtle: {} }],
  ])("should say WebCrypto is missing when there is %s", (_label, crypto) => {
    vi.stubGlobal("crypto", crypto);
    expect(() => createCodeVerifier()).toThrow(
      "createCodeVerifier: WebCrypto (globalThis.crypto.subtle) is not available; a browser exposes it in secure contexts only"
    );
    expect(() => createState()).toThrow(/^createState: WebCrypto/);
  });
});

describe("codeChallengeOf", () => {
  test("should compute the S256 challenge: base64url(SHA-256(verifier))", async () => {
    // Node's own hash is the oracle; the package itself runs on WebCrypto only.
    for (const verifier of [
      "dBjftJeZ4CVP-mJ92K9yOtrRyQaQRJ8xm5JjM7SGBgk",
      createCodeVerifier(),
      "~._-".repeat(32),
    ]) {
      await expect(codeChallengeOf(verifier)).resolves.toBe(
        createHash("sha256").update(verifier).digest("base64url")
      );
    }
  });

  test("should accept a fresh verifier and the longest one", async () => {
    await expect(codeChallengeOf(createCodeVerifier())).resolves.toMatch(
      /^[A-Za-z0-9_-]{43}$/
    );
    await expect(codeChallengeOf("~".repeat(128))).resolves.toHaveLength(43);
  });

  test.each([
    ["too short", "a".repeat(42), "a string that is not one"],
    ["too long", "a".repeat(129), "a string that is not one"],
    ["a reserved character", `${"a".repeat(42)}+`, "a string that is not one"],
    ["a number", 42, "number"],
  ])(
    "should refuse a verifier that is %s",
    async (_label, verifier, received) => {
      await expect(codeChallengeOf(verifier as string)).rejects.toThrow(
        new TypeError(
          `codeChallengeOf: expected a code verifier of 43 to 128 unreserved characters, received ${received}`
        )
      );
    }
  );

  test("should say WebCrypto is missing", async () => {
    vi.stubGlobal("crypto", undefined);
    await expect(codeChallengeOf("a".repeat(43))).rejects.toThrow(
      /^codeChallengeOf: WebCrypto/
    );
  });
});

describe("loopback redirect", () => {
  test.each([1024, 8080, 65535])(
    "should build the address for port %i",
    (port) => {
      const uri = loopbackRedirectUri(port);
      expect(uri).toBe(`http://127.0.0.1:${port}/callback`);
      expect(isLoopbackRedirectUri(uri)).toBe(true);
    }
  );

  test.each([1023, 65536, 80.5, Number.NaN, -1])(
    "should refuse port %s",
    (port) => {
      expect(() => loopbackRedirectUri(port)).toThrow(
        new RangeError(
          `loopbackRedirectUri: port must be an integer from 1024 to 65535, received ${String(port)}`
        )
      );
    }
  );

  test.each([
    ["localhost", "http://localhost:8080/callback"],
    ["https", "https://127.0.0.1:8080/callback"],
    ["another path", "http://127.0.0.1:8080/cb"],
    ["a query", "http://127.0.0.1:8080/callback?a=1"],
    ["a leading zero", "http://127.0.0.1:08080/callback"],
    ["a privileged port", "http://127.0.0.1:1023/callback"],
    ["a port past the last", "http://127.0.0.1:65536/callback"],
    ["no port", "http://127.0.0.1/callback"],
    ["not a string", 8080],
  ])("should refuse %s", (_label, value) => {
    expect(isLoopbackRedirectUri(value)).toBe(false);
  });
});
