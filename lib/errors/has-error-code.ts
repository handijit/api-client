import type { ApiProblemError, ErrorCode } from "../types";
import readApiErrorFields from "../shared/read-api-error-fields";

/** Whether a value is a problem the server answered with the given error code. */
const hasErrorCode = <C extends ErrorCode | (string & {})>(
  value: unknown,
  code: C
): value is ApiProblemError & { code: C } => {
  const fields = readApiErrorFields(value);
  return fields?.kind === "problem" && fields.code === code;
};

export default hasErrorCode;
