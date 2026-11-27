import {
  LOOPBACK_REDIRECT_PATTERN,
  MAX_LOOPBACK_PORT,
  MIN_LOOPBACK_PORT,
} from "./loopback-redirect.constants";

/**
 * Whether a value is a loopback redirect address in the one shape Han Dijit services accept:
 * exactly `http://127.0.0.1:<1024-65535>/callback`. `localhost`, another path, a query or a port
 * with a leading zero are all refused, as the services refuse them.
 */
const isLoopbackRedirectUri = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  const match = LOOPBACK_REDIRECT_PATTERN.exec(value);
  if (match === null) return false;
  const port = Number(match[1]);
  return port >= MIN_LOOPBACK_PORT && port <= MAX_LOOPBACK_PORT;
};

export default isLoopbackRedirectUri;
