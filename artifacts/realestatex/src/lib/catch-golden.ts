export type RiskPreference = "accept" | "avoid";
export type OfferType = "koop" | "huur";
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
  location?: string | null;
  askingPrice?: number | null;
  propertyType?: string | null;
  summary?: string | null;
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

export function scoreGoldenMatch(profile: GoldenWishProfile, candidate: CatchCandidateFacts): MatchScore {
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
    const text = normalize(`${candidate.propertyType ?? ""} ${candidate.summary ?? ""}`);
    const explicitPotential = /\b(transform|transformatie|splits|herindel|herbestem)\w*/u.test(text) ||
      (knownNumber(candidate.floorAreaSqm) && candidate.floorAreaSqm >= 250) ||
      (knownNumber(candidate.unitCount) && candidate.unitCount >= 3);
    const explicitNoPotential = /\b(geen|niet)\s+(splits|transform|herbestem)\w*/u.test(text);
    const hasMeasuredSize = knownNumber(candidate.floorAreaSqm) || knownNumber(candidate.unitCount);
    criteria.push(criterion(
      "strategy",
      "Groot pand voor transformatie",
      explicitPotential ? "match" : explicitNoPotential || hasMeasuredSize ? "mismatch" : "unknown",
      20,
      explicitPotential ? "Ingevoerde kenmerken noemen transformatie/splitsing of voldoen aan de maatindicatie." :
        explicitNoPotential || hasMeasuredSize ? "De ingevoerde kenmerken tonen geen opgegeven transformatie-indicatie." : "De omschrijving bevat geen expliciete transformatie-indicatie; potentieel blijft onbekend.",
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
  criteria.push(optionalCriterion("own-use-area", "Ruimte eigen gebruik", profile.ownUseAreaSqm, knownNumber(candidate.ownerUseAreaSqm), knownNumber(candidate.ownerUseAreaSqm) && knownNumber(profile.ownUseAreaSqm) && candidate.ownerUseAreaSqm >= profile.ownUseAreaSqm, 10, "Beschikbare ruimte vergeleken met de ingevulde wens."));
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
