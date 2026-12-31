import type { HomepageCatch } from "@workspace/api-client-react";
import { COMMON_AREA_PERCENT } from "./ai-architect";

export const PREMIUM_PROJECT_LEADER_DISCLAIMER =
  "Conceptprognose, geen investeringsadvies, vergunningadvies of bouwkundig advies. Laat vergunningen, brandveiligheid, fundering, asbest en kosten toetsen door bevoegde professionals.";

export interface PremiumInputs {
  renovationLowPerSqm: string;
  renovationHighPerSqm: string;
  financeShareLowPct: string;
  financeShareHighPct: string;
  interestLowPct: string;
  interestHighPct: string;
  termYears: string;
  exitPriceLowPerSqm: string;
  exitPriceHighPerSqm: string;
  saleCostLowPct: string;
  saleCostHighPct: string;
  timelineLowMonths: string;
  timelineHighMonths: string;
}

export interface PremiumUncertainty {
  key: string;
  label: string;
  state: "unknown" | "cited" | "assumption";
  value: string | null;
  sourceUrl: string | null;
  citationExcerpt: string | null;
  points: 0;
}

export interface PremiumVariantResult {
  id: string;
  title: string;
  apartmentCount: 1 | 2 | 3;
  apartmentAreaSqm: number | null;
  apartmentAreasSqm: number[] | null;
  usableAreaSqm: number | null;
  renovationCostPerApartmentLow: number | null;
  renovationCostPerApartmentHigh: number | null;
  renovationCostLow: number | null;
  renovationCostHigh: number | null;
  projectCostLow: number | null;
  projectCostHigh: number | null;
  financingShareLow: number | null;
  financingShareHigh: number | null;
  loanAmountLow: number | null;
  loanAmountHigh: number | null;
  monthlyPaymentLow: number | null;
  monthlyPaymentHigh: number | null;
  financingInterestLow: number | null;
  financingInterestHigh: number | null;
  exitPricePerSqmLow: number | null;
  exitPricePerSqmHigh: number | null;
  grossExitLow: number | null;
  grossExitHigh: number | null;
  netExitLow: number | null;
  netExitHigh: number | null;
  marginLow: number | null;
  marginHigh: number | null;
  timelineLowMonths: number | null;
  timelineHighMonths: number | null;
  status: string;
}

export interface PremiumAnalysisResult {
  variants: PremiumVariantResult[];
  uncertainties: PremiumUncertainty[];
  errors: string[];
  summary: string;
  commonAreaPercent: number;
  disclaimer: string;
}

export const EMPTY_PREMIUM_INPUTS: PremiumInputs = {
  renovationLowPerSqm: "",
  renovationHighPerSqm: "",
  financeShareLowPct: "",
  financeShareHighPct: "",
  interestLowPct: "",
  interestHighPct: "",
  termYears: "",
  exitPriceLowPerSqm: "",
  exitPriceHighPerSqm: "",
  saleCostLowPct: "",
  saleCostHighPct: "",
  timelineLowMonths: "",
  timelineHighMonths: "",
};

export function isCurrentDailyCatch(candidate: Pick<HomepageCatch, "id"> | null, requestedCatchId: string | null): boolean {
  return candidate !== null && (requestedCatchId === null || requestedCatchId === candidate.id);
}

const uncertaintyTopics: Array<{ key: string; label: string; tokens: string[] }> = [
  { key: "permit", label: "Vergunningen", tokens: ["permit", "vergunning"] },
  { key: "asbestos", label: "Asbest", tokens: ["asbestos", "asbest"] },
  { key: "foundation", label: "Fundering", tokens: ["foundation", "fundering"] },
  { key: "saleability", label: "Verkoopbaarheid locatie", tokens: ["saleability", "location", "locatie", "verkoopbaarheid"] },
  { key: "parking", label: "Parkeernorm", tokens: ["parking", "parkeren", "parkeernorm"] },
  { key: "fire", label: "Brandveiligheid", tokens: ["fire", "brand"] },
  { key: "energy_subsidy", label: "Energie / subsidie", tokens: ["energy", "subsidy", "energie", "subsidie"] },
  { key: "timeline", label: "Planning", tokens: ["timeline", "planning", "tijdlijn"] },
];

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function roundEuro(value: number): number {
  return Math.round(value / 100) * 100;
}

