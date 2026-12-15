import encodeBase64Url from "../helpers/base64url.helper";
import describeType from "../helpers/describe-type.helper";
import { readPkceCrypto } from "../helpers/pkce-crypto.helper";
import sha256 from "../helpers/sha256.helper";
import type { PkceOptions } from "../types";

/** What RFC 7636 §4.1 allows as a verifier. */
const CODE_VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;

/**
 * The S256 code challenge of a verifier (RFC 7636 §4.2): the unpadded base64url of the SHA-256
 * of its ASCII bytes, the same computation the authorization server repeats when the code is
 * exchanged. The digest comes from `options.crypto` when given (React Native), else from WebCrypto.
 */
const codeChallengeOf = async (
  codeVerifier: string,
  options?: PkceOptions
): Promise<string> => {
  if (
    typeof codeVerifier !== "string" ||
    !CODE_VERIFIER_PATTERN.test(codeVerifier)
  ) {
    throw new TypeError(
      `codeChallengeOf: expected a code verifier of 43 to 128 unreserved characters, received ${
        typeof codeVerifier === "string"
          ? "a string that is not one"
          : describeType(codeVerifier)
      }`
    );
  }
  const crypto = readPkceCrypto(options, "codeChallengeOf");
  return encodeBase64Url(await sha256(codeVerifier, "codeChallengeOf", crypto));
};

export default codeChallengeOf;
