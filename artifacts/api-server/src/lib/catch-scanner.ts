export const OFFICIAL_PUBLIC_CONNECTOR_SOURCES = [
  {
    id: "6ebff5bd-7b49-4e59-8c5b-4b12cc86d621",
    name: "Officiële bekendmakingen · Omgevingsvergunningen",
    url: "https://repository.overheid.nl/sru",
    sourceType: "open_data",
    connectorKind: "json_api",
    permissionEvidenceUrl: "https://data.overheid.nl/dataset/officiele-bekendmakingen",
    licenseTermsUrl: "https://data.overheid.nl/dataset/officiele-bekendmakingen",
    targetIds: ["ring1", "ring2"],
  },
  {
    id: "f3d15f0d-2df8-44f7-b5fd-f385b18793e7",
    name: "RVO · openbare subsidieregelingen",
    url: "https://www.rvo.nl/api/v1/opendata/subsidies",
    sourceType: "open_data",
    connectorKind: "json_api",
    permissionEvidenceUrl: "https://www.rvo.nl/onderwerpen/open-data",
    licenseTermsUrl: "https://www.rvo.nl/onderwerpen/open-data",
    targetIds: ["ring1", "ring2"],
  },
] as const;

const VERIFIED_PUBLIC_CONNECTOR_URLS = new Set<string>(
  OFFICIAL_PUBLIC_CONNECTOR_SOURCES.map((source) => source.url),
);

export function isVerifiedPublicConnectorUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      VERIFIED_PUBLIC_CONNECTOR_URLS.has(url.toString());
  } catch {
    return false;
  }
}

export function isVerifiedPublicConnectorRegistration(input: {
  url: string | null | undefined;
  permissionEvidenceUrl: string | null | undefined;
  licenseTermsUrl: string | null | undefined;
}): boolean {
  const source = OFFICIAL_PUBLIC_CONNECTOR_SOURCES.find((item) => item.url === input.url);
  return Boolean(source &&
    source.permissionEvidenceUrl === input.permissionEvidenceUrl &&
    source.licenseTermsUrl === input.licenseTermsUrl);
}

export function isVerifiedPublicConnectorCitation(
  registeredUrl: string | null | undefined,
  citationUrl: string | null | undefined,
): boolean {
  if (!registeredUrl || !citationUrl || !isVerifiedPublicConnectorUrl(registeredUrl)) return false;
  try {
    const registered = new URL(registeredUrl);
    const citation = new URL(citationUrl);
    if (citation.protocol !== "https:" || citation.username || citation.password) return false;
    if (registered.hostname === "repository.overheid.nl" && registered.pathname === "/sru") {
      return citation.hostname === "zoek.officielebekendmakingen.nl" &&
        /^\/(?:gmb|stcrt|wsb|prb|blg|kst|trb|bgr)-\d{4}-\d+(?:\.html|\/metadata\.xml)?$/u.test(citation.pathname);
    }
    return citation.hostname === registered.hostname;
  } catch {
    return false;
  }
}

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
export type CatchScannerPermission =
  | "needs_permission"
  | "permission_requested"
  | "owner_confirmed"
  | "open_public_data"
  | "revoked";
export type CatchScannerTargetState =
  | "not_linked"
  | "permission_needed"
  | "permission_requested"
  | "connector_ready"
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
  { key: "location_quality", label: "Centrum of aantoonbaar sterke locatie" },
  { key: "view", label: "Uitzicht" },
  { key: "transformation", label: "Transformatie of splitsing" },
  { key: "transformation_cost", label: "Splitsen zonder grote verbouwing" },
  { key: "asking_price", label: "Vraagprijs" },
  { key: "energy_label", label: "Energielabel" },
  { key: "build_year", label: "Bouwjaar" },
  { key: "vacancy", label: "Leegstand" },
  { key: "owner_use_and_remainder", label: "Eigen gebruik en restgebruik" },
  { key: "owner_area", label: "Eigen woongedeelte minimaal 100 m²" },
  { key: "unit_plan", label: "Circa drie appartementen van 50 m²" },
  { key: "ring_region", label: "Ring en regio" },
  { key: "permit_renovation", label: "Vergunningbereidheid verbouwen" },
  { key: "apartment_rental_sale", label: "Appartementen verhuurbaar/verkoopbaar" },
  { key: "parking", label: "Parkeergelegenheid" },
  { key: "parking_norm", label: "Voldoet aan de parkeernorm" },
  { key: "floor_area", label: "Woonoppervlakte" },
  { key: "use_restrictions", label: "Gebruiksbeperkingen en gemeentelijke regels" },
  { key: "subsidies_energy", label: "Subsidie en verduurzaming" },
  { key: "renovation_options", label: "Onderbouwde verbouwmogelijkheden" },
  { key: "rental_market", label: "Huurvraag en verkoopprijs per m²" },
  { key: "risk_assessment", label: "Fundering-, monument- en VvE-risico" },
  { key: "exit_timeline", label: "Aantoonbare exit binnen 12 maanden" },
] as const;

