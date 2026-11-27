import encodeBase64Url from "./base64url.helper";
import webCrypto from "./web-crypto.helper";

/** `byteCount` bytes from the platform's secure random source, as unpadded base64url. */
const randomToken = (byteCount: number, caller: string): string =>
  encodeBase64Url(webCrypto(caller).getRandomValues(new Uint8Array(byteCount)));

export default randomToken;
