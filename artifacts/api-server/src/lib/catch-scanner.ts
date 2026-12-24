export const CATCH_SCANNER_TARGETS = [
  { id: "own", label: "Eigen objecten", region: "Eigen invoer" },
  { id: "ring1", label: "Ring 1 · Gorinchem e.o.", region: "Gorinchem e.o." },
  { id: "ring2", label: "Ring 2 · Het Gooi", region: "Het Gooi" },
  { id: "ring3-vlaanderen", label: "Ring 3 · Vlaanderen", region: "Vlaanderen" },
  { id: "ring3-spain", label: "Ring 3 · Spanje", region: "Spanje" },
  { id: "ring3-portugal", label: "Ring 3 · Portugal", region: "Portugal", inDevelopment: true },
  { id: "ring3-panama", label: "Ring 3 · Panama", region: "Panama", inDevelopment: true },
] as const;

export type CatchScannerTargetId = (typeof CATCH_SCANNER_TARGETS)[number]["id"];
export type CatchScannerSourceType = "rss" | "api" | "open_data" | "manual";
export type CatchScannerPermission = "needs_permission" | "owner_confirmed" | "revoked";
export type CatchScannerTargetState =
  | "not_linked"
  | "permission_needed"
  | "connector_unavailable"
  | "in_development"
  | "empty"
  | "failed";

export const DEFAULT_CATCH_SCANNER_TARGET_IDS = CATCH_SCANNER_TARGETS
  .filter((target) => !("inDevelopment" in target) || !target.inDevelopment)
  .map((target) => target.id);
export const DEFAULT_CATCH_SCANNER_DAILY_TARGET_COUNT = 1;

const RING_TARGETS = CATCH_SCANNER_TARGETS.filter(
  (target) => target.id !== "own" && (!("inDevelopment" in target) || !target.inDevelopment),
);
const GOLDEN_BUDGET = 600_000;

