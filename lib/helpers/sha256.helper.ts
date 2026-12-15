import type { PkceCrypto } from "../types";
import { injectedSha256 } from "./pkce-crypto.helper";
import webCrypto from "./web-crypto.helper";

/** The SHA-256 digest of a text's UTF-8 bytes, from the injected cryptography or WebCrypto. */
const sha256 = async (
  text: string,
  caller: string,
  crypto?: PkceCrypto
): Promise<Uint8Array> => {
  const data = new TextEncoder().encode(text);
  if (crypto !== undefined) return injectedSha256(crypto, data, caller);
  return new Uint8Array(await webCrypto(caller).subtle.digest("SHA-256", data));
};

export default sha256;
