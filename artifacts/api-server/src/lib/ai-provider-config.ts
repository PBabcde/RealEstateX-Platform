import { getOpenAIModel } from "./ai-model";

export const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";

export type AIProviderConfigurationError =
  | "missing_credentials"
  | "invalid_base_url"
  | "invalid_api_key";

export type AIProviderConfiguration = {
  configured: boolean;
  apiKey?: string;
  baseURL?: string;
  model: string;
  error?: AIProviderConfigurationError;
};

function firstNonEmpty(...values: Array<string | undefined>): string | undefined {
  return values.map((value) => value?.trim()).find((value) => Boolean(value));
}

function cleanApiKey(value: string): string {
  let cleaned = value
    .replace(/[\u0000-\u001f\u007f-\u009f]/gu, "")
    .replace(/\s/gu, "");
  while (
    cleaned.length >= 2 &&
    ((cleaned[0] === "'" && cleaned[cleaned.length - 1] === "'") ||
      (cleaned[0] === "\"" && cleaned[cleaned.length - 1] === "\""))
  ) {
    cleaned = cleaned.slice(1, -1);
  }
  return cleaned;
}

function selectApiKey(
  ...values: Array<string | undefined>
): { apiKey: string } | { error: "missing_credentials" | "invalid_api_key" } {
  for (const value of values) {
    if (value === undefined) continue;
    const apiKey = cleanApiKey(value);
    if (!apiKey) continue;
    if (!/^[\x21-\x7E]+$/u.test(apiKey)) return { error: "invalid_api_key" };
    return { apiKey };
  }
  return { error: "missing_credentials" };
}

export function normalizeOpenAIBaseURL(
  value: string,
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  try {
    const parsed = new URL(value.trim());
    const localDevelopmentHost =
      env.NODE_ENV !== "production" &&
      ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname);
    if (
      (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && localDevelopmentHost)) ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash
    ) {
      return undefined;
    }

    let pathname = parsed.pathname
      .replace(/(?:\/chat\/completions)+\/?$/u, "")
      .replace(/\/+$/u, "");
    const knownOpenAIHost = parsed.hostname.toLowerCase() === "api.openai.com";

    // A root URL is safe to complete to the OpenAI-compatible API root.
    // On OpenAI's canonical host, a non-versioned path is also safe to correct.
    if (!pathname || pathname === "/" || (knownOpenAIHost && !/(?:^|\/)v1$/u.test(pathname))) {
      pathname = "/v1";
    }
    parsed.pathname = pathname;
    return parsed.toString().replace(/\/+$/u, "");
  } catch {
    return undefined;
  }
}

export function readAIProviderConfig(
  env: NodeJS.ProcessEnv = process.env,
): AIProviderConfiguration {
  const key = selectApiKey(
    env.COACH_API_KEY,
    env.AI_INTEGRATIONS_OPENAI_API_KEY,
    env.OPENAI_API_KEY,
  );
  const rawBaseURL = firstNonEmpty(
    env.COACH_API_BASE_URL,
    env.AI_INTEGRATIONS_OPENAI_BASE_URL,
    env.OPENAI_BASE_URL,
  ) ?? DEFAULT_OPENAI_BASE_URL;
  const baseURL = normalizeOpenAIBaseURL(rawBaseURL, env);
  const model = getOpenAIModel(env);

  if (!baseURL) {
    return { configured: false, model, error: "invalid_base_url" };
  }
  if ("error" in key) return { configured: false, model, error: key.error };
  return { configured: true, apiKey: key.apiKey, baseURL, model };
}

export function isAIProviderConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return readAIProviderConfig(env).configured;
}

export type AIProviderConfigShape = {
  key_present: boolean;
  key_length_class: "empty" | "short" | "medium" | "long";
  key_prefix_sk: boolean;
  base_host_class: "openai" | "loopback" | "other" | "invalid";
  base_path_class: "root" | "v1" | "chat_completions" | "custom" | "invalid";
  model_name: string;
};

function selectedCleanKey(env: NodeJS.ProcessEnv): string | undefined {
  for (const value of [
    env.COACH_API_KEY,
    env.AI_INTEGRATIONS_OPENAI_API_KEY,
    env.OPENAI_API_KEY,
  ]) {
    if (value === undefined) continue;
    const cleaned = cleanApiKey(value);
    if (cleaned) return cleaned;
  }
  return undefined;
}

function keyLengthClass(length: number): AIProviderConfigShape["key_length_class"] {
  if (length === 0) return "empty";
  if (length <= 40) return "short";
  if (length <= 100) return "medium";
  return "long";
}

function baseClasses(value: string): Pick<
  AIProviderConfigShape,
  "base_host_class" | "base_path_class"
> {
  try {
    const parsed = new URL(value.trim());
    const host = parsed.hostname.toLowerCase();
    const hostClass = host === "api.openai.com"
      ? "openai"
      : ["localhost", "127.0.0.1", "::1"].includes(host)
        ? "loopback"
        : "other";
    const path = parsed.pathname.replace(/\/+$/u, "") || "/";
    const pathClass = /\/chat\/completions$/u.test(path)
      ? "chat_completions"
      : path === "/v1"
        ? "v1"
        : path === "/"
          ? "root"
          : "custom";
    return { base_host_class: hostClass, base_path_class: pathClass };
  } catch {
    return { base_host_class: "invalid", base_path_class: "invalid" };
  }
}

export function readAIProviderConfigShape(
  env: NodeJS.ProcessEnv = process.env,
): AIProviderConfigShape {
  const key = selectedCleanKey(env);
  const baseURL = firstNonEmpty(
    env.COACH_API_BASE_URL,
    env.AI_INTEGRATIONS_OPENAI_BASE_URL,
    env.OPENAI_BASE_URL,
  ) ?? DEFAULT_OPENAI_BASE_URL;
  const model = getOpenAIModel(env);
  const safeModelName = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/u.test(model)
    ? model
    : "other";

  return {
    key_present: Boolean(key),
    key_length_class: keyLengthClass(key?.length ?? 0),
    key_prefix_sk: key?.startsWith("sk-") ?? false,
    ...baseClasses(baseURL),
    model_name: safeModelName,
  };
}