export type CatchFeatureKey = (typeof CATCH_FEATURES)[number]["key"];
export interface CatchFeatureEvidence {
  value: string;
  sourceUrl: string | null;
  citationExcerpt: string;
  sourceName?: string;
  retrievedAt?: string;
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
  for (const [key, rawEvidence] of Object.entries(value)) {
    if (!isCatchFeatureKey(key) || !rawEvidence || typeof rawEvidence !== "object" || Array.isArray(rawEvidence)) {
      return false;
    }
    const evidence = rawEvidence as Partial<CatchFeatureEvidence>;
    const source = parseHttpsEvidenceUrl(evidence.sourceUrl);
    const ownerEntry = evidence.sourceUrl === null && evidence.sourceName === "Eigen invoer";
    const allowedProvider = source?.hostname.toLowerCase() === "api.pdok.nl" ||
      source?.hostname.toLowerCase() === "public.ep-online.nl";
    if (
      (!ownerEntry && !source) ||
      (!ownerEntry && !allowedProvider && source?.hostname.toLowerCase() !== parent?.hostname.toLowerCase()) ||
      typeof evidence.value !== "string" ||
      evidence.value.trim().length < 1 ||
      evidence.value.length > 300 ||
      typeof evidence.citationExcerpt !== "string" ||
      evidence.citationExcerpt.trim().length < 20 ||
      evidence.citationExcerpt.length > 1000 ||
      (evidence.sourceName !== undefined && (typeof evidence.sourceName !== "string" || evidence.sourceName.trim().length > 120)) ||
      (evidence.retrievedAt !== undefined && (typeof evidence.retrievedAt !== "string" || !Number.isFinite(Date.parse(evidence.retrievedAt))))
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
  return value === "needs_permission" || value === "permission_requested" ||
    value === "owner_confirmed" || value === "open_public_data" || value === "revoked";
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
  url?: string | null;
  publicDataVerified?: boolean;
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
  if (!matching.some((source) =>
    source.permissionStatus === "owner_confirmed" ||
    (source.permissionStatus === "open_public_data" && source.publicDataVerified),
  )) {
    if (matching.some((source) => source.permissionStatus === "permission_requested")) {
      return {
        state: "permission_requested",
        explanation: "Toestemming is aangevraagd maar nog niet verleend; er wordt niets opgehaald.",
      };
    }
    return {
      state: "permission_needed",
      explanation: "Een bron is geregistreerd, maar toestemming of licentie is nog niet bevestigd.",
    };
  }
  if (matching.some((source) =>
    source.permissionStatus === "open_public_data" && source.publicDataVerified,
  )) {
    return {
      state: "connector_ready",
      explanation: "De officiële openbare bron en adapter zijn gekoppeld; er is nog geen resultaat van een bronrun.",
    };
  }
  return {
    state: "connector_unavailable",
    explanation: "De toegestane bron is gekoppeld, maar er is nog geen werkende connector voor dit doel.",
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

function parseHttpsEvidenceUrl(value: unknown): URL | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password) return null;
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
  publicDataVerified?: boolean;
}

export type ScannerScoreCriterion = {
  key: CatchFeatureKey;
  label: string;
  status: "match" | "mismatch" | "unknown";
  points: number;
  weight: number;
  explanation: string;
};

export const CATCH_SCORE_VERSION = "eli-frame-2026-12-28-v3";

const ELI_SCORE_CRITERIA = [
  { key: "energy_label", label: "Energielabel A of beter", weight: 12 },
  { key: "a1_location", label: "Aantoonbare A1-locatie", weight: 6 },
  { key: "waterfront", label: "Aan zee, water of gracht", weight: 2 },
  { key: "historic", label: "Historisch of monumentaal karakter", weight: 2 },
  { key: "location_quality", label: "Aantoonbaar sterke centrumlocatie", weight: 5 },
  { key: "transformation", label: "Splitsen of transformeren mogelijk", weight: 6 },
  { key: "transformation_cost", label: "Splitsen zonder grote verbouwing", weight: 6 },
  { key: "permit_renovation", label: "Gemeentelijke vergunningbereidheid", weight: 7 },
  { key: "owner_area", label: "Eigen woongedeelte minimaal 100 m²", weight: 5 },
  { key: "unit_plan", label: "Circa drie appartementen van 50 m²", weight: 5 },
  { key: "apartment_rental_sale", label: "Appartementen verhuurbaar/verkoopbaar", weight: 5 },
  { key: "parking", label: "Parkeergelegenheid aanwezig", weight: 3 },
  { key: "parking_norm", label: "Parkeernorm aantoonbaar gehaald", weight: 2 },
  { key: "floor_area", label: "Circa 250 m² of meer", weight: 11 },
  { key: "subsidies_energy", label: "Subsidie en verduurzaming onderbouwd", weight: 4 },
  { key: "renovation_options", label: "Verbouwmogelijkheden onderbouwd", weight: 4 },
  { key: "rental_market", label: "Huurvraag en verkoopprijs per m² onderbouwd", weight: 4 },
  { key: "risk_assessment", label: "Fundering-, monument- en VvE-risico aanvaardbaar", weight: 4 },
  { key: "use_restrictions", label: "Geen gebruiksbeperking of bijzondere regels", weight: 4 },
  { key: "exit_timeline", label: "Exit binnen 12 maanden onderbouwd", weight: 3 },
] as const;

function criterionEvidenceIsTrusted(
  evidence: CatchFeatureEvidence | undefined,
  candidateSourceUrl?: string | null,
): evidence is CatchFeatureEvidence {
  if (!evidence?.value.trim() || evidence.citationExcerpt.trim().length < 20) return false;
  const evidenceUrl = parseCleanHttpsUrl(evidence.sourceUrl);
  if (!evidenceUrl) return false;
  const host = evidenceUrl.hostname.toLowerCase();
  const parent = parseCleanHttpsUrl(candidateSourceUrl);
  return host === parent?.hostname.toLowerCase() || host === "api.pdok.nl" || host === "public.ep-online.nl";
}

function classifyEliCriterion(key: string, value: string): "match" | "mismatch" | "unknown" {
  const normalized = value.normalize("NFKD").toLocaleLowerCase("nl-NL").trim();
  if (!isKnownEvidenceText(normalized)) return "unknown";
  if (key === "energy_label") {
    if (/^a(?:\+{1,3})?(?:\b|$)/iu.test(normalized)) return "match";
    if (/^[b-g](?:\b|$)/iu.test(normalized)) return "mismatch";
    return "unknown";
  }
  if (key === "floor_area") {
    const area = normalized.match(/\b(\d{1,5}(?:[,.]\d{1,2})?)\s*(?:m2|m²|vierkante meter)/iu);
    if (!area) return "unknown";
    return Number(area[1].replace(",", ".")) >= 250 ? "match" : "mismatch";
  }
  if (key === "owner_area") {
    const area = normalized.match(/(?:eigen(?:\s+woon(?:gedeelte|ruimte))?)[^0-9]{0,40}(\d{1,5}(?:[,.]\d{1,2})?)\s*(?:m2|m²)/iu);
    if (!area) return "unknown";
    return Number(area[1].replace(",", ".")) >= 100 ? "match" : "mismatch";
  }
  if (key === "unit_plan") {
    const units = normalized.match(/\b(\d{1,2})\s+(?:appartementen|woningen|units|eenheden)\b/iu);
    const area = normalized.match(/\b(?:van|circa|ongeveer)?\s*(\d{1,3})\s*(?:m2|m²)\b/iu);
    if (!units || !area) return "unknown";
    return Number(units[1]) >= 3 && Number(area[1]) >= 50 ? "match" : "mismatch";
  }
  if (key === "rental_market") {
    const rent = /\b(huurvraag|verhuurvraag|huurmarktgegevens|huurprijs per m2)\b/iu.test(normalized);
    const sale = /\b(verkoopprijs per m2|transactieprijs per m2|verkoopprijs per vierkante meter)\b/iu.test(normalized);
    return rent && sale ? "match" : "unknown";
  }
  const positivePatterns: Record<string, RegExp> = {
    a1_location: /\b(a1|a-locatie|uitstekende locatie|toplocatie)\b/iu,
    waterfront: /\b(aan zee|aan het water|aan de gracht|waterfront|waterkant|grachtzicht)\b/iu,
    historic: /\b(historisch(?:e)?|rijksmonument|gemeentelijk monument|monumentaal)\b/iu,
    location_quality: /\b(centrumlocatie|historisch centrum|winkelcentrum|hart van (?:de )?(?:stad|plaats)|uitstekende centrumlocatie)\b/iu,
    transformation: /\b(transformatie(?: mogelijk| haalbaar)?|transformeren|splitsing(?: mogelijk| haalbaar)?|splitsbaar|splitsen|herbestemming|herindeling)\b/iu,
    transformation_cost: /\b(zonder grote verbouwing|zonder ingrijpende verbouwing|beperkte verbouwing nodig|direct splitsbaar|splitsbaar zonder grote investering)\b/iu,
    permit_renovation: /\b(gemeente(?: is)? vergunningbereid|gemeente.{0,40}vergunning.{0,20}(?:bereid|verleend)|vergunningbereidheid bevestigd|vergunning verleend)\b/iu,
    apartment_rental_sale: /\b(appartementen? (?:zijn )?(?:verhuur|verkoop)baar|verhuur(?:baar|baarheid)|verkoop(?:baar|baarheid))\b/iu,
    parking: /\b(parkeerplaats aanwezig|parkeerplaatsen aanwezig|eigen parkeer(?:plaats|plaatsen)?|parkeren aanwezig)\b/iu,
    parking_norm: /\b(parkeernorm (?:wordt|is) gehaald|voldoet aan de parkeernorm|parkeernorm aantoonbaar gehaald)\b/iu,
    use_restrictions: /\b(geen gebruiksbeperking|geen bijzondere gemeentelijke regels|geen bijzondere gebruiksregels|geen gebruiksrestricties)\b/iu,
    subsidies_energy: /\b(subsidie.{0,60}(?:isolatie|verduurzaming|energie|label)|(?:isolatie|verduurzaming|energie).{0,60}subsidie)\b/iu,
    renovation_options: /\b(verbouwmogelijkheden bevestigd|verbouwing mogelijk volgens bron|constructief verbouwbaar|renovatieopties onderbouwd)\b/iu,
    risk_assessment: /\b(geen funderingsrisico|fundering gecontroleerd.{0,40}goed|geen vve-risico|vve gecontroleerd.{0,40}geen bezwaar|risico's gecontroleerd.{0,40}aanvaardbaar)\b/iu,
    exit_timeline: /\b(exit|verkoop|realisatie).{0,30}(?:binnen|uiterlijk binnen)\s+(?:12|twaalf)\s+maanden\b/iu,
  };
  const negativePatterns: Record<string, RegExp> = {
    a1_location: /\b(geen a1|niet a1|b-locatie|geen toplocatie|matige locatie)\b/iu,
    waterfront: /\b(niet aan zee|niet aan het water|geen waterligging|geen gracht)\b/iu,
    historic: /\b(niet historisch|geen monumentaal karakter|geen monument)\b/iu,
    location_quality: /\b(buiten centrum|geen centrumlocatie|matig bereikbare locatie)\b/iu,
    transformation: /\b(geen splitsing|niet splitsbaar|niet transformeerbaar|splitsing uitgesloten|transformatie uitgesloten)\b/iu,
    transformation_cost: /\b(grote verbouwing noodzakelijk|ingrijpende verbouwing vereist|niet splitsbaar zonder grote verbouwing)\b/iu,
    permit_renovation: /\b(gemeente.{0,40}(?:weigert|geen vergunning|niet bereid)|vergunning geweigerd|geen vergunningbereidheid|geen toestemming)\b/iu,
    apartment_rental_sale: /\b(niet verhuurbaar|verhuur verboden|niet verkoopbaar|verkoop verboden)\b/iu,
    parking: /\b(geen parkeergelegenheid|geen parkeerplaats|parkeren niet mogelijk)\b/iu,
    parking_norm: /\b(parkeernorm niet gehaald|voldoet niet aan de parkeernorm)\b/iu,
    use_restrictions: /\b(gebruiksbeperking|bijzondere gemeentelijke regels|bijzondere gebruiksregels|gebruiksrestricties|gebruik uitgesloten)\b/iu,
    subsidies_energy: /\b(geen subsidie|subsidie niet beschikbaar|geen energieverbetering mogelijk)\b/iu,
    renovation_options: /\b(verbouwen uitgesloten|geen verbouwmogelijkheden|renovatie niet mogelijk)\b/iu,
    risk_assessment: /\b(funderingsrisico|fundering slecht|vve-risico|monumentenbeperking|onaanvaardbaar risico)\b/iu,
    exit_timeline: /\b(exit|verkoop|realisatie).{0,30}(?:niet binnen|langer dan)\s+(?:12|twaalf)\s+maanden\b/iu,
  };
  if (negativePatterns[key]?.test(normalized)) {
    if (key === "use_restrictions" && /\bgeen (?:gebruiksbeperking|bijzondere gemeentelijke regels|bijzondere gebruiksregels|gebruiksrestricties)\b/iu.test(normalized)) {
      return "match";
    }
    return "mismatch";
  }
  return positivePatterns[key]?.test(normalized) ? "match" : "unknown";
}

export function scoreCatchScannerCandidate(
  input: Pick<ScannerCandidateInput, "location" | "askingPrice" | "featureEvidence" | "sourceUrl">,
): {
  scoreVersion: string;
  matchScore: number;
  rawScore: number;
  scoreCap: number;
  scoreCapReason: string | null;
  knownCriteria: number;
  scoreExplanation: ScannerScoreCriterion[];
} {
  const criteria: ScannerScoreCriterion[] = ELI_SCORE_CRITERIA.map(({ key, label, weight }) => {
    const evidence = input.featureEvidence?.[key];
    const trustedEvidence = criterionEvidenceIsTrusted(evidence, input.sourceUrl)
      ? evidence
      : undefined;
    const status = trustedEvidence
      ? classifyEliCriterion(key, trustedEvidence.value)
      : "unknown";
    const points = status === "match" ? weight : 0;
    return {
      key,
      label,
      status,
      points,
      weight,
      explanation: status === "unknown" || !trustedEvidence
        ? "Onbekend of niet met een toegestane bron onderbouwd; telt niet positief mee."
        : `${trustedEvidence.sourceName ? `Bron: ${trustedEvidence.sourceName}. ` : ""}${trustedEvidence.citationExcerpt}${trustedEvidence.retrievedAt ? ` Opgehaald: ${trustedEvidence.retrievedAt}.` : ""}`,
    };
  });
  const knownCriteria = criteria.filter((criterion) => criterion.status !== "unknown").length;
  const rawScore = criteria.reduce((sum, criterion) => sum + criterion.points, 0);
  const hardMismatch = criteria.some((criterion) =>
    (criterion.key === "energy_label" || criterion.key === "floor_area") &&
    criterion.status === "mismatch"
  );
  const unresolvedCore = criteria.filter((criterion) =>
    ["energy_label", "floor_area", "location_quality", "transformation", "permit_renovation", "use_restrictions"]
      .includes(criterion.key) &&
    criterion.status !== "match"
  );
  const scoreCap = hardMismatch ? 39 : unresolvedCore.length > 0 ? 49 : 100;
  const scoreCapReason = scoreCap === 100
    ? null
    : hardMismatch
      ? "Plafond 39/100: energielabel of oppervlakte voldoet aantoonbaar niet aan het kernprofiel."
      : `Plafond 49/100: kerncriteria zijn niet allemaal met toegestane broninformatie bevestigd (${unresolvedCore.map((criterion) => criterion.label).join(", ")}).`;
  return {
    scoreVersion: CATCH_SCORE_VERSION,
    matchScore: Math.min(rawScore, scoreCap),
    rawScore,
    scoreCap,
    scoreCapReason,
    knownCriteria,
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
  if (source.permissionStatus !== "owner_confirmed" &&
    !(source.permissionStatus === "open_public_data" && source.publicDataVerified)) {
    return { ok: false, error: "source_not_confirmed" };
  }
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
    const evidenceUrl = parseHttpsEvidenceUrl(evidence.sourceUrl);
    if (
      !evidenceUrl ||
      (evidenceUrl.hostname.toLowerCase() !== registeredUrl.hostname.toLowerCase() &&
        evidenceUrl.hostname.toLowerCase() !== "api.pdok.nl" &&
        evidenceUrl.hostname.toLowerCase() !== "public.ep-online.nl") ||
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
    if (source.permissionStatus !== "owner_confirmed" &&
      !(source.permissionStatus === "open_public_data" &&
        isVerifiedPublicConnectorCitation(source.url, sourceUrl))) return false;
    const registered = parseCleanHttpsUrl(source.url);
    return registered?.hostname.toLowerCase() === url.hostname.toLowerCase() ||
      (source.permissionStatus === "open_public_data" &&
        isVerifiedPublicConnectorCitation(source.url, sourceUrl));
  });
}
