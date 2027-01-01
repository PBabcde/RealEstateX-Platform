import type { HomepageCatch } from "@workspace/api-client-react";
import { AI_ARCHITECT_DISCLAIMER, generateArchitectVariants, type ArchitectResult } from "./ai-architect";
import {
  analyzePremiumCatch,
  EMPTY_PREMIUM_INPUTS,
  PREMIUM_PROJECT_LEADER_DISCLAIMER,
  type PremiumAnalysisResult,
} from "./ai-project-leader-premium";
import {
  HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES,
  hiddenOpportunityStars,
  scoreHiddenOpportunity,
  type HiddenOpportunityAssessment,
  type HiddenOpportunityCandidate,
} from "./hidden-opportunity-score";
import { PUBLIC_SOURCE_CATALOG } from "./public-source-catalog";
import { scoreEliCriteria } from "./catch-golden";

export const PROJECT_LEADER_AGENTS = [
  { id: "scoutx", name: "ScoutX", role: "Bronnen en kandidaat-intake" },
  { id: "analystx", name: "AnalystX", role: "Eli-score en verborgen potentie" },
  { id: "architectx", name: "ArchitectX", role: "Rule-based conceptvarianten" },
  { id: "energyx", name: "EnergyX", role: "Energie en verduurzaming binnen RealEstateX" },
  { id: "investmentx", name: "InvestmentX", role: "Indicatieve businesscase en risico's" },
] as const;

export type ProjectLeaderAgentId = (typeof PROJECT_LEADER_AGENTS)[number]["id"];
export type EvidenceConfidence = "bronverwijzing" | "ingevoerd" | "aanname" | "onbekend";

export interface AgentEvidenceItem {
  label: string;
  value: string;
  sourceLabel: string | null;
  sourceUrl: string | null;
  confidence: EvidenceConfidence;
}

export interface ProjectLeaderAgentCard {
  id: ProjectLeaderAgentId;
  name: string;
  role: string;
  method: "regelgebaseerd · geen externe AI-aanroep";
  summary: string;
  evidence: AgentEvidenceItem[];
  unknowns: string[];
  nextCheck: string;
}

export interface XFactorCriterion {
  id: string;
  label: string;
  points: number;
  maxPoints: number;
  state: "signal" | "no_signal" | "unknown";
  evidence: AgentEvidenceItem | null;
}

export interface XFactorAssessment {
  points: number;
  maxPoints: number;
  stars: 0 | 1 | 2 | 3 | 4 | 5;
  criteria: XFactorCriterion[];
  summary: string;
}

export interface ProjectLeaderReport {
  generatedAt: string;
  verdict: string;
  topUncertainties: string[];
  nextChecks: string[];
  agents: ProjectLeaderAgentCard[];
  xFactor: XFactorAssessment;
  eliScore: ReturnType<typeof scoreEliCriteria> | null;
  hiddenOpportunity: HiddenOpportunityAssessment;
  architect: ArchitectResult | null;
  investment: PremiumAnalysisResult | null;
  sourceInventory: typeof HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES;
  sourceCatalog: typeof PUBLIC_SOURCE_CATALOG;
}

export type ProjectLeaderGenerationResult =
  | { ok: true; report: ProjectLeaderReport; message: string }
  | { ok: false; report: ProjectLeaderReport | null; message: string };

