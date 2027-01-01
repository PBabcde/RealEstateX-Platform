import type { HomepageCatch } from "@workspace/api-client-react";

export const HIDDEN_OPPORTUNITY_SLOGAN =
  "Niet het goedkoopste object van vandaag, maar het object met de meeste verborgen potentie.";

export const HIDDEN_OPPORTUNITY_DISCLAIMER =
  "Verborgen potentie is een indicatie, geen garantie. Conceptstudie, geen bouwtekening of vergunningadvies.";

export type HiddenOpportunityCandidate =
  Pick<HomepageCatch, "id" | "title"> &
  Partial<Pick<
    HomepageCatch,
    | "propertyType"
    | "transformationPotential"
    | "vacancyStatus"
    | "energyLabel"
    | "sourceLabel"
    | "sourceUrl"
    | "ownerEntered"
    | "featureEvidence"
  >>;

export type HiddenOpportunityFactorKey =
  | "poor_presentation"
  | "large_plot"
  | "mixed_use"
  | "vacancy"
  | "old_energy_label"
  | "transformation"
  | "low_competition"
  | "low_cosmetic_investment"
  | "mixed_zoning";

export type HiddenOpportunityFactorState = "positive" | "not_signal" | "unknown";

export interface HiddenOpportunityEvidence {
  value: string;
  citationExcerpt: string | null;
  sourceLabel: string;
  sourceUrl: string | null;
  provenance: "cited_source" | "existing_catch_field";
}

export interface HiddenOpportunityFactor {
  key: HiddenOpportunityFactorKey;
  label: string;
  state: HiddenOpportunityFactorState;
  points: number;
  maxPoints: number;
  evidence: HiddenOpportunityEvidence | null;
  explanation: string;
}

export interface HiddenOpportunityAssessment {
  stars: 0 | 1 | 2 | 3 | 4 | 5;
  points: number;
  maxPoints: number;
  factors: HiddenOpportunityFactor[];
  unknownFactors: HiddenOpportunityFactorKey[];
  summary: string;
  slogan: typeof HIDDEN_OPPORTUNITY_SLOGAN;
  disclaimer: typeof HIDDEN_OPPORTUNITY_DISCLAIMER;
}

const FACTOR_DEFINITIONS: Array<{
  key: HiddenOpportunityFactorKey;
  label: string;
  weight: number;
}> = [
  { key: "poor_presentation", label: "Presentatie laat ruimte", weight: 1 },
  { key: "large_plot", label: "Perceel van minimaal 1.000 m²", weight: 2 },
  { key: "mixed_use", label: "Gemengd of bijzonder gebruik", weight: 2 },
  { key: "vacancy", label: "Leegstand", weight: 1 },
  { key: "old_energy_label", label: "Verduurzamingspotentie", weight: 1 },
  { key: "transformation", label: "Splits- of transformatiesignaal", weight: 2 },
  { key: "low_competition", label: "Lage concurrentie", weight: 1 },
  { key: "low_cosmetic_investment", label: "Beperkte cosmetische investering", weight: 1 },
  { key: "mixed_zoning", label: "Gemengde bestemming", weight: 1 },
];

const EVIDENCE_KEYS: Record<HiddenOpportunityFactorKey, string[]> = {
  poor_presentation: ["presentation", "photo_presentation", "listing_presentation", "interior_condition"],
  large_plot: ["plot_area_sqm", "plot_area", "plot_size_sqm", "perceeloppervlakte"],
  mixed_use: ["mixed_use", "building_use", "property_use", "property_type"],
  vacancy: ["vacancy", "vacancy_status", "leegstand"],
  old_energy_label: ["energy_label", "energielabel"],
  transformation: ["transformation", "transformation_potential", "split_potential", "splitsing"],
  low_competition: ["competition", "market_competition", "competition_level"],
  low_cosmetic_investment: ["cosmetic_investment", "renovation_scope", "cosmetic_renovation"],
  mixed_zoning: ["zoning", "mixed_zoning", "bestemming", "bestemmingsplan"],
};

