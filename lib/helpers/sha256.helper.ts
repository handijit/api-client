import webCrypto from "./web-crypto.helper";

/** The SHA-256 digest of a text's UTF-8 bytes. */
const sha256 = async (
  text: string,
  caller: string
): Promise<Uint8Array<ArrayBuffer>> =>
  new Uint8Array(
    await webCrypto(caller).subtle.digest(
      "SHA-256",
      new TextEncoder().encode(text)
    )
  );

export default sha256;