const X_FACTOR_DEFINITIONS = [
  { id: "former_use", label: "Voormalig school-, kerk- of fabrieksgebruik", weight: 2, keys: ["former_use", "historic_use", "previous_use", "property_history"], pattern: /(?:voormalig|voormalige|oud(?:e)?)\s+(?:school|kerk|fabriek)|(?:school|kerk|fabriek)\s+(?:was|geweest|historisch)/iu },
  { id: "large_plot", label: "Groot perceel", weight: 2, keys: ["plot_area_sqm", "plot_area", "plot_size_sqm", "perceeloppervlakte"], pattern: /(?:^|\D)(?:[1-9]\d{3,}|[1-9][.,\s]\d{3})(?:[,.]\d+)?\s*(?:m²|m2|sqm|vierkante meter)/iu },
  { id: "corner", label: "Hoekligging", weight: 1, keys: ["corner_location", "corner_plot", "hoekligging"], pattern: /\b(?:hoekligging|hoekpand|hoekperceel|hoeklocatie)\b/iu },
  { id: "entrances", label: "Meerdere entrees", weight: 1, keys: ["entrances", "multiple_entrances", "separate_entrances", "entrees"], pattern: /\b(?:meerdere|twee|3|drie|aparte)\s+(?:eigen\s+)?(?:entrees|ingangen|toegangen)\b/iu },
  { id: "mixed_use", label: "Wonen en werken gecombineerd", weight: 1, keys: ["mixed_use", "building_use", "property_use", "property_type"], pattern: /\b(?:wonen.{0,30}(?:werken|winkel|kantoor|bedrijf)|(?:werken|winkel|kantoor|bedrijf).{0,30}wonen|gemengd gebruik|mixed.?use)\b/iu },
  { id: "center", label: "Centrumligging", weight: 1, keys: ["location_quality", "location", "centrumligging", "area_features"], pattern: /\b(?:centrum|binnenstad|centrumligging)\b/iu },
  { id: "distinctive_location", label: "Waterfront, historisch of A1-kenmerk", weight: 2, keys: ["waterfront", "historic_location", "a1_location", "location_quality", "area_features"], pattern: /\b(?:waterfront|aan het water|historisch(?:e)? locatie|a1[- ](?:locatie|ligging)|a1-gebied)\b/iu },
] as const;

function validSourceUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function parseEvidenceNumber(value: string): number | null {
  let numeric = value.replace(/[^\d,.-]/gu, "");
  if (!numeric || !/\d/u.test(numeric)) return null;
  const comma = numeric.lastIndexOf(",");
  const dot = numeric.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) {
    const decimalSeparator = comma > dot ? "," : ".";
    const thousandsSeparator = decimalSeparator === "," ? "." : ",";
    numeric = numeric.replaceAll(thousandsSeparator, "");
    if (decimalSeparator === ",") numeric = numeric.replace(",", ".");
  } else if (comma >= 0) {
    const decimals = numeric.length - comma - 1;
    numeric = decimals > 0 && decimals <= 2
      ? numeric.replace(",", ".")
      : numeric.replaceAll(",", "");
  } else if (dot >= 0) {
    const decimals = numeric.length - dot - 1;
    numeric = decimals === 3
      ? numeric.replaceAll(".", "")
      : numeric;
  }
  const parsed = Number(numeric);
  return Number.isFinite(parsed) ? parsed : null;
}

function sourceEvidence(candidate: HomepageCatch | null, keys: readonly string[]): AgentEvidenceItem | null {
  if (!candidate?.featureEvidence) return null;
  const acceptedKeys = new Set(keys.map((key) => key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLocaleLowerCase("nl-NL")));
  for (const [key, item] of Object.entries(candidate.featureEvidence)) {
    if (!item?.value?.trim()) continue;
    const normalizedKey = key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLocaleLowerCase("nl-NL");
    if (!acceptedKeys.has(normalizedKey)) continue;
    const sourceUrl = validSourceUrl(item.sourceUrl);
    if (!sourceUrl || item.citationExcerpt.trim().length < 20) continue;
    return {
      label: key,
      value: item.value.trim(),
      sourceLabel: new URL(sourceUrl).hostname,
      sourceUrl,
      confidence: "bronverwijzing",
    };
  }
  return null;
}

function catchEvidence(candidate: HomepageCatch | null, label: string, value: string | number | null | undefined): AgentEvidenceItem | null {
  if (value == null || String(value).trim() === "") return null;
  return {
    label,
    value: String(value),
    sourceLabel: candidate?.sourceLabel?.trim() || "Bestaand Catch-veld",
    sourceUrl: validSourceUrl(candidate?.sourceUrl),
    confidence: "ingevoerd",
  };
}

