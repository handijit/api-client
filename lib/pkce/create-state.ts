import randomToken from "../helpers/random-token.helper";
import { readPkceCrypto } from "../helpers/pkce-crypto.helper";
import type { PkceOptions } from "../types";

/** 128 bits: unguessable, and short enough for any server's limit on `state`. */
const STATE_BYTE_COUNT = 16;

/**
 * A fresh `state` for the sign-in redirect: 22 characters of unpadded base64url. The program
 * compares the `state` it receives on its redirect address with this one (CSRF protection). The
 * random bytes come from `options.crypto` when given (React Native), else from WebCrypto.
 */
const createState = (options?: PkceOptions): string =>
  randomToken(
    STATE_BYTE_COUNT,
    "createState",
    readPkceCrypto(options, "createState")
  );

export default createState;