function getTransformationEvidenceStatus(value: string | undefined): "match" | "mismatch" | "unknown" {
  const text = value?.trim();
  if (!text || !isKnownEvidenceText(text)) return "unknown";
  const normalized = text.normalize("NFKD").toLocaleLowerCase("nl-NL");
  if (/\b(geen|niet|nee|onmogelijk|uitgesloten|ongeschikt)\b/u.test(normalized)) return "mismatch";
  if (/\b(transformatie|transformeren|splitsing|splitsbaar|splitsen|studio(?:'s)?|appartementen|meerdere eenheden|potentieel|mogelijk)\b/u.test(normalized)) return "match";
  return "unknown";
}

function isKnownEvidenceText(value: string | undefined): boolean {
  if (!value?.trim()) return false;
  return !/^(onbekend|unknown|n\/?a|niet bekend)$/iu.test(value.trim());
}

export const CATCH_FEATURES = [
  { key: "waterfront", label: "Aan zee, water of gracht" },
  { key: "historic", label: "Historisch of monumentaal" },
  { key: "a1_location", label: "A1-locatie" },
  { key: "view", label: "Uitzicht" },
  { key: "transformation", label: "Transformatie of splitsing" },
  { key: "asking_price", label: "Vraagprijs" },
  { key: "energy_label", label: "Energielabel" },
  { key: "build_year", label: "Bouwjaar" },
  { key: "vacancy", label: "Leegstand" },
  { key: "owner_use_and_remainder", label: "Eigen gebruik en restgebruik" },
  { key: "ring_region", label: "Ring en regio" },
  { key: "permit_renovation", label: "Vergunningbereidheid verbouwen" },
  { key: "apartment_rental_sale", label: "Appartementen verhuurbaar/verkoopbaar" },
  { key: "parking", label: "Parkeergelegenheid" },
  { key: "floor_area", label: "Woonoppervlakte" },
  { key: "use_restrictions", label: "Gebruiksbeperkingen en gemeentelijke regels" },
] as const;

export type CatchFeatureKey = (typeof CATCH_FEATURES)[number]["key"];
export interface CatchFeatureEvidence {
  value: string;
  sourceUrl: string;
  citationExcerpt: string;
}
export type CatchFeatureEvidenceMap = Partial<Record<CatchFeatureKey, CatchFeatureEvidence>>;

export function isCatchFeatureKey(value: unknown): value is CatchFeatureKey {
  return typeof value === "string" && CATCH_FEATURES.some((feature) => feature.key === value);
}

export function validateCatchFeatureEvidence(
  value: unknown,
  parentSourceUrl: string | null | undefined,
): value is CatchFeatureEvidenceMap {
  if (value === undefined || value === null) return true;
  if (typeof value !== "object" || Array.isArray(value)) return false;
  const parent = parseCleanHttpsUrl(parentSourceUrl);
  if (!parent) return Object.keys(value).length === 0;
  for (const [key, rawEvidence] of Object.entries(value)) {
    if (!isCatchFeatureKey(key) || !rawEvidence || typeof rawEvidence !== "object" || Array.isArray(rawEvidence)) {
      return false;
    }
    const evidence = rawEvidence as Partial<CatchFeatureEvidence>;
    const source = parseCleanHttpsUrl(evidence.sourceUrl);
    if (
      !source ||
      source.hostname.toLowerCase() !== parent.hostname.toLowerCase() ||
      typeof evidence.value !== "string" ||
      evidence.value.trim().length < 1 ||
      evidence.value.length > 300 ||
      typeof evidence.citationExcerpt !== "string" ||
      evidence.citationExcerpt.trim().length < 20 ||
      evidence.citationExcerpt.length > 1000
    ) return false;
  }
  return true;
}

export function isCatchTargetInDevelopment(targetId: CatchScannerTargetId): boolean {
  const target = CATCH_SCANNER_TARGETS.find((item) => item.id === targetId);
  return Boolean(target && "inDevelopment" in target && target.inDevelopment);
}

export function isCatchScannerTargetId(value: unknown): value is CatchScannerTargetId {
  return typeof value === "string" && CATCH_SCANNER_TARGETS.some((target) => target.id === value);
}

export function isCatchScannerSourceType(value: unknown): value is CatchScannerSourceType {
  return value === "rss" || value === "api" || value === "open_data" || value === "manual";
}

export function isCatchScannerPermission(value: unknown): value is CatchScannerPermission {
  return value === "needs_permission" || value === "owner_confirmed" || value === "revoked";
}

export function getAmsterdamDayKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Amsterdam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) throw new Error("Could not determine the Amsterdam calendar date");
  return `${year}-${month}-${day}`;
}

function dayOrdinal(dayKey: string): number {
  const parsed = Date.parse(`${dayKey}T00:00:00.000Z`);
  if (!Number.isFinite(parsed)) throw new Error("Invalid scanner day key");
  return Math.floor(parsed / 86_400_000);
}

export function getDailyCatchScannerTargets(
  dayKey: string,
  enabledTargetIds: readonly string[],
  dailyTargetCount: number,
): CatchScannerTargetId[] {
  const enabled = new Set(
    CATCH_SCANNER_TARGETS
      .filter((target) => enabledTargetIds.includes(target.id) && (!("inDevelopment" in target) || !target.inDevelopment))
      .map((target) => target.id),
  );
  const targetCount = Math.max(1, Math.min(CATCH_SCANNER_TARGETS.length, Math.trunc(dailyTargetCount) || 1));
  const selected: CatchScannerTargetId[] = [];
  if (enabled.has("own") && targetCount > 0) selected.push("own");

  const rotating = RING_TARGETS.filter((target) => enabled.has(target.id));
  if (rotating.length === 0) return selected;
  const start = dayOrdinal(dayKey) % rotating.length;
  const regionalCount = Math.min(rotating.length, targetCount - selected.length || (selected.length === 0 ? 1 : 0));
  for (let index = 0; index < regionalCount; index += 1) {
    selected.push(rotating[(start + index) % rotating.length].id);
  }
  return selected;
}

export interface ScannerSourceStateInput {
  permissionStatus: CatchScannerPermission;
  targetIds: readonly string[];
}

export function getCatchScannerTargetState(
  targetId: CatchScannerTargetId,
  sources: readonly ScannerSourceStateInput[],
): { state: CatchScannerTargetState; explanation: string } {
  if (isCatchTargetInDevelopment(targetId)) {
    return {
      state: "in_development",
      explanation: "Deze regio is in ontwikkeling en wordt nog niet gescand; er worden geen vondsten beloofd.",
    };
  }
  const matching = sources.filter((source) => source.targetIds.includes(targetId));
  if (matching.length === 0) {
    return {
      state: "not_linked",
      explanation: "Er is geen bron aan dit doel gekoppeld; er is niets opgehaald.",
    };
  }
  if (!matching.some((source) => source.permissionStatus === "owner_confirmed")) {
    return {
      state: "permission_needed",
      explanation: "Een bron is geregistreerd, maar toestemming of licentie is nog niet bevestigd.",
    };
  }
  return {
    state: "connector_unavailable",
    explanation: "Toestemming is door de eigenaar bevestigd, maar er is nog geen werkende connector gekoppeld.",
  };
}

export function getCatchScannerTargetStatusAfterRun(
  targetId: CatchScannerTargetId,
  sources: readonly ScannerSourceStateInput[],
  latestRun: { status: string; explanation: string; resultCount: number } | null,
): {
  state: CatchScannerTargetState;
  explanation: string;
  resultCount: number;
} {
  const derived = getCatchScannerTargetState(targetId, sources);
  if (latestRun?.status === "failed") {
    return { state: "failed", explanation: latestRun.explanation, resultCount: 0 };
  }
  if (latestRun?.status === "empty") {
    return {
      state: "empty",
      explanation: "De gekoppelde bron gaf geen resultaten terug.",
      resultCount: 0,
    };
  }
  return {
    ...derived,
    resultCount: latestRun?.resultCount ?? 0,
  };
}

export function parseCleanHttpsUrl(value: unknown): URL | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const parsed = new URL(value);
    if (
      parsed.protocol !== "https:" ||
      !parsed.hostname ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash
    ) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function canonicalScannerUrl(value: string): string | null {
  const parsed = parseCleanHttpsUrl(value);
  if (!parsed) return null;
  parsed.hostname = parsed.hostname.toLowerCase();
  parsed.pathname = parsed.pathname.replace(/\/+$/u, "") || "/";
  return parsed.toString();
}

export function normalizeScannerAddress(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  return value
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("nl-NL")
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .trim()
    .replace(/\s+/gu, " ")
    .slice(0, 500) || null;
}

export interface ScannerCandidateInput {
  targetId: string;
  title: string;
  sourceUrl: string;
  citationExcerpt: string;
  address?: string | null;
  location?: string | null;
  askingPrice?: number | null;
  featureEvidence?: CatchFeatureEvidenceMap | null;
}

export interface ScannerSourceForCandidate {
  id: string;
  name: string | null;
  url: string | null;
  permissionStatus: string;
  targetIds: string[];
}

export type ScannerScoreCriterion = {
  key: "location" | "budget" | "transformation" | "owner_use";
  label: string;
  status: "match" | "mismatch" | "unknown";
  points: number;
  weight: number;
  explanation: string;
};

export function scoreCatchScannerCandidate(
  input: Pick<ScannerCandidateInput, "location" | "askingPrice" | "featureEvidence">,
): { matchScore: number | null; scoreExplanation: ScannerScoreCriterion[] } {
  const location = input.location?.trim();
  const citedLocation = isKnownEvidenceText(input.featureEvidence?.ring_region?.value)
    ? input.featureEvidence!.ring_region!.value.trim()
    : "";
  const locationMatches = citedLocation
    ? /\b(gorinchem|alphen(?: aan den rijn)?)\b/iu.test(citedLocation)
    : false;
  const budgetKnown = typeof input.askingPrice === "number" &&
    Number.isFinite(input.askingPrice) &&
    isKnownEvidenceText(input.featureEvidence?.asking_price?.value);
  const transformationStatus = getTransformationEvidenceStatus(input.featureEvidence?.transformation?.value);
  const criteria: ScannerScoreCriterion[] = [
    {
      key: "location",
      label: "Gorinchem of Alphen aan den Rijn",
      status: citedLocation ? (locationMatches ? "match" : "mismatch") : "unknown",
      points: locationMatches ? 30 : 0,
      weight: 30,
      explanation: citedLocation
        ? locationMatches
          ? "De opgegeven plaats komt overeen met het Golden-profiel."
          : "De opgegeven plaats is bekend maar valt buiten de genoemde Golden-plaatsen."
        : location
          ? "Plaats is ingevoerd, maar heeft geen kenmerkcitaat; dit criterium blijft onbekend."
          : "Plaats is onbekend; dit criterium krijgt geen punten.",
    },
    {
      key: "budget",
      label: "Vraagprijs binnen circa € 600.000",
      status: budgetKnown ? (input.askingPrice! <= GOLDEN_BUDGET ? "match" : "mismatch") : "unknown",
      points: budgetKnown && input.askingPrice! <= GOLDEN_BUDGET ? 30 : 0,
      weight: 30,
      explanation: budgetKnown
        ? input.askingPrice! <= GOLDEN_BUDGET
          ? "De bekende vraagprijs valt binnen het richtbudget."
          : "De bekende vraagprijs ligt boven het richtbudget."
        : "Vraagprijs zonder kenmerkcitaat blijft onbekend en krijgt geen punten.",
    },
    {
      key: "transformation",
      label: "Transformatie of splitsing",
      status: transformationStatus,
      points: transformationStatus === "match" ? 25 : 0,
      weight: 25,
      explanation: transformationStatus === "match"
        ? "De bronvermelding noemt een mogelijke transformatie; dit is nog niet gecontroleerd."
        : transformationStatus === "mismatch"
          ? "De bronvermelding geeft aan dat transformatie/splitsing niet mogelijk is."
          : "De bron geeft hierover geen controleerbare aanwijzing; onbekend krijgt geen punten.",
    },
    {
      key: "owner_use",
      label: "Deel eigen gebruik",
      status: "unknown",
      points: 0,
      weight: 15,
      explanation: input.featureEvidence?.owner_use_and_remainder?.value.trim()
        ? "Broncitaat vastgelegd; het profiel heeft geen exacte verdeling ingesteld, dus er worden geen punten toegekend."
        : "Eigen gebruik is niet vastgesteld en krijgt geen punten.",
    },
  ];
  const known = criteria.some((criterion) => criterion.status !== "unknown");
  return {
    matchScore: known ? criteria.reduce((sum, criterion) => sum + criterion.points, 0) : null,
    scoreExplanation: criteria,
  };
}

export type ScannerCandidateBuildError =
  | "invalid_target"
  | "invalid_source_url"
  | "source_not_confirmed"
  | "source_target_mismatch"
  | "source_url_host_mismatch"
  | "source_missing_identity"
  | "invalid_candidate";

export function validateScannerCandidate(
  input: ScannerCandidateInput,
  source: ScannerSourceForCandidate,
): { ok: true; sourceUrl: string; sourceUrlKey: string; normalizedAddress: string | null } |
  { ok: false; error: ScannerCandidateBuildError } {
  if (!isCatchScannerTargetId(input.targetId)) return { ok: false, error: "invalid_target" };
  if (source.permissionStatus !== "owner_confirmed") return { ok: false, error: "source_not_confirmed" };
  if (!source.targetIds.includes(input.targetId)) return { ok: false, error: "source_target_mismatch" };
  if (!source.name?.trim() || !source.url) return { ok: false, error: "source_missing_identity" };

  const candidateUrl = parseCleanHttpsUrl(input.sourceUrl);
  const registeredUrl = parseCleanHttpsUrl(source.url);
  if (!candidateUrl || !registeredUrl) return { ok: false, error: "invalid_source_url" };
  if (candidateUrl.hostname.toLowerCase() !== registeredUrl.hostname.toLowerCase()) {
    return { ok: false, error: "source_url_host_mismatch" };
  }
  if (
    input.title.trim().length < 3 ||
    input.title.length > 180 ||
    input.citationExcerpt.trim().length < 20 ||
    input.citationExcerpt.length > 2000 ||
    (input.askingPrice != null && (!Number.isFinite(input.askingPrice) || input.askingPrice < 0))
  ) return { ok: false, error: "invalid_candidate" };
  const sourceUrlKey = canonicalScannerUrl(input.sourceUrl);
  if (!sourceUrlKey) return { ok: false, error: "invalid_source_url" };
  for (const [key, evidence] of Object.entries(input.featureEvidence ?? {})) {
    if (!isCatchFeatureKey(key) || !evidence || typeof evidence !== "object") {
      return { ok: false, error: "invalid_candidate" };
    }
    const evidenceUrl = parseCleanHttpsUrl(evidence.sourceUrl);
    if (
      !evidenceUrl ||
      evidenceUrl.hostname.toLowerCase() !== registeredUrl.hostname.toLowerCase() ||
      typeof evidence.value !== "string" ||
      evidence.value.trim().length < 1 ||
      evidence.value.length > 300 ||
      typeof evidence.citationExcerpt !== "string" ||
      evidence.citationExcerpt.trim().length < 20 ||
      evidence.citationExcerpt.length > 1000
    ) return { ok: false, error: "invalid_candidate" };
  }
  return {
    ok: true,
    sourceUrl: candidateUrl.toString(),
    sourceUrlKey,
    normalizedAddress: normalizeScannerAddress(input.address),
  };
}

export function canManageCatchScanner(isPinSession: boolean): boolean {
  return isPinSession;
}

export function buildUnpublishedCatchDraft(input: {
  candidate: {
    targetId: CatchScannerTargetId;
    title: string;
    address: string | null;
    location: string | null;
    askingPrice: number | null;
    citationExcerpt: string;
    sourceName: string;
    sourceUrl: string;
    featureEvidence?: CatchFeatureEvidenceMap | null;
  };
  actorId: string;
}) {
  const ring3Region =
    input.candidate.targetId === "ring3-vlaanderen" ? "vlaanderen" :
    input.candidate.targetId === "ring3-spain" ? "spain" :
    input.candidate.targetId === "ring3-portugal" ? "portugal" :
    input.candidate.targetId === "ring3-panama" ? "panama" :
    null;
  const searchRing =
    input.candidate.targetId === "ring1" ? "ring1" :
    input.candidate.targetId === "ring2" ? "ring2" :
    input.candidate.targetId.startsWith("ring3-") ? "ring3" :
    null;
  return {
    title: input.candidate.title,
    address: input.candidate.address?.trim() || "Onbekend",
    summary: input.candidate.citationExcerpt.slice(0, 1200),
    location: input.candidate.location?.trim() || "Onbekend",
    searchRing,
    ring3Region,
    ownerEntered: true,
    askingPrice: input.candidate.askingPrice,
    sourceLabel: input.candidate.sourceName,
    sourceUrl: input.candidate.sourceUrl,
    detailUrl: input.candidate.sourceUrl,
    featureEvidence: input.candidate.featureEvidence ?? {},
    isActive: false,
    publishedAt: null,
    createdBy: input.actorId,
  };
}

export function isValidPublicNewsCitation(sourceLabel: string | null, sourceUrl: string | null): boolean {
  return Boolean(sourceLabel?.trim() && parseCleanHttpsUrl(sourceUrl));
}

export function isCitationFromPermittedSource(
  sourceLabel: string | null,
  sourceUrl: string | null,
  sources: readonly { url: string | null; permissionStatus: string }[],
): boolean {
  if (!isValidPublicNewsCitation(sourceLabel, sourceUrl)) return false;
  const url = parseCleanHttpsUrl(sourceUrl);
  if (!url) return false;
  return sources.some((source) => {
    if (source.permissionStatus !== "owner_confirmed") return false;
    const registered = parseCleanHttpsUrl(source.url);
    return registered?.hostname.toLowerCase() === url.hostname.toLowerCase();
  });
}
