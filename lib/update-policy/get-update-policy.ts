import type {
  ApiClient,
  ApiRequest,
  RequestOptions,
} from "../client/create-api-client";
import describeType from "../helpers/describe-type.helper";
import isRecord from "../helpers/is-record.helper";
import type { UpdatePolicy } from "./update-policy.schemas";
import { updatePolicySchema } from "./update-policy.schemas";

/** What `getUpdatePolicy` may set on top of the path. */
type GetUpdatePolicyOptions = RequestOptions & {
  /** The query parameters, e.g. `{ os: "windows", arch: "x64", channel: "stable" }`. */
  query?: ApiRequest["query"];
  /** Whether to send the transport's credentials. Default: `false`; an update policy is public. */
  auth?: boolean;
};

/**
 * `GET <path>` through the client, validated as an update policy. The path is the service's,
 * e.g. `/api/public/products/my-app/update-policy`; decide with `evaluateUpdatePolicy` from
 * `@handijitcom/api-client/version`. Rejects like `client.request`.
 */
const getUpdatePolicy = async (
  client: ApiClient,
  path: string,
  {
    query,
    auth = false,
    signal,
    timeoutMs,
    headers,
  }: GetUpdatePolicyOptions = {}
): Promise<UpdatePolicy> => {
  if (!isRecord(client) || typeof client.request !== "function") {
    throw new TypeError(
      `getUpdatePolicy: expected a client from createApiClient, received ${describeType(client)}`
    );
  }
  return client.request(
    { method: "GET", path, query, auth, schema: updatePolicySchema },
    { signal, timeoutMs, headers }
  );
};

export type { GetUpdatePolicyOptions };
export default getUpdatePolicy;
