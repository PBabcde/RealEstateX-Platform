export type RiskPreference = "accept" | "avoid";
export type OfferType = "koop" | "huur";
export type CatchRemainderUse = "rent" | "sell" | "rent_or_sell";
export type YesNoStatus = "yes" | "no" | null;

export interface GoldenWishProfile {
  preferredLocations: string[];
  maxBudget: number | null;
  strategy: "transform_split" | null;
  partialOwnUse: boolean;
  remainderUse: "rent_or_sell" | null;
  energyTransition: boolean;
  minAreaSqm: number | null;
  minUnitCount: number | null;
  ownUseAreaSqm: number | null;
  transactionPreference: OfferType | null;
  minimumGrossYieldPercent: number | null;
  monumentRisk: RiskPreference | null;
  vacancyRisk: RiskPreference | null;
  renovationRisk: RiskPreference | null;
  targetEnergyLabel: string | null;
  timing: string | null;
}

export interface CatchCandidateFacts {
  sourceUrl?: string | null;
  featureEvidence?: Partial<Record<string, {
    value: string;
    sourceUrl: string | null;
    citationExcerpt: string;
    sourceName?: string;
    retrievedAt?: string;
  }>>;
  location?: string | null;
  address?: string | null;
  askingPrice?: number | null;
  propertyType?: string | null;
  summary?: string | null;
  transformationPotential?: string | null;
  observedAt?: string | null;
  remainderUse?: CatchRemainderUse | null;
  offeringType?: OfferType | null;
  floorAreaSqm?: number | null;
  unitCount?: number | null;
  ownerUseAreaSqm?: number | null;
  monthlyRent?: number | null;
  grossYieldPercent?: number | null;
  wwsPoints?: number | null;
  permitStatus?: string | null;
  renovationCost?: number | null;
  monumentStatus?: YesNoStatus;
  vacancyStatus?: YesNoStatus;
  energyLabel?: string | null;
  availabilityTiming?: string | null;
}

export interface GoldenCatchRecord extends CatchCandidateFacts {
  id: string;
  title: string;
  isActive: boolean;
  publishedAt?: string | null;
  sourceLabel?: string | null;
}

export interface RankedGoldenCatch<T extends GoldenCatchRecord = GoldenCatchRecord> {
  candidate: T;
  match: MatchScore;
}

export type GoldenCatchFilter = "all" | "matches" | "review";
export type RagDisplayState = "idle" | "loading" | "found" | "empty" | "error";
export type TransformSplitSignalFilter = "all" | "signal" | "no_signal" | "unknown";
export type HomepageCatchRingFilter = "all" | "ring1" | "ring2" | "ring3";
export type HomepageCatchRegionFilter = "all" | "vlaanderen" | "spain" | "portugal" | "panama";

export function hasCompleteCatchSource(
  sourceLabel: string | null | undefined,
  sourceUrl: string | null | undefined,
): boolean {
  return Boolean(sourceLabel?.trim() && sourceUrl?.trim());
}

export function filterHomepageCatches<T extends {
  title?: string | null;
  summary?: string | null;
  location?: string | null;
  propertyType?: string | null;
  sourceLabel?: string | null;
  searchRing?: string | null;
  ring3Region?: string | null;
  ownerEntered?: boolean | null;
}>(
  items: T[],
  filters: {
    search?: string;
    ring?: HomepageCatchRingFilter;
    region?: HomepageCatchRegionFilter;
    ownerEnteredOnly?: boolean;
  },
): T[] {
  const needle = (filters.search ?? "").trim().toLocaleLowerCase("nl-NL");
  return items.filter((item) => {
    const text = [item.title, item.summary, item.location, item.propertyType, item.sourceLabel]
      .filter(Boolean).join(" ").toLocaleLowerCase("nl-NL");
    if (needle && !text.includes(needle)) return false;
    if (filters.ring && filters.ring !== "all" && item.searchRing !== filters.ring) return false;
    if (
      filters.ring === "ring3" &&
      filters.region &&
      filters.region !== "all" &&
      item.ring3Region !== filters.region
    ) return false;
    if (filters.ownerEnteredOnly && !item.ownerEntered) return false;
    return true;
  });
}
export type GoldenCriterionFilter = "all" | "match" | "mismatch" | "unknown" | "not_configured";

