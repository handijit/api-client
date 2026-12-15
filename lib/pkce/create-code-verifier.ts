import randomToken from "../helpers/random-token.helper";
import { readPkceCrypto } from "../helpers/pkce-crypto.helper";
import type { PkceOptions } from "../types";

/** 32 random bytes: the entropy RFC 7636 §4.1 recommends, 43 characters long. */
const VERIFIER_BYTE_COUNT = 32;

/**
 * A fresh PKCE code verifier (RFC 7636 §4.1): 43 characters of unpadded base64url. The random
 * bytes come from `options.crypto` when given (React Native), else from WebCrypto.
 */
const createCodeVerifier = (options?: PkceOptions): string =>
  randomToken(
    VERIFIER_BYTE_COUNT,
    "createCodeVerifier",
    readPkceCrypto(options, "createCodeVerifier")
  );

export default createCodeVerifier;
