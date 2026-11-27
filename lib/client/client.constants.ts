/** How long one attempt may take, connection and body included, unless the caller says otherwise. */
const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * The longest time limit a timer can hold: browsers and Node store the delay in a signed 32-bit
 * integer and fire a longer one at once, which would time every request out immediately.
 */
const MAX_TIMEOUT_MS = 2_147_483_647;

/** How many times a safe request is sent again after a network failure. */
const DEFAULT_RETRIES = 2;

/** The most retries a client accepts; beyond it the waits add up to minutes. */
const MAX_RETRIES = 5;

/** The first wait before a retry; each further one doubles it. */
const RETRY_BASE_DELAY_MS = 300;

/** No wait before a retry is longer than this. */
const RETRY_MAX_DELAY_MS = 2_000;

/** A contract error names this many differences at most; one is usually the whole story. */
const MAX_CONTRACT_ISSUES = 10;

export {
  DEFAULT_RETRIES,
  DEFAULT_TIMEOUT_MS,
  MAX_CONTRACT_ISSUES,
  MAX_RETRIES,
  MAX_TIMEOUT_MS,
  RETRY_BASE_DELAY_MS,
  RETRY_MAX_DELAY_MS,
};