export interface CatchListFilters {
  text: string;
  location: string;
  maxBudget: number | null;
  propertyType: string;
  transformSignal: TransformSplitSignalFilter;
  includeUnknown: boolean;
}

export interface GoldenMatchFilters {
  minimumScore: number | null;
  location: GoldenCriterionFilter;
  budget: GoldenCriterionFilter;
  strategy: GoldenCriterionFilter;
  ownUseArea: GoldenCriterionFilter;
  offeringType: GoldenCriterionFilter;
  includeUnknown: boolean;
}

export function createEmptyCatchListFilters(): CatchListFilters {
  return { text: "", location: "", maxBudget: null, propertyType: "", transformSignal: "all", includeUnknown: false };
}

export function createEmptyGoldenMatchFilters(): GoldenMatchFilters {
  return {
    minimumScore: null,
    location: "all",
    budget: "all",
    strategy: "all",
    ownUseArea: "all",
    offeringType: "all",
    includeUnknown: false,
  };
}

export const GOLDEN_OFFER_GUARDRAIL =
  "Geen contact met verkoper of makelaar en geen bod zonder onderbouwde cijfers, vergunningcheck én Eli’s expliciete goedkeuring.";

export function canContactOrOffer(checks: {
  figuresVerified: boolean;
  permitChecked: boolean;
  eliApproved: boolean;
}): boolean {
  return checks.figuresVerified && checks.permitChecked && checks.eliApproved;
}

export type MatchStatus = "match" | "mismatch" | "unknown" | "not_configured" | "data_available";

export interface MatchCriterion {
  key: string;
  label: string;
  status: MatchStatus;
  points: number;
  weight: number;
  detail: string;
}

export interface MatchScore {
  score: number | null;
  earnedPoints: number;
  possiblePoints: number;
  criteria: MatchCriterion[];
  profileScore: number | null;
  profileEarnedPoints: number;
  profilePossiblePoints: number;
  profileCriteria: MatchCriterion[];
}

export const GOLDEN_PROFILE_STORAGE_KEY = "realestatex-golden-wish-profile-v1";

export function createDefaultGoldenProfile(): GoldenWishProfile {
  return {
    preferredLocations: ["Gorinchem", "Alphen aan den Rijn"],
    maxBudget: 600_000,
    strategy: "transform_split",
    partialOwnUse: true,
    remainderUse: "rent_or_sell",
    energyTransition: true,
    minAreaSqm: null,
    minUnitCount: null,
    ownUseAreaSqm: null,
    transactionPreference: null,
    minimumGrossYieldPercent: null,
    monumentRisk: null,
    vacancyRisk: null,
    renovationRisk: null,
    targetEnergyLabel: null,
    timing: null,
  };
}

function normalize(value: string): string {
  return value.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("nl-NL");
}

