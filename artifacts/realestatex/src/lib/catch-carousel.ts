import { getDailyCatchSelection } from "./catch-creation";
import type { GoldenCatchRecord } from "./catch-golden";

export function getPublishedCatchCarouselItems<T extends {
  isActive: boolean;
  sourceLabel?: string | null;
  sourceUrl?: string | null;
}>(items: readonly T[]): T[] {
  return items.filter((item) => {
    if (!item.isActive || !item.sourceLabel?.trim() || !item.sourceUrl?.trim()) return false;
    try {
      const source = new URL(item.sourceUrl.trim());
      return source.protocol === "https:" && Boolean(source.hostname) && !source.username && !source.password;
    } catch {
      return false;
    }
  });
}

export function getPublishedCatchCarouselItem<T>(
  items: readonly T[],
  index: number,
): T | null {
  if (items.length === 0 || !Number.isInteger(index)) return null;
  return items[((index % items.length) + items.length) % items.length] ?? null;
}

export function getDailyPublishedCatchHighlight<T extends GoldenCatchRecord & {
  sourceUrl?: string | null;
}>(
  items: readonly T[],
  day: string,
): T | null {
  const published = getPublishedCatchCarouselItems(items);
  return getDailyCatchSelection(published, day, undefined, 1)[0]?.candidate ?? null;
}

export function getPublishedNewsfeedItems<T extends {
  isPublished: boolean;
  sourceLabel?: string | null;
  sourceUrl?: string | null;
}>(items: readonly T[]): T[] {
  return items.filter((item) => item.isPublished && Boolean(item.sourceLabel?.trim()) && (() => {
    try {
      const source = new URL(item.sourceUrl?.trim() ?? "");
      return source.protocol === "https:" && Boolean(source.hostname) && !source.username && !source.password;
    } catch {
      return false;
    }
  })());
}
