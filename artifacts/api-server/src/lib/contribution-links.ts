export const CONTRIBUTION_AMOUNTS_EUR = [5, 10, 25, 50] as const;

const BUILT_IN_LINKS: Record<(typeof CONTRIBUTION_AMOUNTS_EUR)[number], string> = {
  5: "https://tikkie.me/pay/jqp8v4gorgb1kbbqa4b7",
  10: "https://tikkie.me/pay/avetleagujnb8lgsteis",
  25: "https://tikkie.me/pay/qd2ugsnnl56ebpvlldfu",
  50: "https://tikkie.me/pay/fhbd0j2qjdfiafvpbnf8",
};
const BUILT_IN_EXPIRY = "2027-01-06";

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
  const builtInExpiresAt = expiryTime(BUILT_IN_EXPIRY);
  const configuredExpiresAt = expiryTime(env.TIKKIE_LINKS_EXPIRES_AT);
  const configuredLinksAreNewer =
    typeof configuredExpiresAt === "number" &&
    typeof builtInExpiresAt === "number" &&
    configuredExpiresAt > builtInExpiresAt;
  const expiresAt = configuredLinksAreNewer ? configuredExpiresAt : builtInExpiresAt;

  if (expiresAt === "invalid" || (typeof expiresAt === "number" && now > expiresAt)) {
    return [];
  }

  return CONTRIBUTION_AMOUNTS_EUR.flatMap((amountEur) => {
    const raw = configuredLinksAreNewer
      ? env[`TIKKIE_LINK_${amountEur}`]?.trim()
      : BUILT_IN_LINKS[amountEur];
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
