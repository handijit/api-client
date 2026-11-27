import randomToken from "../helpers/random-token.helper";

/** 32 random bytes: the entropy RFC 7636 §4.1 recommends, 43 characters long. */
const VERIFIER_BYTE_COUNT = 32;

/** A fresh PKCE code verifier (RFC 7636 §4.1): 43 characters of unpadded base64url. */
const createCodeVerifier = (): string =>
  randomToken(VERIFIER_BYTE_COUNT, "createCodeVerifier");

export default createCodeVerifier;
