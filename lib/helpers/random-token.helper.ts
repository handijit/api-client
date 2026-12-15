import type { PkceCrypto } from "../types";
import encodeBase64Url from "./base64url.helper";
import { injectedRandomBytes } from "./pkce-crypto.helper";
import webCrypto from "./web-crypto.helper";

/**
 * `byteCount` bytes from a secure random source, as unpadded base64url: the injected
 * cryptography's, or the platform's WebCrypto.
 */
const randomToken = (
  byteCount: number,
  caller: string,
  crypto?: PkceCrypto
): string =>
  encodeBase64Url(
    crypto === undefined
      ? webCrypto(caller).getRandomValues(new Uint8Array(byteCount))
      : injectedRandomBytes(crypto, byteCount, caller)
  );

export default randomToken;
