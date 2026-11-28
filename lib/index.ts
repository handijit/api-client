// The main entry: the client and the update policy request. Holds no logic; the list below IS
// the public contract. The error model, PKCE and versions have entries of their own.
import type {
  ApiClientOptions,
  ApiTransport,
  BearerTransport,
  CookieTransport,
  RefreshSession,
} from "./client/client-options.helper";
import createApiClient from "./client/create-api-client";
import type {
  ApiClient,
  ApiRequest,
  HttpMethod,
  RequestOptions,
  SendApiRequest,
} from "./client/create-api-client";
import type { FetchLike } from "./client/exchange.helper";
import type { ApiHeaders } from "./client/headers.helper";
import getUpdatePolicy from "./update-policy/get-update-policy";
import type { GetUpdatePolicyOptions } from "./update-policy/get-update-policy";
import { updatePolicySchema } from "./update-policy/update-policy.schemas";
import type { UpdatePolicy } from "./update-policy/update-policy.schemas";

export { createApiClient, getUpdatePolicy, updatePolicySchema };
export type {
  ApiClient,
  ApiClientOptions,
  ApiHeaders,
  ApiRequest,
  ApiTransport,
  BearerTransport,
  CookieTransport,
  FetchLike,
  GetUpdatePolicyOptions,
  HttpMethod,
  RefreshSession,
  RequestOptions,
  SendApiRequest,
  UpdatePolicy,
};