const PATTERNS: Record<HiddenOpportunityFactorKey, RegExp> = {
  poor_presentation: /\b(donker(?:e)? foto|slecht belicht|rommel(?:ig)?|gedateerd interieur|verouderd interieur|dated interior|clutter(?:ed)?|dark photos?)\b/iu,
  large_plot: /(?:^|\D)(?:1[.,\s]?000|[1-9]\d{3,})(?:[,.]\d+)?\s*(?:m²|m2|sqm|vierkante meter)/iu,
  mixed_use: /\b(winkel.{0,30}wonen|wonen.{0,30}winkel|kantoor.{0,30}wonen|wonen.{0,30}kantoor|gemengd gebruik|mixed.?use|horeca|school|kerk|garagebedrijf|zorg|gemeentehuis|politiebureau)\b/iu,
  vacancy: /\b(leegstaand|leegstand\s*:?\s*(?:ja|yes)|vacant|onbewoond)\b/iu,
  old_energy_label: /^(?:f|g)$/iu,
  transformation: /\b(transformatie(?:potentieel| mogelijk|kans)?|transformeerbaar|herbestemming|splits(?:ing|baar|en)?(?: mogelijk|baar)?|reconfiguratie)\b/iu,
  low_competition: /\b(weinig concurrentie|lage concurrentie|beperkt concurrerend aanbod|low competition|few competing listings)\b/iu,
  low_cosmetic_investment: /\b(cosmetische? update|cosmetisch onderhoud|lichte opknap|beperkte cosmetische investering|low cosmetic investment|light cosmetic work|geen grote verbouwing)\b/iu,
  mixed_zoning: /\b(gemengde bestemming|gemengd bestemmingsplan|wonen.{0,30}bedrijf|bedrijf.{0,30}wonen|mixed.?use zoning)\b/iu,
};

const EXPLICIT_NEGATIVE: Partial<Record<HiddenOpportunityFactorKey, RegExp>> = {
  poor_presentation: /\b(goede staat|recent gerenoveerd|instapklaar|goed belicht|opgeruimd)\b/iu,
  large_plot: /\b(klein perceel|perceel kleiner dan|onder de 1[.,\s]?000\s*m)/iu,
  mixed_use: /\b(alleen wonen|uitsluitend wonen|geen gemengd gebruik)\b/iu,
  vacancy: /\b(bewoond|niet leegstaand|geen leegstand|leegstand\s*:?\s*(?:nee|no))\b/iu,
  transformation: /\b(niet splitsbaar|splitsing uitgesloten|geen transformatieruimte|niet transformeerbaar)\b/iu,
  low_competition: /\b(hoge concurrentie|veel vergelijkbaar aanbod|druk concurrerend aanbod)\b/iu,
  low_cosmetic_investment: /\b(grote verbouwing|constructief herstel|ingrijpende renovatie)\b/iu,
  mixed_zoning: /\b(uitsluitend wonen|geen gemengde bestemming|wonen niet toegestaan)\b/iu,
};

export type HiddenOpportunityFilterId =
  | "all"
  | "large_plot"
  | "old_label"
  | "vacant"
  | "shop"
  | "church"
  | "school"
  | "business"
  | "office"
  | "auction"
  | "transformation"
  | "split";

export const HIDDEN_OPPORTUNITY_FILTERS: ReadonlyArray<{
  id: HiddenOpportunityFilterId;
  label: string;
}> = [
  { id: "all", label: "Alle objecten" },
  { id: "large_plot", label: "Groot perceel" },
  { id: "old_label", label: "Oud label" },
  { id: "vacant", label: "Leegstaand" },
  { id: "shop", label: "Winkel" },
  { id: "church", label: "Kerk" },
  { id: "school", label: "School" },
  { id: "business", label: "Bedrijfspand" },
  { id: "office", label: "Kantoor" },
  { id: "auction", label: "Executieveiling" },
  { id: "transformation", label: "Transformatie" },
  { id: "split", label: "Splitsing mogelijk" },
];

