import {
  createDefaultGoldenProfile,
  rankGoldenCatches,
  type GoldenCatchRecord,
  type GoldenWishProfile,
  type RankedGoldenCatch,
} from "./catch-golden";

export type CatchArchiveRecord = Pick<GoldenCatchRecord, "id" | "title" | "isActive" | "publishedAt">;

export function isValidCatchSourceInput(sourceLabel: string, sourceUrl: string): boolean {
  if (!sourceLabel.trim()) return false;
  try {
    const parsed = new URL(sourceUrl.trim());
    return parsed.protocol === "https:" && Boolean(parsed.hostname) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function getAmsterdamDayKey(value: Date | string = new Date()): string {
  const date = value instanceof Date ? value : new Date(value);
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
  const parsed = Date.parse(`${day}T00:00:00.000Z`);
  if (!Number.isFinite(parsed)) return 0;
  const dayNumber = Math.floor(parsed / 86_400_000);
  return ((dayNumber % count) + count) % count;
}

export function getDailyCatchSelection<T extends GoldenCatchRecord>(
  catches: readonly T[],
  day: string,
  profile: GoldenWishProfile = createDefaultGoldenProfile(),
  dailyLimit = 3,
): RankedGoldenCatch<T>[] {
  const ranked = rankGoldenCatches(catches, profile);
  if (ranked.length < 2) return ranked.slice(0, Math.max(0, dailyLimit));
  const offset = dailyOffset(day, ranked.length);
  return [...ranked.slice(offset), ...ranked.slice(0, offset)]
    .slice(0, Math.max(0, dailyLimit));
}

export function groupCatchArchiveByDay<T extends CatchArchiveRecord>(
  catches: readonly T[],
): Array<{ day: string; items: T[] }> {
  const groups = new Map<string, T[]>();
  for (const item of catches) {
    if (item.isActive || !item.publishedAt) continue;
    const day = getAmsterdamDayKey(item.publishedAt);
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
  acquisitionCosts: number | null;
  unitCount: 2 | 3;
  renovationPerUnit: number | null;
  heatPumpInstalledCost: number | null;
  pvInstalledCost: number | null;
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
  if (!validNonNegative(input.acquisitionCosts)) missingInvestmentInputs.push("aankoopkosten");
  if (!validNonNegative(input.renovationPerUnit)) missingInvestmentInputs.push("verbouwkosten per eenheid");
  if (!validNonNegative(input.heatPumpInstalledCost)) missingInvestmentInputs.push("geïnstalleerde warmtepomp");
  if (!validNonNegative(input.pvInstalledCost)) missingInvestmentInputs.push("geïnstalleerde PV");
  if (!Number.isInteger(input.ownerUseUnits) || input.ownerUseUnits < 0 || input.ownerUseUnits > input.unitCount) {
    missingInvestmentInputs.push("aantal eenheden eigen gebruik");
  }
  const totalInvestment = missingInvestmentInputs.length === 0
    ? input.purchasePrice! + input.acquisitionCosts! + input.renovationPerUnit! * input.unitCount +
      input.heatPumpInstalledCost! + input.pvInstalledCost!
    : null;
  const ownerUseValid = Number.isInteger(input.ownerUseUnits) && input.ownerUseUnits >= 0 && input.ownerUseUnits <= input.unitCount;
  const remainderUnits = ownerUseValid ? input.unitCount - input.ownerUseUnits : 0;
  const rentedUnits = remainderUnits;
  const saleUnits = remainderUnits;
  const annualGrossRent = ownerUseValid && validNonNegative(input.monthlyRentPerUnit)
    ? input.monthlyRentPerUnit * rentedUnits * 12
    : null;
  const grossBarPercent = totalInvestment !== null && totalInvestment > 0 && annualGrossRent !== null
    ? (annualGrossRent / totalInvestment) * 100
    : null;
  const paybackYears = totalInvestment !== null && annualGrossRent !== null && annualGrossRent > 0
    ? totalInvestment / annualGrossRent
    : null;
  const saleProceeds = ownerUseValid && validNonNegative(input.salePricePerUnit)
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

