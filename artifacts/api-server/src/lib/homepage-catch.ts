export const MAX_PUBLISHED_HOMEPAGE_CATCHES = 3;

export function isValidHomepageCatchSource(
  sourceLabel: string | null | undefined,
  sourceUrl: string | null | undefined,
): boolean {
  if (!sourceLabel?.trim() || !sourceUrl?.trim()) return false;
  try {
    const parsed = new URL(sourceUrl.trim());
    return parsed.protocol === "https:" && Boolean(parsed.hostname) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function canKeepHomepageCatchPublished(
  existing: { isActive: boolean; sourceLabel: string | null; sourceUrl: string | null },
  patch: { isActive?: boolean; sourceLabel?: string | null; sourceUrl?: string | null },
): boolean {
  const nextActive = patch.isActive ?? existing.isActive;
  if (!nextActive) return true;
  const nextSourceLabel = patch.sourceLabel !== undefined ? patch.sourceLabel : existing.sourceLabel;
  const nextSourceUrl = patch.sourceUrl !== undefined ? patch.sourceUrl : existing.sourceUrl;
  return isValidHomepageCatchSource(nextSourceLabel, nextSourceUrl);
}

export function buildHomepageCatchDraft<T extends Record<string, unknown>>(input: T, actorId: string) {
  return {
    ...input,
    isActive: false as const,
    publishedAt: null,
    createdBy: actorId,
  };
}

export function canPublishHomepageCatch(
  activeCount: number,
  isAlreadyActive: boolean,
): boolean {
  return isAlreadyActive || activeCount < MAX_PUBLISHED_HOMEPAGE_CATCHES;
}

export function buildHomepageCatchPublicationPatch(
  isActive: boolean | undefined,
  publishedAt: Date,
): { isActive?: boolean; publishedAt?: Date } {
  if (isActive === undefined) return {};
  return isActive ? { isActive: true, publishedAt } : { isActive: false };
}
