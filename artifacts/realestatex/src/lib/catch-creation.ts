import {
  createDefaultGoldenProfile,
  rankGoldenCatches,
  type GoldenCatchRecord,
  type GoldenWishProfile,
  type RankedGoldenCatch,
} from "./catch-golden";

export type CatchArchiveRecord = Pick<GoldenCatchRecord, "id" | "title" | "isActive" | "publishedAt">;

function amsterdamDay(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "datum-onbekend";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Amsterdam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function dailyOffset(day: string, count: number): number {
  if (count <= 1) return 0;
  let hash = 0;
  for (const character of day) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return hash % count;
}

export function getDailyCatchSelection<T extends GoldenCatchRecord>(
  catches: readonly T[],
  day: string,
  profile: GoldenWishProfile = createDefaultGoldenProfile(),
): RankedGoldenCatch<T>[] {
  const ranked = rankGoldenCatches(catches, profile);
  if (ranked.length < 2) return ranked;
  const offset = dailyOffset(day, ranked.length);
  return [...ranked.slice(offset), ...ranked.slice(0, offset)];
}

export function groupCatchArchiveByDay<T extends CatchArchiveRecord>(
  catches: readonly T[],
): Array<{ day: string; items: T[] }> {
  const groups = new Map<string, T[]>();
  for (const item of catches) {
    if (item.isActive || !item.publishedAt) continue;
    const day = amsterdamDay(item.publishedAt);
    const current = groups.get(day) ?? [];
    current.push(item);
    groups.set(day, current);
  }
  return [...groups.entries()]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([day, items]) => ({ day, items }));
}

export interface CatchSplitScenarioInput {
  purchasePrice: number | null;
  unitCount: 2 | 3;
  renovationPerUnit: number | null;
  ownerUseUnits: number;
  monthlyRentPerUnit: number | null;
  salePricePerUnit: number | null;
}

export interface CatchSplitScenarioResult {
  missingInvestmentInputs: string[];
  totalInvestment: number | null;
  rentedUnits: number;
  saleUnits: number;
  annualGrossRent: number | null;
  grossBarPercent: number | null;
  paybackYears: number | null;
  saleProceeds: number | null;
  saleReturnPercent: number | null;
  permitCheckRequired: true;
  wwsCheckRequired: true;
}

function validNonNegative(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && value >= 0;
}

export function calculateCatchSplitScenario(input: CatchSplitScenarioInput): CatchSplitScenarioResult {
  const missingInvestmentInputs: string[] = [];
  if (!validNonNegative(input.purchasePrice)) missingInvestmentInputs.push("aankoopprijs");
  if (!validNonNegative(input.renovationPerUnit)) missingInvestmentInputs.push("verbouwkosten per eenheid");
  if (!Number.isInteger(input.ownerUseUnits) || input.ownerUseUnits < 0 || input.ownerUseUnits > input.unitCount) {
    missingInvestmentInputs.push("aantal eenheden eigen gebruik");
  }
  const totalInvestment = missingInvestmentInputs.length === 0
    ? input.purchasePrice! + input.renovationPerUnit! * input.unitCount
    : null;
  const rentedUnits = input.monthlyRentPerUnit === null ? 0 : input.unitCount - input.ownerUseUnits;
  const saleUnits = input.salePricePerUnit === null ? 0 : input.unitCount - input.ownerUseUnits;
  const annualGrossRent = validNonNegative(input.monthlyRentPerUnit)
    ? input.monthlyRentPerUnit * rentedUnits * 12
    : null;
  const grossBarPercent = totalInvestment !== null && totalInvestment > 0 && annualGrossRent !== null
    ? (annualGrossRent / totalInvestment) * 100
    : null;
  const paybackYears = totalInvestment !== null && annualGrossRent !== null && annualGrossRent > 0
    ? totalInvestment / annualGrossRent
    : null;
  const saleProceeds = validNonNegative(input.salePricePerUnit)
    ? input.salePricePerUnit * saleUnits
    : null;
  const saleReturnPercent = totalInvestment !== null && totalInvestment > 0 && saleProceeds !== null
    ? ((saleProceeds - totalInvestment) / totalInvestment) * 100
    : null;

  return {
    missingInvestmentInputs,
    totalInvestment,
    rentedUnits,
    saleUnits,
    annualGrossRent,
    grossBarPercent,
    paybackYears,
    saleProceeds,
    saleReturnPercent,
    permitCheckRequired: true,
    wwsCheckRequired: true,
  };
}

