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
  floorAreaSqm: number | null;
  energyLabel: string | null;
  sourceLabel: string;
  sourceUrl: string;
  askingPrice: number | null;
  ring: HomepageCatchRingFilter | null;
  region: HomepageCatchRegionFilter | null;
  golden: MatchScore;
  eliCriteria: EliEvidenceScore;
}

export type EliCriterionStatus = "match" | "mismatch" | "unknown";

export interface EliEvidenceCriterion {
  key: string;
  label: string;
  status: EliCriterionStatus;
  value: string | null;
  citationExcerpt: string | null;
}

export interface EliEvidenceScore {
  positiveCount: number;
  knownCount: number;
  criteria: EliEvidenceCriterion[];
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

function normalizeSearchTerm(value: string): string {
  return normalizeExact(value)
    .replace(/^(?:in de omgeving van|omgeving van|omgeving|regio)\s+/u, "")
    .replace(/\s+(?:e\s+o|en omgeving)$/u, "")
    .trim();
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

function citedFloorAreaSqm(item: PublishedQuickCatch): number | null {
  if (!hasCitedFeature(item, "floor_area")) return null;
  const match = item.featureEvidence?.floor_area?.value.match(
    /(\d{1,5}(?:[,.]\d{1,2})?)\s*(?:m²|m2|vierkante meter)/iu,
  );
  if (!match) return null;
  const area = Number(match[1].replace(",", "."));
  return Number.isFinite(area) && area > 0 ? area : null;
}

function citedEnergyLabel(item: PublishedQuickCatch): string | null {
  if (!hasCitedFeature(item, "energy_label")) return null;
  const label = item.featureEvidence?.energy_label?.value.trim();
  return label || null;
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

const ELI_CRITERIA: Array<{ key: string; label: string }> = [
  { key: "energy_label", label: "Energielabel bij voorkeur A" },
  { key: "a1_location", label: "Uitstekende/A1-locatie" },
  { key: "transformation", label: "Splitsen of transformeren" },
  { key: "permit_renovation", label: "Vergunningbereidheid verbouwen" },
  { key: "apartment_rental_sale", label: "Appartementen verhuurbaar/verkoopbaar" },
  { key: "parking", label: "Parkeergelegenheid" },
  { key: "floor_area", label: "Circa 250 m² of meer woonruimte" },
  { key: "use_restrictions", label: "Geen gebruiksbeperking of bijzondere regels" },
  { key: "historic", label: "Historisch of monumentaal" },
  { key: "waterfront", label: "Zee, water of gracht" },
  { key: "view", label: "Uitzicht" },
];

function classifyEvidence(key: string, value: string): EliCriterionStatus {
  const normalized = value.normalize("NFKD").toLocaleLowerCase("nl-NL").trim();
  if (!normalized || /^(onbekend|unknown|n\/?a|niet bekend)$/iu.test(normalized)) return "unknown";
  if (key === "energy_label") {
    if (/^a(?:\+{1,3})?(?:\b|$)/iu.test(normalized)) return "match";
    if (/^[a-g](?:\b|$)/iu.test(normalized)) return "mismatch";
    return "unknown";
  }
  if (key === "floor_area") {
    const area = normalized.match(/\b(\d{1,5}(?:[,.]\d{1,2})?)\s*(?:m2|m²|vierkante meter)/iu);
    if (!area) return "unknown";
    return Number(area[1].replace(",", ".")) >= 250 ? "match" : "mismatch";
  }
  const positivePatterns: Record<string, RegExp> = {
    a1_location: /\b(a1|a-locatie|uitstekende locatie|toplocatie)\b/iu,
    transformation: /\b(transformatie|transformeren|splitsing|splitsbaar|splitsen|herbestemming|herindeling)\b/iu,
    permit_renovation: /\b(vergunning verleend|vergunningvrij|vergunningbereid|bereid.{0,35}vergunning|toestemming verleend)\b/iu,
    apartment_rental_sale: /\b(verhuur(?:baar|baarheid)?|verkoop(?:baar|baarheid)?|verhuren|verkopen)\b/iu,
    parking: /\b(parkeerplaats aanwezig|parkeerplaatsen aanwezig|eigen parkeer|parkeren aanwezig)\b/iu,
    use_restrictions: /\b(geen gebruiksbeperking|geen bijzondere gemeentelijke regels|geen bijzondere gebruiksregels|geen beperking)\b/iu,
    historic: /\b(historisch|monument(?:aal)?|rijksmonument|gemeentelijk monument)\b/iu,
    waterfront: /\b(aan zee|aan het water|aan de gracht|aan de rivier|waterfront)\b/iu,
    view: /\b(uitzicht|panorama|vrij uitzicht)\b/iu,
  };
  const negativePatterns: Record<string, RegExp> = {
    a1_location: /\b(geen a1|niet a1|b-locatie|geen toplocatie)\b/iu,
    transformation: /\b(geen splitsing|niet splitsbaar|niet transformeerbaar|splitsing uitgesloten)\b/iu,
    permit_renovation: /\b(vergunning geweigerd|geen vergunning|niet vergunningvrij|geen toestemming)\b/iu,
    apartment_rental_sale: /\b(niet verhuurbaar|verhuur verboden|niet verkoopbaar|verkoop verboden)\b/iu,
    parking: /\b(geen parkeergelegenheid|geen parkeerplaats|parkeren niet mogelijk)\b/iu,
    use_restrictions: /\b(gebruiksbeperking|bijzondere gemeentelijke regels|beschermd gebruik|gebruik uitgesloten)\b/iu,
    historic: /\b(niet historisch|geen monument|geen monumentale status)\b/iu,
    waterfront: /\b(niet aan (?:zee|het water|de gracht)|geen ligging aan het water)\b/iu,
    view: /\b(geen uitzicht|uitzicht ontbreekt)\b/iu,
  };
  if (negativePatterns[key]?.test(normalized)) {
    if (key === "use_restrictions" && /\bgeen (?:gebruiksbeperking|bijzondere gemeentelijke regels|bijzondere gebruiksregels|beperking)\b/iu.test(normalized)) return "match";
    return "mismatch";
  }
  return positivePatterns[key]?.test(normalized) ? "match" : "unknown";
}

function scoreEliEvidence(item: PublishedQuickCatch): EliEvidenceScore {
  const criteria = ELI_CRITERIA.map(({ key, label }) => {
    if (!hasCitedFeature(item, key)) {
      return { key, label, status: "unknown" as const, value: null, citationExcerpt: null };
    }
    const evidence = item.featureEvidence![key]!;
    return {
      key,
      label,
      status: classifyEvidence(key, evidence.value),
      value: evidence.value,
      citationExcerpt: evidence.citationExcerpt,
    };
  });
  return {
    positiveCount: criteria.filter((criterion) => criterion.status === "match").length,
    knownCount: criteria.filter((criterion) => criterion.status !== "unknown").length,
    criteria,
  };
}

function findPublishedMatch(
  input: QuickCatchInput,
  published: readonly PublishedQuickCatch[],
): PublishedQuickCatch | null {
  const inputUrl = input.sourceUrl ? canonicalUrl(input.sourceUrl) : null;
  const inputText = normalizeSearchTerm(input.value);
  return published.find((item) => {
    if (!item.isActive || !item.sourceLabel?.trim() || !item.sourceUrl || !safeHttpsUrl(item.sourceUrl)) {
      return false;
    }
    const itemUrl = canonicalUrl(item.sourceUrl);
    if (inputUrl && itemUrl && inputUrl === itemUrl) return true;
    if (inputUrl || inputText.length < 3) return false;
    const citedLocation = hasCitedFeature(item, "ring_region")
      ? item.featureEvidence?.ring_region?.value
      : null;
    const searchableFields = [item.address, citedLocation]
      .filter((field): field is string => Boolean(field?.trim()))
      .map(normalizeExact);
    return searchableFields.some((field) =>
      field === inputText ||
      field.includes(inputText) ||
      (field.length >= 4 && inputText.includes(field)),
    );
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
      floorAreaSqm: citedFloorAreaSqm(match),
      energyLabel: citedEnergyLabel(match),
      sourceLabel: match.sourceLabel!.trim(),
      sourceUrl,
      askingPrice: priceEvidence && typeof match.askingPrice === "number" ? match.askingPrice : null,
      ring: locationEvidence ? ring : null,
      region: locationEvidence ? region : null,
      golden,
      eliCriteria: scoreEliEvidence(match),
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
      typeof (parsed as Partial<PrivateQuickCatchResult>).submittedAt !== "string" ||
      !["https_url", "address_or_idea"].includes((parsed as Partial<PrivateQuickCatchResult>).kind ?? "") ||
      !((parsed as Partial<PrivateQuickCatchResult>).match === null ||
        typeof (parsed as Partial<PrivateQuickCatchResult>).match === "object")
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
