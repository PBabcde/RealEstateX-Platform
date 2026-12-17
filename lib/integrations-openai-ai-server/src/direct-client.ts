import OpenAI, {
  APIConnectionError,
  APIConnectionTimeoutError,
} from "openai";

export {
  APIConnectionError as OpenAIAPIConnectionError,
  APIConnectionTimeoutError as OpenAIAPIConnectionTimeoutError,
};

export function createOpenAIClient(apiKey: string, baseURL?: string): OpenAI {
  return new OpenAI({
    apiKey,
    ...(baseURL ? { baseURL } : {}),
  });
}

export function isOpenAIConnectionError(error: unknown): error is APIConnectionError {
  return error instanceof APIConnectionError;
}

export function isOpenAIConnectionTimeoutError(
  error: unknown,
): error is APIConnectionTimeoutError {
  return error instanceof APIConnectionTimeoutError;
}
