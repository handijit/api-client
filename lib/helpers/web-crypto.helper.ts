/**
 * The platform's WebCrypto. Node has it everywhere; a browser exposes `crypto.subtle` in secure
 * contexts only, so a page served over plain http ends here with a message that says so.
 */
const webCrypto = (caller: string): Crypto => {
  const platformCrypto: Crypto | undefined = globalThis.crypto;
  if (
    platformCrypto === undefined ||
    platformCrypto.subtle === undefined ||
    typeof platformCrypto.getRandomValues !== "function"
  ) {
    throw new Error(
      `${caller}: WebCrypto (globalThis.crypto.subtle) is not available; a browser exposes it in secure contexts only`
    );
  }
  return platformCrypto;
};

export default webCrypto;
