type RateWindow = { startedAt: number; count: number };

export function createRateLimiter(limit: number, windowMs: number) {
  const entries = new Map<string, RateWindow>();
  return (key: string, now = Date.now()): boolean => {
    const current = entries.get(key);
    if (!current || now - current.startedAt >= windowMs) {
      entries.set(key, { startedAt: now, count: 1 });
      if (entries.size > 5_000) {
        for (const [entryKey, value] of entries) {
          if (now - value.startedAt >= windowMs) entries.delete(entryKey);
        }
      }
      return true;
    }
    current.count += 1;
    return current.count <= limit;
  };
}
