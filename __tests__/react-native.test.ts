import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { posix } from "node:path";

import { afterEach, describe, expect, test, vi } from "vitest";

import { codeChallengeOf, createCodeVerifier, createState } from "../lib/pkce";
import type { PkceCrypto } from "../lib/pkce";

// The React Native (Hermes) environment table of REACT_NATIVE_APP.md section 19: what the
// entries an app may import must not reach. Read from the source, following its relative imports.
const LIB = new URL("../lib/", import.meta.url);

/** A source file without its comments, so a remark about `window` is not a use of it. */
const codeOf = (file: string): string =>
  readFileSync(new URL(file, LIB), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

/** Every source file an entry loads, through its relative imports. */
const reachableFrom = (entry: string): string[] => {
  const seen = new Set<string>();
  const visit = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, specifier] of codeOf(file).matchAll(
      /from\s+"(\.{1,2}\/[^"]+)"/g
    )) {
      const target = posix.normalize(
        posix.join(posix.dirname(file), specifier as string)
      );
      visit(
        existsSync(new URL(`${target}.ts`, LIB))
          ? `${target}.ts`
          : `${target}/index.ts`
      );
    }
  };
  visit(entry);
  return [...seen].sort();
};

/** What Hermes and React Native do not have (section 19), as patterns over the code. */
const FORBIDDEN: [string, RegExp][] = [
  [
    "the DOM",
    /\b(window|document|navigator|localStorage|sessionStorage|HTMLElement)\b/,
  ],
  [
    "Node",
    /\b(process|Buffer|require|__dirname|__filename|setImmediate)\b|["']node:/,
  ],
  [
    "Intl.PluralRules and the like",
    /Intl\.(PluralRules|RelativeTimeFormat|ListFormat|Segmenter|DisplayNames)/,
  ],
  ["FormData.entries and URL.createObjectURL", /\bFormData\b|createObjectURL/],
  [
    "locale-dependent built-ins",
    /\.(toLocaleString|toLocaleDateString|toLocaleTimeString|localeCompare)\(/,
  ],
];

/** The entries an app may import, and the Intl members each may use. All four are RN-safe. */
const ENTRIES = ["index.ts", "errors.ts", "pkce.ts", "version.ts"];

/** WebCrypto is reached in one file only: the fallback when no cryptography is injected. */
const WEB_CRYPTO = "helpers/web-crypto.helper.ts";

describe("React Native (Hermes) support", () => {
  test.each(ENTRIES)("%s should reach nothing Hermes lacks", (entry) => {
    for (const file of reachableFrom(entry)) {
      const code = codeOf(file);
      for (const [what, pattern] of FORBIDDEN) {
        expect(pattern.test(code), `${file} uses ${what}`).toBe(false);
      }
      expect(/\bIntl\b/.test(code), `${file} uses Intl`).toBe(false);
      if (file !== WEB_CRYPTO) {
        expect(
          /globalThis\.crypto|\bcrypto\.(subtle|getRandomValues)\b/.test(code),
          `${file} uses WebCrypto`
        ).toBe(false);
      }
    }
  });

  test("should follow the imports of an entry", () => {
    expect(reachableFrom("pkce.ts")).toEqual(
      expect.arrayContaining([
        "pkce/create-code-verifier.ts",
        "helpers/pkce-crypto.helper.ts",
        WEB_CRYPTO,
      ])
    );
  });

  describe("/pkce without WebCrypto, as on Hermes", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    // A native module's stand-in: Node's secure random source and hash.
    const nativeCrypto = (): PkceCrypto => ({
      randomBytes: vi.fn((count: number) => new Uint8Array(randomBytes(count))),
      sha256: vi.fn(
        async (data: Uint8Array) =>
          new Uint8Array(createHash("sha256").update(data).digest())
      ),
    });

    test("should make every value from the injected cryptography", async () => {
      vi.stubGlobal("crypto", undefined);
      const crypto = nativeCrypto();
      const verifier = createCodeVerifier({ crypto });
      expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(createState({ crypto })).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(crypto.randomBytes).toHaveBeenNthCalledWith(1, 32);
      expect(crypto.randomBytes).toHaveBeenNthCalledWith(2, 16);
      await expect(codeChallengeOf(verifier, { crypto })).resolves.toBe(
        createHash("sha256").update(verifier).digest("base64url")
      );
    });

    test("should take an ArrayBuffer from a native module as bytes", async () => {
      vi.stubGlobal("crypto", undefined);
      const crypto: PkceCrypto = {
        randomBytes: (count) => new Uint8Array(count).fill(255).buffer,
        sha256: async (data) =>
          new Uint8Array(createHash("sha256").update(data).digest()).buffer,
      };
      expect(createState({ crypto })).toBe("_____________________w");
      await expect(codeChallengeOf("a".repeat(43), { crypto })).resolves.toBe(
        createHash("sha256").update("a".repeat(43)).digest("base64url")
      );
    });

    test("should still say WebCrypto is missing when nothing is injected", () => {
      vi.stubGlobal("crypto", undefined);
      expect(() => createCodeVerifier({})).toThrow(
        /^createCodeVerifier: WebCrypto/
      );
    });

    test.each([
      [
        "options that are not an object",
        42,
        /^createState: expected options to be an object, received number$/,
      ],
      [
        "a crypto without sha256",
        { crypto: { randomBytes: () => new Uint8Array(16) } },
        /^createState: options.crypto must hold/,
      ],
      [
        "a crypto that is null",
        { crypto: null },
        /^createState: options.crypto must hold/,
      ],
    ])("should refuse %s", (_label, options, message) => {
      expect(() => createState(options as never)).toThrow(TypeError);
      expect(() => createState(options as never)).toThrow(message);
    });

    test.each([
      ["too few bytes", new Uint8Array(31)],
      ["no bytes at all", [1, 2, 3]],
    ])(
      "should fail closed on a random source that returns %s",
      (_label, value) => {
        const crypto = {
          ...nativeCrypto(),
          randomBytes: () => value as Uint8Array,
        };
        expect(() => createCodeVerifier({ crypto })).toThrow(
          "createCodeVerifier: options.crypto.randomBytes(32) must return 32 bytes"
        );
      }
    );

    test("should fail on a digest that is not 32 bytes", async () => {
      const crypto = {
        ...nativeCrypto(),
        sha256: async () => new Uint8Array(20),
      };
      await expect(codeChallengeOf("a".repeat(43), { crypto })).rejects.toThrow(
        "codeChallengeOf: options.crypto.sha256 must resolve to the 32 bytes of a SHA-256 digest"
      );
    });
  });
});