function xFactorAssessment(candidate: HomepageCatch | null): XFactorAssessment {
  const criteria = X_FACTOR_DEFINITIONS.map((definition): XFactorCriterion => {
    const evidence = sourceEvidence(candidate, definition.keys);
    if (!evidence) {
      return { id: definition.id, label: definition.label, points: 0, maxPoints: definition.weight, state: "unknown", evidence: null };
    }
    const positive = definition.pattern.test(evidence.value);
    return {
      id: definition.id,
      label: definition.label,
      points: positive ? definition.weight : 0,
      maxPoints: definition.weight,
      state: positive ? "signal" : "no_signal",
      evidence,
    };
  });
  const points = criteria.reduce((total, item) => total + item.points, 0);
  const maxPoints = criteria.reduce((total, item) => total + item.maxPoints, 0);
  const unknownCount = criteria.filter((item) => item.state === "unknown").length;
  return {
    points,
    maxPoints,
    stars: hiddenOpportunityStars(points, maxPoints),
    criteria,
    summary: unknownCount
      ? `${points}/${maxPoints} punten uit geciteerde kenmerken; ${unknownCount} kenmerken blijven onbekend en tellen als 0.`
      : `${points}/${maxPoints} punten; ieder kenmerk heeft geciteerde informatie.`,
  };
}

function candidateLabel(candidate: HomepageCatch | null, intake: string): string {
  return candidate?.title?.trim() || intake.trim() || "Geen object geselecteerd";
}

function analystClassification(candidate: HomepageCatch | null): string {
  const text = `${candidate?.transformationPotential ?? ""} ${candidate?.summary ?? ""}`.toLocaleLowerCase("nl-NL");
  if (/\b(?:splits|flits|transformatie|herbestemming)\w*/u.test(text)) return "Flitsen/splitsen of transformeren · signaal uit Catch-tekst, niet vergund";
  if (candidate?.renovationCost != null || /\b(?:renovatie|verbouwing)\w*/u.test(text)) return "Renovatie · omvang en kosten niet onafhankelijk vastgesteld";
  if (candidate) return "Beperkte verbouwing is niet aangetoond; classificatie blijft voorlopig";
  return "Onbekend · geen objectgegevens";
}

function createAgent(
  id: ProjectLeaderAgentId,
  summary: string,
  evidence: AgentEvidenceItem[],
  unknowns: string[],
  nextCheck: string,
): ProjectLeaderAgentCard {
  const definition = PROJECT_LEADER_AGENTS.find((item) => item.id === id)!;
  return {
    ...definition,
    method: "regelgebaseerd · geen externe AI-aanroep",
    summary,
    evidence,
    unknowns,
    nextCheck,
  };
}

