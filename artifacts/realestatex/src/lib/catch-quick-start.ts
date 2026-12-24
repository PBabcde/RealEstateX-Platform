import {
  createDefaultGoldenProfile,
  scoreGoldenMatch,
  type CatchCandidateFacts,
  type GoldenWishProfile,
  type HomepageCatchRegionFilter,
  type HomepageCatchRingFilter,
  type MatchScore,
} from "./catch-golden.ts";

export const QUICK_CATCH_STORAGE_KEY = "realestatex-private-quick-catch-v1";
const MAX_QUICK_INPUT_LENGTH = 500;

export type QuickCatchInputKind = "https_url" | "address_or_idea";

export interface QuickCatchInput {
  value: string;
  kind: QuickCatchInputKind;
  sourceUrl: string | null;
}

export interface QuickCatchMatch {
  id: string;
  title: string;
  address: string | null;
  location: string | null;
  sourceLabel: string;
  sourceUrl: string;
  askingPrice: number | null;
  ring: HomepageCatchRingFilter | null;
  region: HomepageCatchRegionFilter | null;
  golden: MatchScore;
}

export interface PrivateQuickCatchResult {
  version: 1;
  input: string;
  kind: QuickCatchInputKind;
  sourceUrl: string | null;
  submittedAt: string;
  match: QuickCatchMatch | null;
  scoreExplanation: string;
}

export interface PublishedQuickCatch {
  id: string;
  title: string;
  isActive: boolean;
  address?: string | null;
  location?: string | null;
  sourceLabel?: string | null;
  sourceUrl?: string | null;
  askingPrice?: number | null;
  searchRing?: string | null;
  ring3Region?: string | null;
  featureEvidence?: Record<string, {
    value: string;
    sourceUrl: string;
    citationExcerpt: string;
  } | undefined> | null;
}

export type QuickCatchValidation =
  | { ok: true; input: QuickCatchInput }
  | { ok: false; message: string };

function safeHttpsUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      !url.hostname ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function validateQuickCatchInput(value: string): QuickCatchValidation {
  const input = value.trim();
  if (!input) return { ok: false, message: "Vul een adres, HTTPS-link of idee in." };
  if (input.length > MAX_QUICK_INPUT_LENGTH) {
    return { ok: false, message: `Houd de invoer onder ${MAX_QUICK_INPUT_LENGTH} tekens.` };
  }
  if (/^https?:\/\//iu.test(input)) {
    const sourceUrl = safeHttpsUrl(input);
    if (!sourceUrl) {
      return { ok: false, message: "Gebruik een veilige HTTPS-link zonder inloggegevens, query of fragment." };
    }
    return { ok: true, input: { value: input, kind: "https_url", sourceUrl } };
  }
  return { ok: true, input: { value: input, kind: "address_or_idea", sourceUrl: null } };
}

function normalizeExact(value: string): string {
  return value.normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("nl-NL")
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .trim()
    .replace(/\s+/gu, " ");
}

function canonicalUrl(value: string): string | null {
  const safe = safeHttpsUrl(value);
  if (!safe) return null;
  const url = new URL(safe);
  url.hostname = url.hostname.toLowerCase();
  url.pathname = url.pathname.replace(/\/+$/u, "") || "/";
  return url.toString();
}

function hasCitedFeature(
  item: PublishedQuickCatch,
  key: string,
): boolean {
  const evidence = item.featureEvidence?.[key];
  return Boolean(
    evidence?.value.trim() &&
    evidence.citationExcerpt.trim().length >= 20 &&
    evidence.sourceUrl === item.sourceUrl &&
    safeHttpsUrl(evidence.sourceUrl),
  );
}

function verifiedFacts(item: PublishedQuickCatch): CatchCandidateFacts {
  const facts: CatchCandidateFacts = {};
  const evidence = item.featureEvidence ?? {};
  if (hasCitedFeature(item, "ring_region")) {
    facts.location = evidence.ring_region!.value;
  }
  if (hasCitedFeature(item, "asking_price") && typeof item.askingPrice === "number") {
    facts.askingPrice = item.askingPrice;
  }
  if (hasCitedFeature(item, "transformation")) {
    facts.transformationPotential = evidence.transformation!.value;
  }
  if (hasCitedFeature(item, "energy_label")) {
    facts.energyLabel = evidence.energy_label!.value;
  }
  return facts;
}

