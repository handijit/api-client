import type { ZodType } from "zod";

import createApiError from "../shared/create-api-error";
import isRecord from "../helpers/is-record.helper";
import type { JsonValue } from "../types";
import { MAX_CONTRACT_ISSUES } from "./client.constants";
import type { Incoming } from "./exchange.helper";
import parseRetryAfter from "./retry-after.helper";

/** `application/json` and every `+json` type, `application/problem+json` among them. */
const JSON_CONTENT_TYPE_PATTERN =
  /^application\/(?:[a-z0-9.-]+\+)?json(?:\s*;|$)/i;

/** The members of a problem body that have a field of their own on the error. */
const PROBLEM_MEMBERS: readonly string[] = [
  "type",
  "title",
  "status",
  "detail",
  "instance",
  "code",
  "fields",
];

/** The request an answer belongs to, and what its body must look like. */
type Expectation = {
  method: string;
  path: string;
  /** The schema of a successful answer; `undefined` for an endpoint that answers with no body. */
  schema: ZodType | undefined;
};

const NO_JSON = Symbol("no JSON");

const readJson = (incoming: Incoming): unknown => {
  const { contentType, text } = incoming;
  if (
    contentType === undefined ||
    !JSON_CONTENT_TYPE_PATTERN.test(contentType)
  ) {
    return NO_JSON;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return NO_JSON;
  }
};

const optionalString = <K extends string>(
  key: K,
  value: unknown
): { [P in K]?: string } =>
  (typeof value === "string" ? { [key]: value } : {}) as { [P in K]?: string };

/**
 * Turns an answer into the value the endpoint promises, or throws the `ApiError` that says why
 * there is none: `problem` for the server's own refusal, `unexpected-response` for an answer
 * that is not the API's (an empty 401, a proxy's page), `contract` for a success of the wrong
 * shape.
 */
const interpret = (incoming: Incoming, expectation: Expectation): unknown => {
  const { method, path, schema } = expectation;
  const { status, contentType } = incoming;
  const retryAfterSeconds = parseRetryAfter(incoming.retryAfter, Date.now());
  const retryAfter = retryAfterSeconds !== undefined && { retryAfterSeconds };

  if (status >= 200 && status < 300) {
    // An endpoint without a schema promises no body; whatever a success carries is not read.
    if (schema === undefined) return undefined;
    const body = readJson(incoming);
    if (body !== NO_JSON) {
      const parsed = schema.safeParse(body);
      if (parsed.success) return parsed.data;
      throw createApiError({
        kind: "contract",
        method,
        path,
        status,
        // The schema's own words, never the value: a response can hold a token.
        issues: parsed.error.issues
          .slice(0, MAX_CONTRACT_ISSUES)
          .map((issue) => ({
            path: issue.path.map(String).join("."),
            message: issue.message,
          })),
      });
    }
  } else {
    const body = readJson(incoming);
    if (isRecord(body)) {
      const { code, title, detail, fields } = body;
      throw createApiError({
        kind: "problem",
        method,
        path,
        status,
        ...optionalString("code", code),
        ...optionalString("title", title),
        ...optionalString("detail", detail),
        fields: Array.isArray(fields)
          ? fields.filter((field) => typeof field === "string")
          : [],
        extensions: Object.fromEntries(
          Object.entries(body as Record<string, JsonValue>).filter(
            ([name]) => !PROBLEM_MEMBERS.includes(name)
          )
        ),
        ...retryAfter,
      });
    }
  }

  throw createApiError({
    kind: "unexpected-response",
    method,
    path,
    status,
    ...(contentType !== undefined && { contentType }),
    ...retryAfter,
  });
};

export type { Expectation };
export default interpret;
