import describeType from "../helpers/describe-type.helper";
import isRecord from "../helpers/is-record.helper";
import type { UpdateStatus } from "../types";
import { precedence, requireVersion } from "./compare-versions";

const CALLER = "evaluateUpdatePolicy";

/** The part of an update policy the decision needs; `getUpdatePolicy()` answers with one. */
type UpdatePolicyLike = {
  /** The newest published version of the channel and platform. */
  latestVersion: string;
  /** The oldest version still supported; absent when no release sets a floor. */
  minSupportedVersion?: string;
};

/**
 * What an installed version should do about an update policy: `update-required` when it is
 * below the supported floor, `update-available` when a newer version is published, and
 * `up-to-date` otherwise (also for a build newer than the newest published one). Throws a
 * `TypeError` when a version is not one (see `compareVersions`); a policy from
 * `getUpdatePolicy` always holds valid ones, so check `currentVersion` with `isVersion`.
 */
const evaluateUpdatePolicy = (
  currentVersion: string,
  policy: UpdatePolicyLike
): UpdateStatus => {
  if (!isRecord(policy)) {
    throw new TypeError(
      `${CALLER}: expected a policy object with latestVersion, received ${describeType(policy)}`
    );
  }
  // Every version is checked before any is compared: a broken floor must not hide behind a
  // current version that happens to be above the latest.
  const current = requireVersion(currentVersion, CALLER, "currentVersion");
  const latest = requireVersion(
    policy.latestVersion,
    CALLER,
    "policy.latestVersion"
  );
  const floor =
    policy.minSupportedVersion === undefined
      ? undefined
      : requireVersion(
          policy.minSupportedVersion,
          CALLER,
          "policy.minSupportedVersion"
        );

  if (floor !== undefined && precedence(current, floor) < 0) {
    return "update-required";
  }
  return precedence(current, latest) < 0 ? "update-available" : "up-to-date";
};

export type { UpdatePolicyLike };
export default evaluateUpdatePolicy;
