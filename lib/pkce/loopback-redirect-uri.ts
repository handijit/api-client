import {
  MAX_LOOPBACK_PORT,
  MIN_LOOPBACK_PORT,
} from "./loopback-redirect.constants";

/**
 * The redirect address of a loopback listener on the given port: `http://127.0.0.1:<port>/callback`,
 * the one shape Han Dijit services accept (RFC 8252 §7.3). The port must be the one the program
 * is really listening on.
 */
const loopbackRedirectUri = (port: number): string => {
  if (
    !Number.isInteger(port) ||
    port < MIN_LOOPBACK_PORT ||
    port > MAX_LOOPBACK_PORT
  ) {
    throw new RangeError(
      `loopbackRedirectUri: port must be an integer from ${MIN_LOOPBACK_PORT} to ${MAX_LOOPBACK_PORT}, received ${String(port)}`
    );
  }
  return `http://127.0.0.1:${port}/callback`;
};

export default loopbackRedirectUri;