function findPublishedMatch(
  input: QuickCatchInput,
  published: readonly PublishedQuickCatch[],
): PublishedQuickCatch | null {
  const inputUrl = input.sourceUrl ? canonicalUrl(input.sourceUrl) : null;
  const inputText = normalizeExact(input.value);
  return published.find((item) => {
    if (!item.isActive || !item.sourceLabel?.trim() || !item.sourceUrl || !safeHttpsUrl(item.sourceUrl)) {
      return false;
    }
    const itemUrl = canonicalUrl(item.sourceUrl);
    if (inputUrl && itemUrl && inputUrl === itemUrl) return true;
    return Boolean(item.address?.trim() && normalizeExact(item.address) === inputText);
  }) ?? null;
}

function ringAndRegion(item: PublishedQuickCatch): {
  ring: HomepageCatchRingFilter | null;
  region: HomepageCatchRegionFilter | null;
} {
  const ring = item.searchRing === "ring1" || item.searchRing === "ring2" || item.searchRing === "ring3"
    ? item.searchRing
    : null;
  const regions: HomepageCatchRegionFilter[] = ["vlaanderen", "spain", "portugal", "panama"];
  const region = regions.includes(item.ring3Region as HomepageCatchRegionFilter)
    ? item.ring3Region as HomepageCatchRegionFilter
    : null;
  return { ring, region };
}

export function createPrivateQuickCatchResult(
  rawInput: string,
  published: readonly PublishedQuickCatch[],
  profile: GoldenWishProfile = createDefaultGoldenProfile(),
  submittedAt = new Date().toISOString(),
): PrivateQuickCatchResult | null {
  const validated = validateQuickCatchInput(rawInput);
  if (!validated.ok) return null;
  const match = findPublishedMatch(validated.input, published);
  if (!match) {
    return {
      version: 1,
      input: validated.input.value,
      kind: validated.input.kind,
      sourceUrl: validated.input.sourceUrl,
      submittedAt,
      match: null,
      scoreExplanation: "Geen exact passende gepubliceerde Catch met bron gevonden. Er is niets opgehaald; alle kenmerken blijven onbekend en krijgen geen punten.",
    };
  }
  const sourceUrl = safeHttpsUrl(match.sourceUrl!)!;
  const features = verifiedFacts(match);
  const golden = scoreGoldenMatch(profile, features);
  const locationEvidence = hasCitedFeature(match, "ring_region");
  const priceEvidence = hasCitedFeature(match, "asking_price");
  const { ring, region } = ringAndRegion(match);
  return {
    version: 1,
    input: validated.input.value,
    kind: validated.input.kind,
    sourceUrl: validated.input.sourceUrl,
    submittedAt,
    match: {
      id: match.id,
      title: match.title || "Titel onbekend",
      address: match.address ?? null,
      location: locationEvidence ? match.featureEvidence?.ring_region?.value ?? null : null,
      sourceLabel: match.sourceLabel!.trim(),
      sourceUrl,
      askingPrice: priceEvidence && typeof match.askingPrice === "number" ? match.askingPrice : null,
      ring: locationEvidence ? ring : null,
      region: locationEvidence ? region : null,
      golden,
    },
    scoreExplanation: "Alleen gepubliceerde gegevens met een citaat uit dezelfde bron tellen mee. Niet onderbouwde kenmerken blijven onbekend en leveren geen punten op.",
  };
}

export function readPrivateQuickCatchResult(storage: Pick<Storage, "getItem">): PrivateQuickCatchResult | null {
  try {
    const raw = storage.getItem(QUICK_CATCH_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      !parsed || typeof parsed !== "object" ||
      (parsed as Partial<PrivateQuickCatchResult>).version !== 1 ||
      typeof (parsed as Partial<PrivateQuickCatchResult>).input !== "string" ||
      typeof (parsed as Partial<PrivateQuickCatchResult>).submittedAt !== "string"
    ) return null;
    return parsed as PrivateQuickCatchResult;
  } catch {
    return null;
  }
}

export function savePrivateQuickCatchResult(
  result: PrivateQuickCatchResult,
  storage: Pick<Storage, "setItem">,
): boolean {
  try {
    storage.setItem(QUICK_CATCH_STORAGE_KEY, JSON.stringify(result));
    return true;
  } catch {
    return false;
  }
}

export function clearPrivateQuickCatchResult(storage: Pick<Storage, "removeItem">): void {
  storage.removeItem(QUICK_CATCH_STORAGE_KEY);
}
