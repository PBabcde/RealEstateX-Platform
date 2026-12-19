import { reviewRent, type RentInput, type RentChange, type VerifyProof } from './rent-review.ts';
export type { RentChange, RentContractHistory, VerifyProof } from './rent-review.ts';
import { verifyRegion } from "./geography.ts";
export * from "./geography.ts";
export const MIN_GROSS_BAR = 7.5;
export const BASELINE_HEAT_PUMP_KW = 5;
export const BASELINE_HEAT_PUMP_COST = 9000; // Indicative installed cost, not a supplier quote.
export const POLICY_VERSION = "gross-bar-5kw-three-circles-geo-wws-v3";

/** Costs exclude one another. Subsidies, future value and savings never reduce the BAR denominator. */
export interface InvestmentAssumptions {
  acquisitionCosts: number;
  heatPumpCosts: number;
  pvCosts: number;
  heatPumpKw: number;
  glassGlassPv: boolean;
  vacancyPercent: number;
  annualOperatingCosts: number;
  radiusKm: number;
  rentContractSigned?: string;
  rentStart?: string;
  rentFirstOccupancy?: string;
  rentInitialAmount?: number;
  rentAssessmentDate?: string;
  rentChanges?: RentChange[];
  rentCertificate?: string;
}

export function calculateReturns(input: {
  purchasePrice: number; acquisitionCosts: number; renovationCosts: number;
  heatPumpCosts: number; pvCosts: number; monthlyRent: number;
  vacancyPercent: number; annualOperatingCosts: number;
}) {
  if (Object.values(input).some(value => !Number.isFinite(value) || value < 0) ||
      input.purchasePrice <= 0 || input.vacancyPercent > 100) {
    throw new Error("Ongeldige bedragen of leegstand voor de rendementsberekening.");
  }
  const kitInvestment = input.heatPumpCosts + input.pvCosts;
  const totalInvestment = input.purchasePrice + input.acquisitionCosts + input.renovationCosts + kitInvestment;
  const grossAnnualRent = input.monthlyRent * 12;
  const vacancyLoss = grossAnnualRent * input.vacancyPercent / 100;
  const effectiveAnnualRent = grossAnnualRent - vacancyLoss;
  const netAnnualRent = effectiveAnnualRent - input.annualOperatingCosts;
  const grossYieldPercent = grossAnnualRent / totalInvestment * 100;
  const netYieldPercent = netAnnualRent / totalInvestment * 100;
  const requiredMonthlyRent = Math.ceil(totalInvestment * MIN_GROSS_BAR / 100 / 12 * 100) / 100;
  const result = { kitInvestment, totalInvestment, grossAnnualRent, vacancyLoss, effectiveAnnualRent,
    netAnnualRent, grossYieldPercent, netYieldPercent, requiredMonthlyRent };
  if (Object.values(result).some(value => !Number.isFinite(value))) throw new Error("De invoer is te groot om veilig te berekenen.");
  return { ...result, yieldEligible: grossAnnualRent >= totalInvestment * MIN_GROSS_BAR / 100 };
}

export function assessInvestment(base: RentInput & { askingPrice: number; renovationCost: number; monthlyRent: number },
  assumptions?: InvestmentAssumptions, verify?: VerifyProof) {
  const reasons: string[] = [];
  let returns: ReturnType<typeof calculateReturns> | null = null;
  const { circle, detail } = verifyRegion({address: base.address, evidence: base.evidence, radiusKm: assumptions?.radiusKm});
  if (!assumptions) reasons.push("Investeringskosten, installatiebaseline en adrescontrole ontbreken; opnieuw toetsen.");
  else {
    try {
      returns = calculateReturns({ purchasePrice: base.askingPrice, renovationCosts: base.renovationCost,
        monthlyRent: base.monthlyRent, acquisitionCosts: assumptions.acquisitionCosts,
        heatPumpCosts: assumptions.heatPumpCosts, pvCosts: assumptions.pvCosts,
        vacancyPercent: assumptions.vacancyPercent, annualOperatingCosts: assumptions.annualOperatingCosts });
    } catch (error) { reasons.push((error as Error).message); }
    if (assumptions.heatPumpKw !== BASELINE_HEAT_PUMP_KW || assumptions.glassGlassPv !== true ||
        !(assumptions.heatPumpCosts > 0) || !(assumptions.pvCosts > 0)) {
      reasons.push("Neem een 5 kW-warmtepomp en glas-op-glas-PV op, met afzonderlijke positieve kosten.");
    }
    if (circle === null) reasons.push("Geen geldige cirkel: Gorinchem 50–60 km, Gooi/Randstad-transitiezone of Vlaanderen.");
    if (returns && !returns.yieldEligible) reasons.push("Bruto BAR ligt onder 7,5%.");
  }
  const review = reviewRent(base, circle, assumptions?.rentAssessmentDate, assumptions?.rentCertificate, verify, {
    signedDate: assumptions?.rentContractSigned,
    startDate: assumptions?.rentStart,
    firstOccupancyDate: assumptions?.rentFirstOccupancy,
    initialRent: assumptions?.rentInitialAmount,
    changes: assumptions?.rentChanges,
  });
  const annual = review.assessedRent === null ? null : review.assessedRent * 12;
  const grossBar = returns && annual !== null ? annual / returns.totalInvestment * 100 : null;
  const barPassed = returns && annual !== null ? annual >= returns.totalInvestment * MIN_GROSS_BAR / 100 : null;
  if (circle !== 3 && annual === null) reasons.push("WWS en huurregime niet vastgesteld.");
  if (review.status === 'Boven maximum') reasons.push('Ingevoerde kale huur overschrijdt het WWS-maximum. Pas de huur aan.');
  if (barPassed === false) reasons.push('Bruto BAR na huurtoets ligt onder 7,5%.');
  return { rentReview: { ...review, grossBar, barPassed }, version: POLICY_VERSION, eligible: reasons.length === 0, reasons, circle,
    totalInvestment: returns?.totalInvestment ?? null,
    grossYieldPercent: returns?.grossYieldPercent ?? null,
    netYieldPercent: returns?.netYieldPercent ?? null,
    baselineHeatPumpKw: BASELINE_HEAT_PUMP_KW,
    regionVerification: detail };
}
