import randomToken from "../helpers/random-token.helper";

/** 128 bits: unguessable, and short enough for any server's limit on `state`. */
const STATE_BYTE_COUNT = 16;

/**
 * A fresh `state` for the sign-in redirect: 22 characters of unpadded base64url. The program
 * compares the `state` it receives on its redirect address with this one (CSRF protection).
 */
const createState = (): string => randomToken(STATE_BYTE_COUNT, "createState");

export default createState;
