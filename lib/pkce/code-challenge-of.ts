import encodeBase64Url from "../helpers/base64url.helper";
import describeType from "../helpers/describe-type.helper";
import sha256 from "../helpers/sha256.helper";

/** What RFC 7636 §4.1 allows as a verifier. */
const CODE_VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;

/**
 * The S256 code challenge of a verifier (RFC 7636 §4.2): the unpadded base64url of the SHA-256
 * of its ASCII bytes, the same computation the authorization server repeats when the code is
 * exchanged.
 */
const codeChallengeOf = async (codeVerifier: string): Promise<string> => {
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
  return encodeBase64Url(await sha256(codeVerifier, "codeChallengeOf"));
};

export default codeChallengeOf;