export function buildProjectLeaderReport(
  candidate: HomepageCatch | null,
  intake = "",
  now = new Date(),
): ProjectLeaderReport {
  const cleanIntake = intake.trim().slice(0, 500);
  const hasObject = candidate !== null;
  const hiddenCandidate: HiddenOpportunityCandidate = candidate ?? {
    id: "intake-only",
    title: cleanIntake || "Geen object geselecteerd",
    ownerEntered: true,
    featureEvidence: {},
  };
  const hiddenOpportunity = scoreHiddenOpportunity(hiddenCandidate);
  const eliScore = candidate ? scoreEliCriteria(candidate) : null;
  const architect = candidate?.floorAreaSqm
    ? generateArchitectVariants({ totalAreaSqm: candidate.floorAreaSqm, preset: "owner_3x50" })
    : null;
  const investment = candidate ? analyzePremiumCatch(candidate, EMPTY_PREMIUM_INPUTS) : null;
  const labelEvidence = sourceEvidence(candidate, ["energy_label", "energielabel"]);
  const energyLabelEvidence = labelEvidence ?? catchEvidence(candidate, "Energielabel", candidate?.energyLabel);
  const priceEvidence = catchEvidence(candidate, "Vraagprijs", candidate?.askingPrice);
  const areaEvidence = catchEvidence(candidate, "Vloeroppervlakte", candidate?.floorAreaSqm);
  const sourceEvidenceItem = catchEvidence(candidate, "Objectbron", candidate?.sourceLabel);
  const localSalePriceEvidence = sourceEvidence(candidate, ["sale_price_per_sqm", "verkoopprijs_per_m2", "local_sale_price_sqm"]);
  const salePrice = localSalePriceEvidence ? parseEvidenceNumber(localSalePriceEvidence.value) : null;
  const purchaseRecoverySqm = candidate?.askingPrice != null && salePrice !== null && Number.isFinite(salePrice) && salePrice > 0
    ? Math.ceil(candidate.askingPrice / salePrice)
    : null;
  const architectCostAssumptions = architect?.usableAreaSqm
    ? `Per ${architect.usableAreaSqm.toLocaleString("nl-NL")} bruikbare m²: licht €${Math.round(architect.usableAreaSqm * 750).toLocaleString("nl-NL")}–€${Math.round(architect.usableAreaSqm * 1250).toLocaleString("nl-NL")}; middelzwaar €${Math.round(architect.usableAreaSqm * 1250).toLocaleString("nl-NL")}–€${Math.round(architect.usableAreaSqm * 2000).toLocaleString("nl-NL")}.`
    : "Totale renovatiebanden niet berekend omdat bruikbare m² ontbreken.";
  const topUncertainties = [
    !validSourceUrl(candidate?.sourceUrl) ? "Herbruikbare objectbron en bronlink ontbreken of zijn niet bevestigd." : null,
    !candidate?.energyLabel ? "Energielabel en eventuele subsidiegrond zijn onbekend." : null,
    !candidate?.permitStatus || candidate.permitStatus === "not_checked" ? "Vergunning, parkeren en brandveiligheid zijn niet gecontroleerd." : null,
    candidate?.askingPrice == null ? "Vraagprijs ontbreekt; geen businesscasebedrag berekend." : null,
    candidate?.floorAreaSqm == null ? "Vloeroppervlakte ontbreekt; geen architectvarianten berekend." : null,
    !candidate?.vacancyStatus ? "Leegstand en verhuurvraag zijn onbekend." : null,
    !candidate?.monumentStatus ? "Monumentstatus en eventuele beperkingen zijn onbekend." : null,
  ].filter((item): item is string => item !== null);
  const agents: ProjectLeaderAgentCard[] = [
    createAgent(
      "scoutx",
      hasObject
        ? `Intake: ${candidateLabel(candidate, cleanIntake)}. Deze analyse gebruikt de bestaande Catch; er is geen aanbodfeed of nieuwe objectrun bewezen.`
        : cleanIntake
          ? `Intake vastgelegd als zoekidee: “${cleanIntake}”. Er wordt geen object opgehaald of als echt aanbod voorgesteld.`
          : "Er is geen object of zoekidee aangeleverd. Geen objecten opgehaald of verzonnen.",
      [
        ...(sourceEvidenceItem ? [sourceEvidenceItem] : []),
        ...HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES.map((source) => ({
          label: source.label,
          value: source.status === "not_connected" ? "Niet gekoppeld" : "Gedeeltelijke bestaande verrijking",
          sourceLabel: null,
          sourceUrl: null,
          confidence: "onbekend" as const,
        })),
      ],
      ["Geen actieve makelaarsfeed met toestemming en credentials.", "Geen Coolify Scheduled Task bevestigd; autonome nachtelijke aanvoer niet aangetoond.", "Een geplakte link wordt niet opgehaald zonder toestemming."],
      "Bevestig hergebruikvoorwaarden en, indien nodig, schriftelijke toestemming voordat een feed wordt geactiveerd.",
    ),
    createAgent(
      "analystx",
      `Eli-score: ${eliScore?.score == null ? "onbekend" : `${eliScore.score}/100`}. Hidden Opportunity: ${hiddenOpportunity.points}/${hiddenOpportunity.maxPoints} punten (${hiddenOpportunity.stars}/5 sterren). ${candidate?.energyLabel ? `Eli's A/B-labelvoorkeur: ${/^[ab]$/iu.test(candidate.energyLabel.trim()) ? "ingevoerd label A/B" : `ingevoerd label ${candidate.energyLabel}, geen A/B`}; broncontrole blijft nodig.` : "Eli's A/B-labelvoorkeur blijft onbekend; 0 punten."} ${analystClassification(candidate)}`,
      [areaEvidence, catchEvidence(candidate, "Energielabel", candidate?.energyLabel), catchEvidence(candidate, "Transformatiesignaal", candidate?.transformationPotential)].filter((item): item is AgentEvidenceItem => item !== null),
      [
        ...(candidate?.energyLabel ? [] : ["Energielabel onbekend; geen punten toegekend."]),
        ...(candidate?.askingPrice == null ? ["Vraagprijs onbekend; geen prijsvergelijking."] : []),
        ...(candidate?.permitStatus && candidate.permitStatus !== "not_checked" ? [] : ["Vergunningstatus onbekend; geen vergunningconclusie."]),
      ],
      "Controleer de objectbron en bewijs eerst oppervlakte, bestemming en vergunningstatus.",
    ),
    createAgent(
      "architectx",
      architect
        ? architect.variants.length
          ? `${architect.variants.length} rekenvarianten gemaakt op basis van ${candidate?.floorAreaSqm} m² Catch-invoer en ${architect.commonAreaPercent}% rekenruimte.`
          : architect.emptyMessage || "Geen passende variant op basis van de ingevoerde oppervlakte."
        : "Geen varianten berekend; vloeroppervlakte ontbreekt.",
      [
        ...(areaEvidence ? [areaEvidence] : []),
        ...(architect?.variants ?? []).map((variant) => ({
          label: variant.title,
          value: `${variant.units.map((unit) => `${unit.label}: ${unit.areaSqm} m²`).join(" · ")}; ${variant.allocatedAreaSqm} m² toegewezen, ${variant.remainingUsableAreaSqm} m² resterend.`,
          sourceLabel: "Bestaand AI-architect rekenmodel",
          sourceUrl: null,
          confidence: "aanname" as const,
        })),
      ],
      ["Plattegrond en draagconstructie zijn niet geanalyseerd.", "Vergunning, brandveiligheid, ontsluiting en daglicht zijn niet getoetst."],
      "Laat indeling, ontsluiting en draagconstructie controleren door architect/constructeur en gemeente.",
    ),
    createAgent(
      "energyx",
      energyLabelEvidence
        ? `Energielabel ${energyLabelEvidence.value} komt uit ${energyLabelEvidence.confidence === "bronverwijzing" ? "een geciteerde bron" : "een bestaand Catch-veld"}; verduurzaming is een potentie-indicatie, geen besparingsbelofte${/^[fg]$/iu.test(energyLabelEvidence.value.trim()) ? " en geen automatische scorestraf" : ""}.`
        : "Energielabel onbekend. EP-Online vraagt de bestaande API-key; zonder die key wordt geen verzoek gedaan.",
      energyLabelEvidence ? [energyLabelEvidence] : [],
      ["EP-Online-status is niet opnieuw live gecontroleerd.", "Subsidie, warmtepomp, zonnepanelen, batterij en terugverdientijd zijn niet vastgesteld.", "Toekomstige EnergyX-gerelateerde modules zijn in ontwikkeling en niet actief; de EnergyX Suite-app is niet aangepast."],
      "Controleer label en beschikbare subsidie via een officiële bron; pas daarna maatregelen en scenario’s beoordelen.",
    ),
    createAgent(
      "investmentx",
      `Indicatieve rekenbasis: vraagprijs ${candidate?.askingPrice == null ? "onbekend" : `€${candidate.askingPrice.toLocaleString("nl-NL")}`} en vloeroppervlakte ${candidate?.floorAreaSqm == null ? "onbekend" : `${candidate.floorAreaSqm} m²`}. Licht €750–€1.250/m² en middelzwaar €1.250–€2.000/m² zijn uitsluitend ingevoerde scenario-aannames; advies/vergunning/financiering 10–15% is een aparte aanname, geen gevalideerde kostenpost.`,
      [priceEvidence, areaEvidence, localSalePriceEvidence].filter((item): item is AgentEvidenceItem => item !== null).map((item) => ({ ...item, confidence: item === localSalePriceEvidence ? "bronverwijzing" : "ingevoerd" })),
      ["Lokale verkoopprijs per m², huurvraag en financiering zijn niet onderbouwd.", "Vergunning, parkeernorm, brandveiligheid, fundering, asbest, monument en VvE blijven onbekend.", "Exit binnen 12 maanden is niet bewezen."],
      "Vraag brongebonden lokale verkoop-/huurdata en laat vergunningen, fundering, asbest en financierbaarheid toetsen.",
    ),
  ];
  agents[4]!.summary = `${agents[4]!.summary} ${architectCostAssumptions} m² nodig om de aankoopprijs vóór bijkomende kosten terug te verdienen: ${purchaseRecoverySqm == null ? "onbekend — geen brongebonden verkoopprijs per m²" : `${purchaseRecoverySqm.toLocaleString("nl-NL")} m² op basis van geciteerd €${salePrice!.toLocaleString("nl-NL")}/m²`}.`;
  const costVariantEvidence = (architect?.variants ?? []).map((variant): AgentEvidenceItem => {
    const unitCount = Math.max(1, variant.units.length);
    const averageArea = variant.allocatedAreaSqm / unitCount;
    return {
      label: `Kostenband · ${variant.title}`,
      value: `${unitCount} eenheden van gemiddeld ${averageArea.toLocaleString("nl-NL")} m² · totaal licht €${Math.round(variant.allocatedAreaSqm * 750).toLocaleString("nl-NL")}–€${Math.round(variant.allocatedAreaSqm * 1250).toLocaleString("nl-NL")} · middelzwaar €${Math.round(variant.allocatedAreaSqm * 1250).toLocaleString("nl-NL")}–€${Math.round(variant.allocatedAreaSqm * 2000).toLocaleString("nl-NL")}; aannames per m², niet pand-specifiek geverifieerd.`,
      sourceLabel: "Scenario-aanname op basis van AI-architect-variant",
      sourceUrl: null,
      confidence: "aanname",
    };
  });
  agents[4]!.evidence = [...agents[4]!.evidence, ...costVariantEvidence];
  if (localSalePriceEvidence) agents[4]!.unknowns = agents[4]!.unknowns.filter((item) => !item.startsWith("Lokale verkoopprijs"));
  const xFactor = xFactorAssessment(candidate);
  const evidenceBacked = agents.some((agent) => agent.evidence.some((item) => item.confidence === "bronverwijzing"));
  const verdict = !hasObject
    ? "Intake nog niet gekoppeld aan een bronobject"
    : evidenceBacked && (eliScore?.score ?? 0) >= 70
      ? "Kansrijk voor verdere verificatie · geen investeringsadvies"
      : "Eerst bewijs aanvullen · geen aankoop- of vergunningconclusie";
  const nextChecks = [
    "Bevestig een toegestane objectbron en controleer dat de bronlink bij de feiten hoort.",
    topUncertainties.find((item) => /vergunning|parkeren|brandveiligheid/u.test(item)) ?? "Laat vergunning, parkeernorm en brandveiligheid controleren.",
    topUncertainties.find((item) => /vraagprijs|oppervlakte/u.test(item)) ?? "Onderbouw lokale verkoopwaarde, huurvraag en kostenbanden.",
  ];

  return {
    generatedAt: now.toISOString(),
    verdict,
    topUncertainties: topUncertainties.slice(0, 5),
    nextChecks,
    agents,
    xFactor,
    eliScore,
    hiddenOpportunity,
    architect,
    investment,
    sourceInventory: HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES,
    sourceCatalog: PUBLIC_SOURCE_CATALOG,
  };
}

export const PROJECT_LEADER_DISCLAIMER =
  `${AI_ARCHITECT_DISCLAIMER} ${PREMIUM_PROJECT_LEADER_DISCLAIMER}`;

export function attemptProjectLeaderGeneration(
  candidate: HomepageCatch | null,
  intake: string,
  previousReport: ProjectLeaderReport | null,
  generate: typeof buildProjectLeaderReport = buildProjectLeaderReport,
): ProjectLeaderGenerationResult {
  if (!candidate && !intake.trim()) {
    return {
      ok: false,
      report: previousReport,
      message: "Vul een adres, linkverwijzing of idee in voordat je de analyse start.",
    };
  }
  try {
    return {
      ok: true,
      report: generate(candidate, intake),
      message: "Vijf regelgebaseerde analyses bijgewerkt. Onbekenden blijven onbekend.",
    };
  } catch {
    return {
      ok: false,
      report: previousReport,
      message: "De analyse is niet bijgewerkt. Bestaande resultaten zijn ongewijzigd; probeer het opnieuw.",
    };
  }
}
