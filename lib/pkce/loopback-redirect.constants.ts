// Han Dijit services accept one shape of loopback redirect address and nothing else (RFC 8252
// §7.3): the IPv4 loopback literal, a port a program can bind without privileges, and a fixed
// path.

/** The whole address, with the port captured. No leading zero, four or five digits. */
const LOOPBACK_REDIRECT_PATTERN =
  /^http:\/\/127\.0\.0\.1:([1-9][0-9]{3,4})\/callback$/;

/** The first port that needs no privileges. */
const MIN_LOOPBACK_PORT = 1024;

/** The last port there is. */
const MAX_LOOPBACK_PORT = 65535;

export { LOOPBACK_REDIRECT_PATTERN, MAX_LOOPBACK_PORT, MIN_LOOPBACK_PORT };