function knownNumber(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function criterion(
  key: string,
  label: string,
  status: MatchStatus,
  weight: number,
  detail: string,
): MatchCriterion {
  return { key, label, status, points: status === "match" ? weight : 0, weight, detail };
}

function optionalCriterion<T>(
  key: string,
  label: string,
  preference: T | null,
  candidateKnown: boolean,
  matches: boolean,
  weight: number,
  detail: string,
): MatchCriterion {
  if (preference == null) return criterion(key, label, "not_configured", 0, "Nog niet ingevuld; telt niet mee.");
  if (!candidateKnown) return criterion(key, label, "unknown", weight, "Kandidaatgegeven onbekend; telt niet positief mee.");
  return criterion(key, label, matches ? "match" : "mismatch", weight, detail);
}

function scoreGoldenProfile(profile: GoldenWishProfile, candidate: CatchCandidateFacts) {
  const criteria: MatchCriterion[] = [];

  if (profile.preferredLocations.length === 0) {
    criteria.push(criterion("location", "Locatie", "not_configured", 0, "Geen voorkeurslocatie ingevuld."));
  } else if (!candidate.location?.trim()) {
    criteria.push(criterion("location", "Locatie", "unknown", 25, "Locatie van het object is onbekend."));
  } else {
    const location = normalize(candidate.location);
    const matches = profile.preferredLocations.some((preferred) => location.includes(normalize(preferred)));
    criteria.push(criterion("location", "Locatie", matches ? "match" : "mismatch", 25, matches ? "Binnen een opgegeven voorkeurslocatie." : "Niet binnen de opgegeven voorkeurslocaties."));
  }

  criteria.push(optionalCriterion(
    "budget",
    "Budget",
    profile.maxBudget,
    knownNumber(candidate.askingPrice),
    knownNumber(candidate.askingPrice) && knownNumber(profile.maxBudget) && candidate.askingPrice <= profile.maxBudget,
    25,
    "Vraagprijs vergeleken met het ingevulde budget.",
  ));

  if (profile.strategy == null) {
    criteria.push(criterion("strategy", "Transformatie/splitsing", "not_configured", 0, "Strategie niet ingevuld."));
  } else {
    const text = normalize(`${candidate.propertyType ?? ""} ${candidate.summary ?? ""} ${candidate.transformationPotential ?? ""}`);
    const explicitNoPotential = /\b(geen|niet)\s+(splits|transform|herbestem)\w*/u.test(text);
    const explicitPotential = /\b(transform|transformatie|splits|herindel|herbestem)\w*/u.test(text);
    const status = explicitNoPotential ? "mismatch" : explicitPotential ? "match" : "unknown";
    criteria.push(criterion(
      "strategy",
      "Groot pand voor transformatie",
      status,
      20,
      explicitNoPotential ? "De ingevoerde omschrijving noemt expliciet geen transformatie/splitsing." :
        explicitPotential ? "De ingevoerde omschrijving noemt transformatie/splitsing; haalbaarheid is niet getoetst." :
        "Er is geen expliciete transformatie-informatie; potentieel blijft onbekend.",
    ));
  }

  if (profile.energyTransition) {
    criteria.push(criterion(
      "energy",
      "Energietransitie-invoer",
      candidate.energyLabel?.trim() ? "data_available" : "unknown",
      0,
      candidate.energyLabel?.trim() ? "Energielabel ingevuld; dit is invoer, geen energieadvies." : "Energielabel onbekend.",
    ));
  } else {
    criteria.push(criterion("energy", "Energietransitie-invoer", "not_configured", 0, "Niet als wensprofielcriterium aangezet."));
  }

  criteria.push(optionalCriterion("minimum-area", "Minimale grootte", profile.minAreaSqm, knownNumber(candidate.floorAreaSqm), knownNumber(candidate.floorAreaSqm) && knownNumber(profile.minAreaSqm) && candidate.floorAreaSqm >= profile.minAreaSqm, 10, "Oppervlakte vergeleken met de ingevulde ondergrens."));
  criteria.push(optionalCriterion("minimum-units", "Minimale eenheden", profile.minUnitCount, knownNumber(candidate.unitCount), knownNumber(candidate.unitCount) && knownNumber(profile.minUnitCount) && candidate.unitCount >= profile.minUnitCount, 10, "Eenheden vergeleken met de ingevulde ondergrens."));
  const ownerUseArea = candidate.ownerUseAreaSqm;
  const ownUseAreaKnown = knownNumber(ownerUseArea);
  const ownUseMatches = ownUseAreaKnown && (
    profile.ownUseAreaSqm != null
      ? ownerUseArea >= profile.ownUseAreaSqm
      : profile.partialOwnUse
        ? ownerUseArea > 0
        : ownerUseArea === 0
  );
  criteria.push(criterion(
    "own-use-area",
    "Ruimte eigen gebruik",
    ownUseAreaKnown ? ownUseMatches ? "match" : "mismatch" : "unknown",
    10,
    ownUseAreaKnown
      ? profile.ownUseAreaSqm != null
        ? "Ingevoerde ruimte vergeleken met de gewenste eigen gebruiksoppervlakte."
        : profile.partialOwnUse
          ? "Ingevoerde eigen gebruiksruimte is aanwezig; de gewenste omvang is nog niet ingevuld."
          : "Ingevoerde eigen gebruiksruimte is niet aanwezig."
      : "Ruimte voor eigen gebruik is onbekend; telt niet positief mee.",
  ));
  if (profile.remainderUse == null) {
    criteria.push(criterion("remainder-use", "Restgebruik verhuren/verkopen", "not_configured", 0, "Restgebruik niet ingevuld in het Golden-profiel."));
  } else if (candidate.remainderUse == null) {
    criteria.push(criterion("remainder-use", "Restgebruik verhuren/verkopen", "unknown", 5, "Restgebruik is onbekend; telt niet positief mee."));
  } else {
    criteria.push(criterion(
      "remainder-use",
      "Restgebruik verhuren/verkopen",
      profile.remainderUse === "rent_or_sell" || candidate.remainderUse === profile.remainderUse ? "match" : "mismatch",
      5,
      "Restgebruik is handmatig ingevoerd; de haalbaarheid is niet getoetst.",
    ));
  }
  criteria.push(optionalCriterion("transaction", "Voorkeur huur/koop", profile.transactionPreference, Boolean(candidate.offeringType), candidate.offeringType === profile.transactionPreference, 5, "Aanbod vergeleken met de ingevulde voorkeur."));
  criteria.push(optionalCriterion("gross-yield", "Bruto BAR", profile.minimumGrossYieldPercent, knownNumber(candidate.grossYieldPercent), knownNumber(candidate.grossYieldPercent) && knownNumber(profile.minimumGrossYieldPercent) && candidate.grossYieldPercent >= profile.minimumGrossYieldPercent, 10, "Ingevoerde bruto BAR vergeleken; geen nettorendement of goedkeuring."));

  const monumentRiskKnown = candidate.monumentStatus === "yes" || candidate.monumentStatus === "no";
  criteria.push(optionalCriterion("monument-risk", "Monumentenrisico", profile.monumentRisk, monumentRiskKnown, profile.monumentRisk === "accept" || candidate.monumentStatus === "no", 5, "Vergelijking met de ingevulde risicoacceptatie."));
  const vacancyRiskKnown = candidate.vacancyStatus === "yes" || candidate.vacancyStatus === "no";
  criteria.push(optionalCriterion("vacancy-risk", "Leegstandsrisico", profile.vacancyRisk, vacancyRiskKnown, profile.vacancyRisk === "accept" || candidate.vacancyStatus === "no", 5, "Vergelijking met de ingevulde risicoacceptatie."));
  const renovationKnown = knownNumber(candidate.renovationCost);
  criteria.push(optionalCriterion("renovation-risk", "Verbouwrisico", profile.renovationRisk, renovationKnown, profile.renovationRisk === "accept" || candidate.renovationCost === 0, 5, "Een ingevulde kostenraming is geen offerte of begroting."));

  if (profile.targetEnergyLabel == null) {
    criteria.push(criterion("target-energy-label", "Energielabelwens", "not_configured", 0, "Nog niet ingevuld."));
  } else if (!candidate.energyLabel?.trim()) {
    criteria.push(criterion("target-energy-label", "Energielabelwens", "unknown", 5, "Kandidaatlabel onbekend."));
  } else {
    criteria.push(criterion(
      "target-energy-label",
      "Energielabelwens",
      normalize(candidate.energyLabel) === normalize(profile.targetEnergyLabel) ? "match" : "mismatch",
      5,
      "Alleen labels worden vergeleken; geen energielabelcontrole uitgevoerd.",
    ));
  }

  if (profile.timing == null) {
    criteria.push(criterion("timing", "Timing", "not_configured", 0, "Nog niet ingevuld."));
  } else {
    criteria.push(optionalCriterion("timing", "Timing", profile.timing, Boolean(candidate.availabilityTiming), candidate.availabilityTiming === profile.timing, 5, "Timing vergeleken met de ingevulde voorkeur."));
  }

  const scoredCriteria = criteria.filter((item) => item.status !== "not_configured");
  const possiblePoints = scoredCriteria.reduce((total, item) => total + item.weight, 0);
  const earnedPoints = scoredCriteria.reduce((total, item) => total + item.points, 0);
  return {
    score: possiblePoints > 0 ? Math.round((earnedPoints / possiblePoints) * 100) : null,
    earnedPoints,
    possiblePoints,
    criteria,
  };
}

const ELI_SCORE_CRITERIA = [
  { key: "energy_label", label: "Energielabel bij voorkeur A", weight: 15 },
  { key: "a1_location", label: "Uitstekende/A1-locatie", weight: 15 },
  { key: "transformation", label: "Splitsen of transformeren", weight: 15 },
  { key: "permit_renovation", label: "Gemeentelijke vergunningbereidheid", weight: 10 },
  { key: "apartment_rental_sale", label: "Appartementen verhuurbaar/verkoopbaar", weight: 10 },
  { key: "parking", label: "Parkeergelegenheid", weight: 10 },
  { key: "floor_area", label: "Circa 250 m² of meer", weight: 15 },
  { key: "use_restrictions", label: "Geen gebruiksbeperking of bijzondere regels", weight: 10 },
] as const;

function safeEvidenceUrl(value: string | null | undefined): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

function hasTrustedCriterionEvidence(
  candidate: CatchCandidateFacts,
  key: string,
): boolean {
  const item = candidate.featureEvidence?.[key];
  const evidenceUrl = safeEvidenceUrl(item?.sourceUrl);
  if (!item?.value.trim() || item.citationExcerpt.trim().length < 20 || !evidenceUrl) return false;
  const parentUrl = safeEvidenceUrl(candidate.sourceUrl);
  const hostname = evidenceUrl.hostname.toLowerCase();
  return hostname === parentUrl?.hostname.toLowerCase() ||
    hostname === "api.pdok.nl" ||
    hostname === "public.ep-online.nl";
}

function classifyEliEvidence(key: string, value: string): "match" | "mismatch" | "unknown" {
  const normalized = value.normalize("NFKD").toLocaleLowerCase("nl-NL").trim();
  if (!normalized || /^(onbekend|unknown|n\/?a|niet bekend)$/iu.test(normalized)) return "unknown";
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

  const positivePatterns: Record<string, RegExp> = {
    a1_location: /\b(a1|a-locatie|uitstekende locatie|toplocatie)\b/iu,
    transformation: /\b(transformatie(?: mogelijk| haalbaar)?|transformeren|splitsing(?: mogelijk| haalbaar)?|splitsbaar|splitsen|herbestemming|herindeling)\b/iu,
    permit_renovation: /\b(gemeente(?: is)? vergunningbereid|gemeente.{0,40}vergunning.{0,20}(?:bereid|verleend)|vergunningbereidheid bevestigd|vergunning verleend)\b/iu,
    apartment_rental_sale: /\b(appartementen? (?:zijn )?(?:verhuur|verkoop)baar|verhuur(?:baar|baarheid)|verkoop(?:baar|baarheid))\b/iu,
    parking: /\b(parkeerplaats aanwezig|parkeerplaatsen aanwezig|eigen parkeer(?:plaats|plaatsen)?|parkeren aanwezig)\b/iu,
    use_restrictions: /\b(geen gebruiksbeperking|geen bijzondere gemeentelijke regels|geen bijzondere gebruiksregels|geen gebruiksrestricties)\b/iu,
  };
  const negativePatterns: Record<string, RegExp> = {
    a1_location: /\b(geen a1|niet a1|b-locatie|geen toplocatie|matige locatie)\b/iu,
    transformation: /\b(geen splitsing|niet splitsbaar|niet transformeerbaar|splitsing uitgesloten|transformatie uitgesloten)\b/iu,
    permit_renovation: /\b(gemeente.{0,40}(?:weigert|geen vergunning|niet bereid)|vergunning geweigerd|geen vergunningbereidheid|geen toestemming)\b/iu,
    apartment_rental_sale: /\b(niet verhuurbaar|verhuur verboden|niet verkoopbaar|verkoop verboden)\b/iu,
    parking: /\b(geen parkeergelegenheid|geen parkeerplaats|parkeren niet mogelijk)\b/iu,
    use_restrictions: /\b(gebruiksbeperking|bijzondere gemeentelijke regels|bijzondere gebruiksregels|gebruiksrestricties|gebruik uitgesloten)\b/iu,
  };
  if (negativePatterns[key]?.test(normalized)) {
    if (key === "use_restrictions" && /\bgeen (?:gebruiksbeperking|bijzondere gemeentelijke regels|bijzondere gebruiksregels|gebruiksrestricties)\b/iu.test(normalized)) {
      return "match";
    }
    return "mismatch";
  }
  return positivePatterns[key]?.test(normalized) ? "match" : "unknown";
}

export function scoreEliCriteria(candidate: CatchCandidateFacts): Pick<MatchScore, "score" | "earnedPoints" | "possiblePoints" | "criteria"> {
  const criteria = ELI_SCORE_CRITERIA.map(({ key, label, weight }) => {
    const evidence = candidate.featureEvidence?.[key];
    const status = hasTrustedCriterionEvidence(candidate, key)
      ? classifyEliEvidence(key, evidence!.value)
      : "unknown";
    const points = status === "match" ? weight : 0;
    const sourceName = evidence?.sourceName?.trim();
    const retrievedAt = evidence?.retrievedAt
      ? ` Bron opgehaald: ${evidence.retrievedAt}.`
      : "";
    const detail = status === "unknown"
      ? "Onbekend of niet met een toegestane bron onderbouwd; telt niet positief mee."
      : `${sourceName ? `Bron: ${sourceName}. ` : ""}${evidence!.citationExcerpt}${retrievedAt}`;
    return { key, label, status, points, weight, detail };
  });
  const earnedPoints = criteria.reduce((sum, item) => sum + item.points, 0);
  const possiblePoints = ELI_SCORE_CRITERIA.reduce((sum, item) => sum + item.weight, 0);
  return { score: earnedPoints, earnedPoints, possiblePoints, criteria };
}

export function scoreGoldenMatch(profile: GoldenWishProfile, candidate: CatchCandidateFacts): MatchScore {
  const profileFit = scoreGoldenProfile(profile, candidate);
  const eliFit = scoreEliCriteria(candidate);
  return {
    ...eliFit,
    profileScore: profileFit.score,
    profileEarnedPoints: profileFit.earnedPoints,
    profilePossiblePoints: profileFit.possiblePoints,
    profileCriteria: profileFit.criteria,
  };
}

function publishedTime(value: string | null | undefined): number {
  if (!value) return 0;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : 0;
}

export function rankGoldenCatches<T extends GoldenCatchRecord>(
  catches: readonly T[],
  profile: GoldenWishProfile,
): RankedGoldenCatch<T>[] {
  return catches
    .filter((candidate) => candidate.isActive)
    .map((candidate) => ({ candidate, match: scoreGoldenMatch(profile, candidate) }))
    .sort((left, right) =>
      (right.match.score ?? -1) - (left.match.score ?? -1) ||
      publishedTime(right.candidate.publishedAt) - publishedTime(left.candidate.publishedAt) ||
      (left.candidate.id < right.candidate.id ? -1 : left.candidate.id > right.candidate.id ? 1 : 0),
    )
    .slice(0, 3);
}

function matchDisposition(match: MatchScore): "matches" | "review" {
  const relevant = match.criteria.filter((criterion) => criterion.status !== "not_configured");
  const needsReview = relevant.some((criterion) => criterion.status === "mismatch" || criterion.status === "unknown");
  return needsReview ? "review" : "matches";
}

export function filterGoldenCatches<T extends GoldenCatchRecord>(
  ranked: readonly RankedGoldenCatch<T>[],
  query: string,
  filter: GoldenCatchFilter = "all",
): RankedGoldenCatch<T>[] {
  const normalizedQuery = normalize(query);
  return ranked.filter(({ candidate, match }) => {
    const searchText = normalize([
      candidate.title,
      candidate.location ?? "",
      candidate.summary ?? "",
      candidate.propertyType ?? "",
      candidate.sourceLabel ?? "",
    ].join(" "));
    if (normalizedQuery && !searchText.includes(normalizedQuery)) return false;
    return filter === "all" || matchDisposition(match) === filter;
  });
}

export function getTransformSplitSignal(candidate: CatchCandidateFacts): "signal" | "no_signal" | "unknown" {
  const strategyCriterion = scoreEliCriteria(candidate).criteria.find((criterion) => criterion.key === "transformation");
  if (strategyCriterion?.status === "match") return "signal";
  if (strategyCriterion?.status === "mismatch") return "no_signal";
  return "unknown";
}

export function filterCatchRecords<T extends CatchCandidateFacts & {
  title?: string;
  sourceLabel?: string | null;
}>(
  catches: readonly T[],
  filters: CatchListFilters,
): T[] {
  const text = normalize(filters.text);
  const location = normalize(filters.location);
  const propertyType = normalize(filters.propertyType);
  return catches.filter((candidate) => {
    const searchable = normalize([
      candidate.title ?? "",
      candidate.location ?? "",
      candidate.summary ?? "",
      candidate.propertyType ?? "",
      candidate.sourceLabel ?? "",
    ].join(" "));
    if (text && !searchable.includes(text)) return false;

    if (location) {
      const knownLocation = Boolean(candidate.location?.trim());
      if (!knownLocation && !filters.includeUnknown) return false;
      if (knownLocation && !normalize(candidate.location ?? "").includes(location)) return false;
    }

    if (filters.maxBudget != null) {
      const knownPrice = knownNumber(candidate.askingPrice);
      if (!knownPrice && !filters.includeUnknown) return false;
      if (knownPrice && candidate.askingPrice! > filters.maxBudget) return false;
    }

    if (propertyType) {
      const knownType = Boolean(candidate.propertyType?.trim());
      if (!knownType && !filters.includeUnknown) return false;
      if (knownType && !normalize(candidate.propertyType ?? "").includes(propertyType)) return false;
    }

    if (filters.transformSignal !== "all") {
      const signal = getTransformSplitSignal(candidate);
      if (filters.transformSignal === "unknown") {
        if (signal !== "unknown") return false;
      } else if (signal !== filters.transformSignal && !(signal === "unknown" && filters.includeUnknown)) {
        return false;
      }
    }
    return true;
  });
}

const MATCH_CRITERION_KEYS: Record<Exclude<keyof GoldenMatchFilters, "minimumScore" | "includeUnknown">, string> = {
  location: "location",
  budget: "budget",
  strategy: "strategy",
  ownUseArea: "own-use-area",
  offeringType: "transaction",
};

export function filterGoldenMatches<T extends GoldenCatchRecord>(
  ranked: readonly RankedGoldenCatch<T>[],
  filters: GoldenMatchFilters,
): RankedGoldenCatch<T>[] {
  const positiveCriteria = Object.entries(MATCH_CRITERION_KEYS)
    .filter(([filterKey]) => filters[filterKey as keyof typeof MATCH_CRITERION_KEYS] === "match")
    .map(([, criterionKey]) => criterionKey);
  const activeCriteria = Object.entries(MATCH_CRITERION_KEYS)
    .filter(([filterKey]) => filters[filterKey as keyof typeof MATCH_CRITERION_KEYS] !== "all")
    .map(([filterKey, criterionKey]) => [criterionKey, filters[filterKey as keyof typeof MATCH_CRITERION_KEYS]] as const);

  return ranked.filter(({ match }) => {
    if (filters.minimumScore != null) {
      if (match.score == null) {
        if (!filters.includeUnknown) return false;
      } else if (match.score < filters.minimumScore) {
        const reviewOnly = filters.includeUnknown &&
          match.criteria.some((item) => item.status === "unknown") &&
          !match.criteria.some((item) => item.status === "mismatch");
        if (!reviewOnly) return false;
      }
    }
    for (const [criterionKey, wanted] of activeCriteria) {
      const actual = match.profileCriteria.find((criterion) => criterion.key === criterionKey)?.status ?? "unknown";
      if (wanted === "unknown") {
        if (actual !== "unknown") return false;
      } else if (wanted === "not_configured") {
        if (actual !== "not_configured") return false;
      } else if (actual !== wanted && !(actual === "unknown" && filters.includeUnknown && (wanted === "match" || wanted === "mismatch"))) {
        return false;
      }
    }
    if (positiveCriteria.some((criterionKey) => !match.profileCriteria.some((item) => item.key === criterionKey && item.status === "match"))) {
      if (!filters.includeUnknown || !positiveCriteria.some((criterionKey) => match.profileCriteria.some((item) => item.key === criterionKey && item.status === "unknown"))) return false;
    }
    return true;
  });
}

export function searchCatchRecords<T extends {
  id: string;
  title: string;
  location?: string | null;
  summary?: string | null;
  propertyType?: string | null;
  sourceLabel?: string | null;
}>(
  catches: readonly T[],
  query: string,
): T[] {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return [...catches];
  return catches.filter((candidate) => normalize([
    candidate.title,
    candidate.location ?? "",
    candidate.summary ?? "",
    candidate.propertyType ?? "",
    candidate.sourceLabel ?? "",
  ].join(" ")).includes(normalizedQuery));
}

export function mapRagDisplayState(input: {
  loading?: boolean;
  error?: unknown;
  result?: { citations?: readonly unknown[] } | null;
}): RagDisplayState {
  if (input.error) return "error";
  if (input.loading) return "loading";
  if (!input.result) return "idle";
  return input.result.citations?.length ? "found" : "empty";
}

export function parseGoldenProfile(raw: string | null): GoldenWishProfile | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return null;
    const profile = value as Partial<GoldenWishProfile>;
    if (!Array.isArray(profile.preferredLocations) || !profile.preferredLocations.every((item) => typeof item === "string")) return null;
    for (const field of ["maxBudget", "minAreaSqm", "minUnitCount", "ownUseAreaSqm", "minimumGrossYieldPercent"] as const) {
      const value = profile[field];
      if (value != null && !knownNumber(value)) return null;
    }
    if (profile.strategy !== "transform_split" && profile.strategy !== null) return null;
    if (typeof profile.partialOwnUse !== "boolean" || typeof profile.energyTransition !== "boolean") return null;
    if (profile.remainderUse !== "rent_or_sell" && profile.remainderUse !== null) return null;
    if (profile.transactionPreference !== "koop" && profile.transactionPreference !== "huur" && profile.transactionPreference !== null) return null;
    for (const field of ["monumentRisk", "vacancyRisk", "renovationRisk"] as const) {
      if (profile[field] !== "accept" && profile[field] !== "avoid" && profile[field] !== null) return null;
    }
    if (profile.targetEnergyLabel !== null && typeof profile.targetEnergyLabel !== "string") return null;
    if (profile.timing !== null && typeof profile.timing !== "string") return null;
    return { ...createDefaultGoldenProfile(), ...profile };
  } catch {
    return null;
  }
}

export function saveGoldenProfile(
  profile: GoldenWishProfile,
  consent: boolean,
  storage: Pick<Storage, "setItem">,
): boolean {
  if (!consent) return false;
  storage.setItem(GOLDEN_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  return true;
}

export function clearGoldenProfile(storage: Pick<Storage, "removeItem">): void {
  storage.removeItem(GOLDEN_PROFILE_STORAGE_KEY);
}
