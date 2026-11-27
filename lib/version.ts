// The `/version` entry: semantic version rules and the update decision. No Zod and no client.
import parseVersion from "./shared/parse-version";
import type { UpdateStatus, Version } from "./types";
import compareVersions from "./version/compare-versions";
import evaluateUpdatePolicy from "./version/evaluate-update-policy";
import type { UpdatePolicyLike } from "./version/evaluate-update-policy";
import isVersion from "./version/is-version";

export { compareVersions, evaluateUpdatePolicy, isVersion, parseVersion };
export type { UpdatePolicyLike, UpdateStatus, Version };
