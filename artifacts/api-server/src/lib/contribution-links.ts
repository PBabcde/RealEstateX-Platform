export const CONTRIBUTION_AMOUNTS_EUR = [5, 10, 25, 50] as const;

export type ContributionLink = {
  amountEur: (typeof CONTRIBUTION_AMOUNTS_EUR)[number];
  href: string;
  platform: "realestatex";
};

function expiryTime(raw: string | undefined): number | null | "invalid" {
  const value = raw?.trim();
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/u.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) return "invalid";
    return date.getTime();
  }
  if (!/(?:Z|[+-]\d{2}:\d{2})$/iu.test(value)) return "invalid";
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : "invalid";
}

export function getContributionLinks(
  env: NodeJS.ProcessEnv = process.env,
  now = Date.now(),
): ContributionLink[] {
  const expiresAt = expiryTime(env.TIKKIE_LINKS_EXPIRES_AT);
  if (expiresAt === "invalid" || (typeof expiresAt === "number" && now > expiresAt)) {
    return [];
  }

  return CONTRIBUTION_AMOUNTS_EUR.flatMap((amountEur) => {
    const raw = env[`TIKKIE_LINK_${amountEur}`]?.trim();
    if (!raw) return [];
    try {
      const url = new URL(raw);
      if (url.protocol !== "https:" || url.username || url.password) return [];
      return [{ amountEur, href: url.toString(), platform: "realestatex" as const }];
    } catch {
      return [];
    }
  });
}
