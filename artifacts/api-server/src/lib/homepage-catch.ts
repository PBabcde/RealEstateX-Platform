import { scoreCatchScannerCandidate, type CatchFeatureEvidence } from "./catch-scanner";

export const MAX_PUBLISHED_HOMEPAGE_CATCHES = 3;

export function getAmsterdamCatchDayKey(value: Date = new Date()): string {
  if (Number.isNaN(value.getTime())) return "datum-onbekend";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Amsterdam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

type DailyHomepageCatch = {
  id: string;
  isActive: boolean;
  sourceLabel: string | null;
  sourceUrl: string | null;
  publishedAt: Date | string | null;
  updatedAt: Date | string | null;
  featureEvidence?: Record<string, CatchFeatureEvidence>;
};

function catchTimestamp(value: Date | string | null): number {
  if (value === null) return 0;
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export function selectDailyPublishedHomepageCatch<T extends DailyHomepageCatch>(
  items: readonly T[],
  day: string,
): T | null {
  const published = items
    .filter((item) =>
      item.isActive &&
      isValidHomepageCatchSource(item.sourceLabel, item.sourceUrl) &&
      scoreCatchScannerCandidate({
        sourceUrl: item.sourceUrl ?? "",
        featureEvidence: item.featureEvidence,
      }).knownCriteria > 0,
    )
    .sort((left, right) =>
      catchTimestamp(right.publishedAt) - catchTimestamp(left.publishedAt) ||
      catchTimestamp(right.updatedAt) - catchTimestamp(left.updatedAt) ||
      left.id.localeCompare(right.id),
    );
  if (published.length === 0) return null;

  const parsedDay = /^\d{4}-\d{2}-\d{2}$/u.test(day)
    ? Date.parse(`${day}T00:00:00.000Z`)
    : Number.NaN;
  const dayNumber = Number.isFinite(parsedDay) ? Math.floor(parsedDay / 86_400_000) : 0;
  const offset = ((dayNumber % published.length) + published.length) % published.length;
  return published[offset] ?? null;
}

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