export type OpportunitySourceStatus = "not_connected" | "partial_existing_enrichment";
export type OpportunityCredentialRequirement = "required" | "not_confirmed" | "varies";
export type OpportunityPermissionRequirement = "written_permission" | "confirm_reuse_terms";

export interface OpportunitySourceCategory {
  id: "executive_auction" | "government_property" | "broker_feed" | "existing_public_sources";
  label: string;
  sourceTypes: string[];
  status: OpportunitySourceStatus;
  permissionRequired: boolean;
  credentialRequired: boolean | null;
  credentialRequirement: OpportunityCredentialRequirement;
  permissionRequirement: OpportunityPermissionRequirement;
  permittedSourceNote: string;
}

export const HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES: ReadonlyArray<OpportunitySourceCategory> = [
  {
    id: "executive_auction",
    label: "Executieveilingen",
    sourceTypes: ["Openbare Verkoop", "Veilingnotaris", "Troostwijk", "Funda executieveilingen"],
    status: "not_connected",
    permissionRequired: true,
    credentialRequired: null,
    credentialRequirement: "not_confirmed",
    permissionRequirement: "confirm_reuse_terms",
    permittedSourceNote: "Alleen een officiële feed/API met gecontroleerde hergebruikvoorwaarden. Geen scraping; er is geen veilingaanbod gekoppeld.",
  },
  {
    id: "government_property",
    label: "Overheidsvastgoed",
    sourceTypes: ["Rijksvastgoedbedrijf", "Gemeente", "School", "Politiebureau", "Zorg"],
    status: "not_connected",
    permissionRequired: true,
    credentialRequired: null,
    credentialRequirement: "not_confirmed",
    permissionRequirement: "confirm_reuse_terms",
    permittedSourceNote: "Alleen officiële openbare data of een aangeleverde feed met gecontroleerde voorwaarden. Er is geen actueel overheidsaanbod gekoppeld.",
  },
  {
    id: "broker_feed",
    label: "Makelaars- en brokerfeeds",
    sourceTypes: ["Realworks", "Feed van een makelaarskantoor"],
    status: "not_connected",
    permissionRequired: true,
    credentialRequired: true,
    credentialRequirement: "required",
    permissionRequirement: "written_permission",
    permittedSourceNote: "Alleen actief na schriftelijke kantoortoestemming en een veilige credential-configuratie; er wordt niets gescrapet.",
  },
  {
    id: "existing_public_sources",
    label: "Bestaande openbare bronnen",
    sourceTypes: ["PDOK/BAG", "CBS StatLine", "RVO", "Officiële bekendmakingen", "EP-Online"],
    status: "partial_existing_enrichment",
    permissionRequired: true,
    credentialRequired: null,
    credentialRequirement: "varies",
    permissionRequirement: "confirm_reuse_terms",
    permittedSourceNote: "Bestaande verrijking/adapters leveren geen veiling- of overheidsaanbod. Beschikbaarheid verschilt per bron; EP-Online blijft afhankelijk van de bestaande sleutel.",
  },
];

function normalize(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/gu, "").toLocaleLowerCase("nl-NL").replace(/[_-]+/g, " ").trim();
}

function validHttpsUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function citedEvidence(candidate: HiddenOpportunityCandidate, factorKey: HiddenOpportunityFactorKey): HiddenOpportunityEvidence | null {
  const wanted = new Set(EVIDENCE_KEYS[factorKey].map(normalize));
  for (const [key, item] of Object.entries(candidate.featureEvidence ?? {})) {
    if (!wanted.has(normalize(key)) || !item?.value?.trim()) continue;
    const sourceUrl = validHttpsUrl(item.sourceUrl);
    if (!sourceUrl || item.citationExcerpt.trim().length < 20) continue;
    let sourceLabel = "Geciteerde bron";
    try {
      sourceLabel = new URL(sourceUrl).hostname;
    } catch {
      // The validated URL should parse; keep the generic label if it does not.
    }
    return {
      value: item.value.trim(),
      citationExcerpt: item.citationExcerpt.trim(),
      sourceLabel,
      sourceUrl,
      provenance: "cited_source",
    };
  }
  return null;
}

