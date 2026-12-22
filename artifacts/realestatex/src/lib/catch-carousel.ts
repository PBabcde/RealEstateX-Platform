export function getPublishedCatchCarouselItem<T>(
  items: readonly T[],
  index: number,
): T | null {
  if (items.length === 0 || !Number.isInteger(index)) return null;
  return items[((index % items.length) + items.length) % items.length] ?? null;
}