function parseInput(raw: string): number | null {
  if (raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function validHttpsSource(candidate: HomepageCatch, sourceUrl: string | null | undefined): string | null {
  if (!sourceUrl || sourceUrl.trim() !== candidate.sourceUrl?.trim()) return null;
  try {
    const parsed = new URL(sourceUrl);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password ? parsed.href : null;
  } catch {
    return null;
  }
}

function citedEvidence(candidate: HomepageCatch, tokens: string[]) {
  for (const [key, evidence] of Object.entries(candidate.featureEvidence ?? {})) {
    const normalized = key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase();
    if (!tokens.some((token) => normalized.includes(token))) continue;
    const sourceUrl = validHttpsSource(candidate, evidence.sourceUrl);
    if (!sourceUrl || !evidence.value.trim() || !evidence.citationExcerpt.trim()) continue;
    return { value: evidence.value.trim(), sourceUrl, citationExcerpt: evidence.citationExcerpt.trim() };
  }
  return null;
}

function buildUncertainties(candidate: HomepageCatch, timelineLow: number | null, timelineHigh: number | null): PremiumUncertainty[] {
  return uncertaintyTopics.map((topic) => {
    if (topic.key === "timeline" && timelineLow !== null && timelineHigh !== null && timelineLow <= timelineHigh) {
      return {
        key: topic.key,
        label: topic.label,
        state: "assumption",
        value: `${timelineLow}–${timelineHigh} maanden · ingevoerde aanname, niet geverifieerd`,
        sourceUrl: null,
        citationExcerpt: null,
        points: 0,
      };
    }
    const evidence = citedEvidence(candidate, topic.tokens);
    if (evidence) {
      return { key: topic.key, label: topic.label, state: "cited", ...evidence, points: 0 };
    }
    return {
      key: topic.key,
      label: topic.label,
      state: "unknown",
      value: null,
      sourceUrl: null,
      citationExcerpt: null,
      points: 0,
    };
  });
}

function validatePair(
  inputs: PremiumInputs,
  lowKey: keyof PremiumInputs,
  highKey: keyof PremiumInputs,
  label: string,
  min: number,
  max: number,
  errors: string[],
): [number | null, number | null] {
  const low = parseInput(inputs[lowKey]);
  const high = parseInput(inputs[highKey]);
  if (low === null && high === null) return [null, null];
  if (low === null || high === null) {
    errors.push(`Vul voor ${label} zowel de lage als hoge grens in, of laat beide leeg.`);
    return [null, null];
  }
  if (low < min || high > max) {
    errors.push(`${label} moet tussen ${min} en ${max} liggen.`);
    return [null, null];
  }
  if (low > high) {
    errors.push(`De lage grens voor ${label} mag niet hoger zijn dan de hoge grens.`);
    return [null, null];
  }
  return [low, high];
}

function monthlyPayment(principal: number, annualInterestPct: number, termYears: number): number {
  const numberOfPayments = Math.max(1, Math.round(termYears * 12));
  const monthlyRate = annualInterestPct / 100 / 12;
  if (monthlyRate === 0) return principal / numberOfPayments;
  const growth = (1 + monthlyRate) ** numberOfPayments;
  return principal * (monthlyRate * growth) / (growth - 1);
}

function interestPaidDuring(principal: number, annualInterestPct: number, termYears: number, months: number): number {
  const numberOfPayments = Math.max(1, Math.round(termYears * 12));
  const monthCount = Math.min(Math.max(0, Math.round(months)), numberOfPayments);
  const payment = monthlyPayment(principal, annualInterestPct, termYears);
  const monthlyRate = annualInterestPct / 100 / 12;
  let balance = principal;
  let totalInterest = 0;
  for (let month = 0; month < monthCount; month += 1) {
    const interest = balance * monthlyRate;
    totalInterest += interest;
    balance = Math.max(0, balance + interest - payment);
  }
  return totalInterest;
}

function splitUsableArea(usableAreaSqm: number, apartmentCount: 1 | 2 | 3): number[] {
  const totalTenths = Math.max(0, Math.round(usableAreaSqm * 10));
  const baseTenths = Math.floor(totalTenths / apartmentCount);
  const remainderTenths = totalTenths - baseTenths * apartmentCount;
  return Array.from({ length: apartmentCount }, (_, index) => (baseTenths + (index < remainderTenths ? 1 : 0)) / 10);
}

function createEmptyVariant(apartmentCount: 1 | 2 | 3): PremiumVariantResult {
  return {
    id: `apartments-${apartmentCount}`,
    title: `${apartmentCount} ${apartmentCount === 1 ? "appartement" : "appartementen"}`,
    apartmentCount,
    apartmentAreaSqm: null,
    apartmentAreasSqm: null,
    usableAreaSqm: null,
    renovationCostPerApartmentLow: null,
    renovationCostPerApartmentHigh: null,
    renovationCostLow: null,
    renovationCostHigh: null,
    projectCostLow: null,
    projectCostHigh: null,
    financingShareLow: null,
    financingShareHigh: null,
    loanAmountLow: null,
    loanAmountHigh: null,
    monthlyPaymentLow: null,
    monthlyPaymentHigh: null,
    financingInterestLow: null,
    financingInterestHigh: null,
    exitPricePerSqmLow: null,
    exitPricePerSqmHigh: null,
    grossExitLow: null,
    grossExitHigh: null,
    netExitLow: null,
    netExitHigh: null,
    marginLow: null,
    marginHigh: null,
    timelineLowMonths: null,
    timelineHighMonths: null,
    status: "Onvolledig — onbekende oppervlakte of ontbrekende aannames",
  };
}

export function analyzePremiumCatch(candidate: HomepageCatch, inputs: PremiumInputs): PremiumAnalysisResult {
  const errors: string[] = [];
  const [renovationLow, renovationHigh] = validatePair(
    inputs, "renovationLowPerSqm", "renovationHighPerSqm", "renovatiekosten per m²", 0, 100_000, errors,
  );
  const [financeShareLow, financeShareHigh] = validatePair(
    inputs, "financeShareLowPct", "financeShareHighPct", "financieringsaandeel", 0, 100, errors,
  );
  const [interestLow, interestHigh] = validatePair(
    inputs, "interestLowPct", "interestHighPct", "rente", 0, 100, errors,
  );
  const [exitLow, exitHigh] = validatePair(
    inputs, "exitPriceLowPerSqm", "exitPriceHighPerSqm", "exit-verkoopprijs per m²", 0, 10_000_000, errors,
  );
  const [saleCostLow, saleCostHigh] = validatePair(
    inputs, "saleCostLowPct", "saleCostHighPct", "verkoopkosten", 0, 100, errors,
  );
  const [timelineLow, timelineHigh] = validatePair(
    inputs, "timelineLowMonths", "timelineHighMonths", "doorlooptijd in maanden", 1, 600, errors,
  );
  const termYearsValue = parseInput(inputs.termYears);
  const termYears = termYearsValue !== null && termYearsValue >= 1 && termYearsValue <= 50 ? termYearsValue : null;
  if (termYearsValue !== null && termYears === null) errors.push("Financieringslooptijd moet tussen 1 en 50 jaar liggen.");

  const askingPrice = candidate.askingPrice != null && Number.isFinite(candidate.askingPrice) && candidate.askingPrice >= 0
    ? candidate.askingPrice
    : null;
  const totalArea = candidate.floorAreaSqm != null && Number.isFinite(candidate.floorAreaSqm) && candidate.floorAreaSqm > 0
    ? candidate.floorAreaSqm
    : null;
  const usableArea = totalArea === null ? null : round1(totalArea * (1 - COMMON_AREA_PERCENT / 100));

  const variants = ([1, 2, 3] as const).map((apartmentCount): PremiumVariantResult => {
    const result = createEmptyVariant(apartmentCount);
    if (usableArea === null) return result;
    const apartmentAreas = splitUsableArea(usableArea, apartmentCount);
    const apartmentAreaSqm = round1(usableArea / apartmentCount);
    const renovationCostPerApartmentLow = apartmentAreaSqm !== null && renovationLow !== null
      ? roundEuro(apartmentAreaSqm * renovationLow)
      : null;
    const renovationCostPerApartmentHigh = apartmentAreaSqm !== null && renovationHigh !== null
      ? roundEuro(apartmentAreaSqm * renovationHigh)
      : null;
    const renovationCostLow = usableArea !== null && renovationLow !== null ? roundEuro(usableArea * renovationLow) : null;
    const renovationCostHigh = usableArea !== null && renovationHigh !== null ? roundEuro(usableArea * renovationHigh) : null;
    const projectCostLow = askingPrice !== null && renovationCostLow !== null ? roundEuro(askingPrice + renovationCostLow) : null;
    const projectCostHigh = askingPrice !== null && renovationCostHigh !== null ? roundEuro(askingPrice + renovationCostHigh) : null;
    const loanAmountLow = projectCostLow !== null && financeShareLow !== null
      ? roundEuro(projectCostLow * financeShareLow / 100)
      : null;
    const loanAmountHigh = projectCostHigh !== null && financeShareHigh !== null
      ? roundEuro(projectCostHigh * financeShareHigh / 100)
      : null;
    const monthlyPaymentLow = loanAmountLow !== null && interestLow !== null && termYears !== null
      ? roundEuro(monthlyPayment(loanAmountLow, interestLow, termYears))
      : null;
    const monthlyPaymentHigh = loanAmountHigh !== null && interestHigh !== null && termYears !== null
      ? roundEuro(monthlyPayment(loanAmountHigh, interestHigh, termYears))
      : null;
    const financingInterestLow = loanAmountLow !== null && interestLow !== null && termYears !== null && timelineLow !== null
      ? roundEuro(interestPaidDuring(loanAmountLow, interestLow, termYears, timelineLow))
      : null;
    const financingInterestHigh = loanAmountHigh !== null && interestHigh !== null && termYears !== null && timelineHigh !== null
      ? roundEuro(interestPaidDuring(loanAmountHigh, interestHigh, termYears, timelineHigh))
      : null;
    const grossExitLow = usableArea !== null && exitLow !== null ? roundEuro(usableArea * exitLow) : null;
    const grossExitHigh = usableArea !== null && exitHigh !== null ? roundEuro(usableArea * exitHigh) : null;
    const netExitLow = grossExitLow !== null && saleCostHigh !== null
      ? roundEuro(grossExitLow * (1 - saleCostHigh / 100))
      : null;
    const netExitHigh = grossExitHigh !== null && saleCostLow !== null
      ? roundEuro(grossExitHigh * (1 - saleCostLow / 100))
      : null;
    const marginLow = netExitLow !== null && projectCostHigh !== null && financingInterestHigh !== null
      ? roundEuro(netExitLow - projectCostHigh - financingInterestHigh)
      : null;
    const marginHigh = netExitHigh !== null && projectCostLow !== null && financingInterestLow !== null
      ? roundEuro(netExitHigh - projectCostLow - financingInterestLow)
      : null;
    const fullyCalculated = marginLow !== null && marginHigh !== null && monthlyPaymentLow !== null && monthlyPaymentHigh !== null;

    return {
      id: result.id,
      title: result.title,
      apartmentCount,
      apartmentAreaSqm,
      apartmentAreasSqm: apartmentAreas,
      usableAreaSqm: usableArea,
      renovationCostPerApartmentLow,
      renovationCostPerApartmentHigh,
      renovationCostLow,
      renovationCostHigh,
      projectCostLow,
      projectCostHigh,
      financingShareLow: financeShareLow,
      financingShareHigh: financeShareHigh,
      loanAmountLow,
      loanAmountHigh,
      monthlyPaymentLow,
      monthlyPaymentHigh,
      financingInterestLow,
      financingInterestHigh,
      exitPricePerSqmLow: exitLow,
      exitPricePerSqmHigh: exitHigh,
      grossExitLow,
      grossExitHigh,
      netExitLow,
      netExitHigh,
      marginLow,
      marginHigh,
      timelineLowMonths: timelineLow,
      timelineHighMonths: timelineHigh,
      status: fullyCalculated ? "Bandbreedte berekend · aannames niet geverifieerd" : "Onvolledig — onbekende invoer blijft onbekend",
    };
  });

  const uncertainties = buildUncertainties(candidate, timelineLow, timelineHigh);
  const missingFacts = [
    askingPrice === null ? "vraagprijs" : null,
    totalArea === null ? "vloeroppervlakte" : null,
  ].filter((value): value is string => value !== null);
  const summary = [
    `Rekenaanname: ${COMMON_AREA_PERCENT}% algemene ruimte; financiering gebruikt een annuïtaire maandlast en rente-uitgave binnen de ingevoerde termijnband.`,
    "Verkoopbaarheid, vergunningen, parkeren, brandveiligheid, fundering, asbest, subsidies, belastingen en transactiekosten zijn niet door deze tool geverifieerd.",
    missingFacts.length ? `Ontbrekende Catch-feiten: ${missingFacts.join(", ")}.` : "",
    errors.length ? `${errors.length} invoercontrole(s) vragen aandacht.` : "",
  ].filter(Boolean).join(" ");

  return {
    variants,
    uncertainties,
    errors,
    summary,
    commonAreaPercent: COMMON_AREA_PERCENT,
    disclaimer: PREMIUM_PROJECT_LEADER_DISCLAIMER,
  };
}
