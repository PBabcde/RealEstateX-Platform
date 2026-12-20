const ALLOWED_ERROR_NAMES = new Set([
  "AggregateError",
  "AbortError",
  "DatabaseError",
  "Error",
  "FetchError",
  "PostgresError",
  "SyntaxError",
  "TypeError",
]);

const ALLOWED_CODES = new Set([
  "08000",
  "08001",
  "08003",
  "08004",
  "08006",
  "08007",
  "22P02",
  "23503",
  "23505",
  "23514",
  "28P01",
  "3D000",
  "42P01",
  "42703",
  "57P01",
  "57P02",
  "57P03",
  "ECONNREFUSED",
  "ECONNRESET",
  "EAI_AGAIN",
  "ENOTFOUND",
  "ETIMEDOUT",
]);

export type SafeErrorCategory =
  | "configuration"
  | "connection"
  | "schema"
  | "upstream"
  | "validation"
  | "internal";

function readProperty(value: unknown, key: string): unknown {
  if (!value || typeof value !== "object") return undefined;
  try {
    return (value as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

function safeName(value: unknown): string {
  const name = readProperty(value, "name");
  return typeof name === "string" && ALLOWED_ERROR_NAMES.has(name)
    ? name
    : "Error";
}

function safeCode(value: unknown): string | undefined {
  const code = readProperty(value, "code");
  return typeof code === "string" && ALLOWED_CODES.has(code)
    ? code
    : undefined;
}

function safeStatus(value: unknown): number | undefined {
  const status = readProperty(value, "status") ?? readProperty(value, "statusCode");
  return typeof status === "number" && Number.isInteger(status) && status >= 400 && status <= 599
    ? status
    : undefined;
}

export function classifySafeError(error: unknown): SafeErrorCategory {
  const code = safeCode(error) ?? safeCode(readProperty(error, "cause"));
  if (code && ["ECONNREFUSED", "ECONNRESET", "EAI_AGAIN", "ENOTFOUND", "ETIMEDOUT"].includes(code)) {
    return "connection";
  }
  if (code && ["42P01", "42703", "3D000"].includes(code)) return "schema";
  if (safeStatus(error) !== undefined) return "upstream";
  if (error instanceof SyntaxError || error instanceof TypeError) return "validation";
  return "internal";
}

export function safeErrorDiagnosticFields(
  error: unknown,
  options: {
    stage: string;
    durationMs?: number;
    tenantPresent?: boolean;
  },
) {
  const cause = readProperty(error, "cause");
  const causeCode = safeCode(cause);
  const code = safeCode(error);
  const upstreamStatus = safeStatus(error) ?? safeStatus(cause);
  const category = classifySafeError(error);
  const configurationPresence = {
    databaseUrl: Boolean(process.env.DATABASE_URL),
    aiProviderKey: Boolean(
      process.env.AI_INTEGRATIONS_OPENAI_API_KEY ||
      process.env.OPENAI_API_KEY ||
      process.env.COACH_API_KEY
    ),
    aiProviderBaseUrl: Boolean(
      process.env.AI_INTEGRATIONS_OPENAI_BASE_URL ||
      process.env.OPENAI_BASE_URL ||
      process.env.COACH_API_BASE_URL
    ),
  };

  return {
    stage: options.stage,
    category,
    errorName: safeName(error),
    causeName: cause === undefined ? undefined : safeName(cause),
    ...(code ? { code } : {}),
    ...(causeCode ? { causeCode } : {}),
    ...(upstreamStatus ? { upstreamStatus } : {}),
    durationMs: Math.max(0, Math.round(options.durationMs ?? 0)),
    tenantPresent: options.tenantPresent ?? false,
    configurationPresence,
    safeMessage: category === "connection"
      ? "Data source connection failed."
      : category === "schema"
        ? "Data source schema was unavailable."
        : category === "upstream"
          ? "Upstream service returned an error."
          : category === "validation"
            ? "Request or response validation failed."
            : "An internal operation failed.",
  };
}
