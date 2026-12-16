import { getOpenAIModel } from "./ai-model";

export const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";

export type AIProviderConfiguration = {
  configured: boolean;
  apiKey?: string;
  baseURL?: string;
  model: string;
  error?: "missing_credentials" | "invalid_base_url";
};

function firstNonEmpty(...values: Array<string | undefined>): string | undefined {
  return values.map((value) => value?.trim()).find((value) => Boolean(value));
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
  const apiKey = firstNonEmpty(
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
  if (!apiKey) {
    return { configured: false, model, error: "missing_credentials" };
  }
  return { configured: true, apiKey, baseURL, model };
}

export function isAIProviderConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return readAIProviderConfig(env).configured;
}
