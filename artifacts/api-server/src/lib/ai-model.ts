export const DEFAULT_OPENAI_MODEL = "gpt-6-luna";

export function getOpenAIModel(env: NodeJS.ProcessEnv = process.env): string {
  return env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL;
}
