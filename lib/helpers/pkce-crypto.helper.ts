import type { PkceCrypto, PkceOptions } from "../types";
import describeType from "./describe-type.helper";
import isRecord from "./is-record.helper";

/** What a source of bytes returned, as a byte array; anything else is not bytes. */
const bytesOf = (value: unknown): Uint8Array | undefined => {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return undefined;
};

/**
 * The injected cryptography of a `/pkce` call, or `undefined` for WebCrypto. A malformed option
 * is a `TypeError`: falling back to WebCrypto would hide the mistake until a device without it.
 */
const readPkceCrypto = (
  options: PkceOptions | undefined,
  caller: string
): PkceCrypto | undefined => {
  if (options === undefined) return undefined;
  if (!isRecord(options)) {
    throw new TypeError(
      `${caller}: expected options to be an object, received ${describeType(options)}`
    );
  }
  const { crypto } = options;
  if (crypto === undefined) return undefined;
  if (
    !isRecord(crypto) ||
    typeof crypto.randomBytes !== "function" ||
    typeof crypto.sha256 !== "function"
  ) {
    throw new TypeError(
      `${caller}: options.crypto must hold the functions randomBytes and sha256`
    );
  }
  return crypto;
};

/**
 * Exactly `byteCount` bytes from the injected source. A source that returns something else is
 * broken, and a short value would be guessable: the call fails instead (fail closed).
 */
const injectedRandomBytes = (
  crypto: PkceCrypto,
  byteCount: number,
  caller: string
): Uint8Array => {
  const bytes = bytesOf(crypto.randomBytes(byteCount));
  if (bytes === undefined || bytes.length !== byteCount) {
    throw new Error(
      `${caller}: options.crypto.randomBytes(${byteCount}) must return ${byteCount} bytes`
    );
  }
  return bytes;
};

/** The injected SHA-256 of `data`, which must be 32 bytes. */
const injectedSha256 = async (
  crypto: PkceCrypto,
  data: Uint8Array,
  caller: string
): Promise<Uint8Array> => {
  const digest = bytesOf(await crypto.sha256(data));
  if (digest === undefined || digest.length !== 32) {
    throw new Error(
      `${caller}: options.crypto.sha256 must resolve to the 32 bytes of a SHA-256 digest`
    );
  }
  return digest;
};

export { injectedRandomBytes, injectedSha256, readPkceCrypto };