function catchFieldEvidence(value: string | null | undefined, candidate: HiddenOpportunityCandidate): HiddenOpportunityEvidence | null {
  const clean = value?.trim();
  if (!clean) return null;
  return {
    value: clean,
    citationExcerpt: null,
    sourceLabel: candidate.ownerEntered ? "Eigenaar-invoer · niet onafhankelijk geverifieerd" : "Bestaand Catch-veld · niet onafhankelijk geverifieerd",
    sourceUrl: null,
    provenance: "existing_catch_field",
  };
}

function makeFactor(
  definition: (typeof FACTOR_DEFINITIONS)[number],
  state: HiddenOpportunityFactorState,
  evidence: HiddenOpportunityEvidence | null,
  explanation: string,
): HiddenOpportunityFactor {
  return {
    key: definition.key,
    label: definition.label,
    state,
    points: state === "positive" ? definition.weight : 0,
    maxPoints: definition.weight,
    evidence,
    explanation,
  };
}

function classifyEvidence(
  definition: (typeof FACTOR_DEFINITIONS)[number],
  evidence: HiddenOpportunityEvidence | null,
  value = evidence?.value ?? "",
  options?: { positivePattern?: RegExp; positiveExplanation?: string; negativeExplanation?: string },
): HiddenOpportunityFactor {
  if (!evidence) return makeFactor(definition, "unknown", null, "Geen passend objectveld of bronbewijs aangeleverd; 0 punten.");
  const normalizedValue = normalize(value);
  const negative = EXPLICIT_NEGATIVE[definition.key];
  if (negative?.test(normalizedValue)) {
    return makeFactor(definition, "not_signal", evidence, options?.negativeExplanation ?? "De aangeleverde informatie toont dit signaal niet; 0 punten.");
  }
  const positive = options?.positivePattern ?? PATTERNS[definition.key];
  if (positive.test(normalizedValue)) {
    return makeFactor(definition, "positive", evidence, options?.positiveExplanation ?? "Expliciet signaal gevonden in het getoonde veld of citaat.");
  }
  return makeFactor(definition, "not_signal", evidence, "Er is informatie, maar geen expliciet verborgen-potentiesignaal; 0 punten.");
}

function parseAreaSqm(value: string): number | null {
  const match = value.match(/(?:^|\D)(\d{1,3}(?:[ .]\d{3})+|\d+(?:[,.]\d+)?)\s*(?:m²|m2|sqm|vierkante meter)/iu);
  if (!match?.[1]) return null;
  const raw = match[1].replace(/[ .](?=\d{3}(?:\D|$))/gu, "").replace(",", ".");
  const area = Number(raw);
  return Number.isFinite(area) && area >= 0 ? area : null;
}

