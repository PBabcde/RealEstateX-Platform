export function buildHomepageCatchDraft<T extends Record<string, unknown>>(input: T, actorId: string) {
  return {
    ...input,
    isActive: false as const,
    publishedAt: null,
    createdBy: actorId,
  };
}

export function buildHomepageCatchPublicationPatch(
  isActive: boolean | undefined,
  publishedAt: Date,
): { isActive?: boolean; publishedAt?: Date } {
  if (isActive === undefined) return {};
  return isActive ? { isActive: true, publishedAt } : { isActive: false };
}
