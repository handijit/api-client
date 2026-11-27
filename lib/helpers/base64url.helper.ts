const ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Unpadded base64url (RFC 4648 §5), the form PKCE values are written in. */
const encodeBase64Url = (bytes: Uint8Array): string => {
  let text = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const first = bytes[i] as number;
    const second = i + 1 < bytes.length ? (bytes[i + 1] as number) : 0;
    const third = i + 2 < bytes.length ? (bytes[i + 2] as number) : 0;
    const group = (first << 16) | (second << 8) | third;
    text += ALPHABET.charAt(group >> 18) + ALPHABET.charAt((group >> 12) & 63);
    if (i + 1 < bytes.length) text += ALPHABET.charAt((group >> 6) & 63);
    if (i + 2 < bytes.length) text += ALPHABET.charAt(group & 63);
  }
  return text;
};

export default encodeBase64Url;