function assessFactor(
  candidate: HiddenOpportunityCandidate,
  key: HiddenOpportunityFactorKey,
): HiddenOpportunityFactor {
  const definition = FACTOR_DEFINITIONS.find((item) => item.key === key)!;
  const sourceEvidence = citedEvidence(candidate, key);

  switch (key) {
    case "poor_presentation":
    case "low_competition":
    case "low_cosmetic_investment":
    case "mixed_zoning":
      return classifyEvidence(definition, sourceEvidence);
    case "large_plot": {
      const evidence = sourceEvidence;
      if (!evidence) return makeFactor(definition, "unknown", null, "Perceeloppervlakte ontbreekt; 0 punten.");
      const area = parseAreaSqm(evidence.value);
      if (area === null) return makeFactor(definition, "unknown", evidence, "De bron geeft geen eenduidige perceeloppervlakte; 0 punten.");
      return makeFactor(
        definition,
        area >= 1000 ? "positive" : "not_signal",
        evidence,
        area >= 1000 ? "Bronbewijs toont minimaal 1.000 m² perceel; sterke potentie-indicatie." : "Bronbewijs toont minder dan 1.000 m²; dit criterium krijgt 0 punten.",
      );
    }
    case "mixed_use": {
      const evidence = sourceEvidence ?? catchFieldEvidence(candidate.propertyType, candidate);
      return classifyEvidence(definition, evidence, evidence?.value, {
        positivePattern: PATTERNS.mixed_use,
        positiveExplanation: "Aangeleverd gebruikstype noemt een gemengd of bijzonder type; dit is een potentie-indicatie, geen bestemmingsbewijs.",
      });
    }
    case "vacancy": {
      const evidence = sourceEvidence ?? catchFieldEvidence(
        candidate.vacancyStatus === "yes" ? "Leegstand: ja" : candidate.vacancyStatus === "no" ? "Leegstand: nee" : null,
        candidate,
      );
      if (!evidence) return makeFactor(definition, "unknown", null, "Leegstand is onbekend; 0 punten.");
      const normalizedValue = normalize(evidence.value);
      const explicitlyOccupied = EXPLICIT_NEGATIVE.vacancy!.test(normalizedValue);
      const sourceSaysVacant = PATTERNS.vacancy.test(normalizedValue);
      const vacant = sourceSaysVacant && !explicitlyOccupied;
      const statusConflict = explicitlyOccupied && sourceSaysVacant ||
        Boolean(sourceEvidence && candidate.vacancyStatus === "yes" && explicitlyOccupied) ||
        Boolean(sourceEvidence && candidate.vacancyStatus === "no" && vacant);
      if (statusConflict) {
        return makeFactor(definition, "unknown", evidence, "Bron en bestaand veld spreken elkaar tegen; leegstand blijft onbekend en krijgt 0 punten.");
      }
      if (vacant) {
        return makeFactor(definition, "positive", evidence, "Leegstand is expliciet vermeld; status is niet onafhankelijk geverifieerd.");
      }
      if (explicitlyOccupied) {
        return makeFactor(definition, "not_signal", evidence, "De bron of invoer vermeldt bewoning of geen leegstand; 0 punten.");
      }
      return makeFactor(definition, "unknown", evidence, "De aangeleverde bron vermeldt geen eenduidige leegstandsstatus; 0 punten.");
    }
    case "old_energy_label": {
      const evidence = sourceEvidence ?? catchFieldEvidence(candidate.energyLabel, candidate);
      if (!evidence) return makeFactor(definition, "unknown", null, "Energielabel ontbreekt; 0 punten.");
      const label = normalize(evidence.value).replace(/^energielabel\s*/u, "").trim();
      const oldLabel = /^(?:f|g)$/u.test(label);
      return makeFactor(
        definition,
        oldLabel ? "positive" : "not_signal",
        evidence,
        oldLabel
          ? "Label F/G telt als verduurzamingspotentie, niet als automatische kwaliteitsstraf."
          : "Alleen label F/G krijgt hier verduurzamingspunten; er wordt geen straf toegepast op dit label.",
      );
    }
    case "transformation": {
      const evidence = sourceEvidence ?? catchFieldEvidence(candidate.transformationPotential, candidate);
      return classifyEvidence(definition, evidence, evidence?.value, {
        positivePattern: PATTERNS.transformation,
        positiveExplanation: "Er staat expliciet transformatie- of splitsingspotentieel; dit is geen vergunningsoordeel.",
      });
    }
  }
}

export function hiddenOpportunityStars(points: number, maxPoints: number): 0 | 1 | 2 | 3 | 4 | 5 {
  if (!Number.isFinite(points) || !Number.isFinite(maxPoints) || points <= 0 || maxPoints <= 0) return 0;
  return Math.max(0, Math.min(5, Math.ceil((points / maxPoints) * 5))) as 0 | 1 | 2 | 3 | 4 | 5;
}

