import { z } from "zod";

import parseVersion from "../shared/parse-version";

/** A semantic version as `parseVersion` reads one. */
const versionSchema = z
  .string()
  .refine((value) => parseVersion(value) !== undefined, {
    error: "expected a semantic version",
  });

/**
 * An update policy as Han Dijit services answer it (see `getUpdatePolicy` and
 * `evaluateUpdatePolicy`). Only `latestVersion` is required; the platform members are plain
 * strings, so a value this package does not know yet (a new OS, a new channel) is not a
 * contract error. Unknown members are dropped.
 */
const updatePolicySchema = z.object({
  /** The newest published version. */
  latestVersion: versionSchema,
  /** The oldest version still supported; absent when no release sets a floor. */
  minSupportedVersion: versionSchema.optional(),
  /** When the newest version was published (ISO-8601 with an offset). */
  publishedAt: z.iso.datetime({ offset: true }).optional(),
  /** The program the policy is for. */
  product: z.string().optional(),
  /** The operating system the policy is for, e.g. `windows`. */
  os: z.string().optional(),
  /** The processor architecture the policy is for, e.g. `arm64`. */
  arch: z.string().optional(),
  /** The release channel the policy is for, e.g. `stable`. */
  channel: z.string().optional(),
});

/** A validated update policy. */
type UpdatePolicy = z.output<typeof updatePolicySchema>;

export type { UpdatePolicy };
export { updatePolicySchema };