export function scoreHiddenOpportunity(candidate: HiddenOpportunityCandidate): HiddenOpportunityAssessment {
  const factors = FACTOR_DEFINITIONS.map(({ key }) => assessFactor(candidate, key));
  const points = factors.reduce((sum, factor) => sum + factor.points, 0);
  const maxPoints = factors.reduce((sum, factor) => sum + factor.maxPoints, 0);
  const unknownFactors = factors.filter((factor) => factor.state === "unknown").map((factor) => factor.key);
  return {
    stars: hiddenOpportunityStars(points, maxPoints),
    points,
    maxPoints,
    factors,
    unknownFactors,
    summary: unknownFactors.length
      ? `${points}/${maxPoints} onderbouwde punten; ${unknownFactors.length} factor(en) onbekend en op 0 gehouden.`
      : `${points}/${maxPoints} onderbouwde punten; iedere factor heeft een waarde of expliciete bronverwijzing.`,
    slogan: HIDDEN_OPPORTUNITY_SLOGAN,
    disclaimer: HIDDEN_OPPORTUNITY_DISCLAIMER,
  };
}

function searchableText(candidate: HiddenOpportunityCandidate): string {
  const evidence = Object.values(candidate.featureEvidence ?? {}).map((item) => `${item.value} ${item.citationExcerpt}`).join(" ");
  return normalize(`${candidate.propertyType ?? ""} ${candidate.transformationPotential ?? ""} ${candidate.sourceLabel ?? ""} ${evidence}`);
}

export function matchesHiddenOpportunityFilter(
  candidate: HiddenOpportunityCandidate,
  filter: HiddenOpportunityFilterId,
  assessment = scoreHiddenOpportunity(candidate),
): boolean {
  if (filter === "all") return true;
  if (filter === "large_plot") return assessment.factors.find((factor) => factor.key === "large_plot")?.state === "positive";
  if (filter === "old_label") return assessment.factors.find((factor) => factor.key === "old_energy_label")?.state === "positive";
  if (filter === "vacant") return assessment.factors.find((factor) => factor.key === "vacancy")?.state === "positive";
  if (filter === "transformation") return assessment.factors.find((factor) => factor.key === "transformation")?.state === "positive";
  if (filter === "split") {
    const citedSplitEvidence = citedEvidence(candidate, "transformation");
    return /\b(splits|splitsing|splitsbaar|splitsen)\b/iu.test(normalize(
      `${candidate.transformationPotential ?? ""} ${citedSplitEvidence?.value ?? ""} ${citedSplitEvidence?.citationExcerpt ?? ""}`,
    ));
  }
  if (filter === "auction") return /\b(openbare verkoop|veilingnotaris|troostwijk|funda executieveilingen|executieveiling)\b/iu.test(searchableText(candidate));
  const text = searchableText(candidate);
  const terms: Record<Exclude<HiddenOpportunityFilterId, "all" | "large_plot" | "old_label" | "vacant" | "transformation" | "split" | "auction">, RegExp> = {
    shop: /\b(winkel|retail|winkelpand)\b/iu,
    church: /\b(kerk|church)\b/iu,
    school: /\b(school|onderwijs)\b/iu,
    business: /\b(bedrijfspand|garagebedrijf|bedrijfshal|werkplaats|bedrijfsruimte)\b/iu,
    office: /\b(kantoor|office)\b/iu,
  };
  return terms[filter].test(text);
}

export function sortByHiddenOpportunity<T extends HiddenOpportunityCandidate>(items: T[]): T[] {
  return [...items].sort((left, right) => {
    const scoreDifference = scoreHiddenOpportunity(right).points - scoreHiddenOpportunity(left).points;
    return scoreDifference || left.title.localeCompare(right.title, "nl-NL", { sensitivity: "base" });
  });
}
