import type { Property } from "@workspace/api-zod";
import { MIN_GROSS_BAR } from "@workspace/investment-policy";
import type { DealRecord } from "./enterprise-modules";
import { calculateEnergyBrain } from "./energy-brain";

type RealEstateReportProperty = Pick<
  Property,
  | "propertyId"
  | "naam"
  | "adres"
  | "postcode"
  | "plaats"
  | "bouwjaar"
  | "woonoppervlak"
  | "energielabel"
  | "huurprijs"
  | "marktwaarde"
>;

const policyBasis =
  "Bruto BAR = jaarhuur / totale investering (aankoopprijs + aankoopkosten + renovatie excl. kit + warmtepomp + PV).";

export function selectCurrentPropertyDeal(
  deals: readonly DealRecord[],
  property: Pick<RealEstateReportProperty, "propertyId"> & { ownerId: string },
): DealRecord | undefined {
  return deals
    .filter((deal) =>
      deal.propertyId === property.propertyId && deal.ownerId === property.ownerId
    )
    .slice()
    .sort((left, right) => {
      const leftUpdatedAt = Date.parse(left.updatedAt);
      const rightUpdatedAt = Date.parse(right.updatedAt);
      return (Number.isFinite(rightUpdatedAt) ? rightUpdatedAt : 0) -
        (Number.isFinite(leftUpdatedAt) ? leftUpdatedAt : 0) ||
        left.dealId.localeCompare(right.dealId);
    })[0];
}

function investmentPolicy(deal?: DealRecord) {
  const assessment = deal?.score.assessment;
  if (!assessment) {
    return {
      status: "HERBEOORDELING NODIG" as const,
      eligible: false,
      gross_bar_percent: null,
      post_rent_review_gross_bar_percent: null,
      minimum_gross_bar_percent: MIN_GROSS_BAR,
      total_investment_eur: null,
      basis: policyBasis,
      reasons: [
        "Geen actuele deal met aankoop-, renovatie-, installatie- en regioaannames gevonden; herbeoordeling nodig.",
      ],
      circle: null,
      region_verification: null,
      policy_version: null,
      source_deal_id: null,
    };
  }

  const needsReassessment =
    assessment.totalInvestment === null ||
    assessment.circle === null ||
    assessment.rentReview.missing.length > 0 ||
    assessment.reasons.some((reason) =>
      /ontbreken|opnieuw toetsen|Neem een 5 kW/i.test(reason),
    );
  return {
    status: assessment.eligible
      ? "GO" as const
      : needsReassessment
        ? "HERBEOORDELING NODIG" as const
        : "NO-GO" as const,
    eligible: assessment.eligible,
    gross_bar_percent: assessment.grossYieldPercent,
    post_rent_review_gross_bar_percent: assessment.rentReview.grossBar,
    minimum_gross_bar_percent: MIN_GROSS_BAR,
    total_investment_eur: assessment.totalInvestment,
    basis: policyBasis,
    reasons: [...assessment.reasons, ...assessment.rentReview.missing],
    circle: assessment.circle,
    region_verification: assessment.regionVerification,
    policy_version: assessment.version,
    source_deal_id: deal.dealId,
  };
}

export function generateRealEstateReport(
  property: RealEstateReportProperty,
  deal?: DealRecord,
) {
  const energy = calculateEnergyBrain(
    property.energielabel,
    property.bouwjaar,
    property.woonoppervlak,
  );
  const hasProfitabilityInputs =
    typeof property.huurprijs === "number" &&
    Number.isFinite(property.huurprijs) &&
    property.huurprijs >= 0 &&
    typeof property.marktwaarde === "number" &&
    Number.isFinite(property.marktwaarde) &&
    property.marktwaarde > 0;
  const rentCents = hasProfitabilityInputs
    ? BigInt(Math.round(property.huurprijs! * 100))
    : null;
  const marketValueCents = hasProfitabilityInputs
    ? BigInt(Math.round(property.marktwaarde! * 100))
    : null;
  const grossYieldNumerator = rentCents === null ? null : rentCents * 1200n;
  const grossYield = grossYieldNumerator === null || marketValueCents === null
    ? null
    : Math.round(Number(grossYieldNumerator) / Number(marketValueCents) * 100) / 100;
  const classification = grossYieldNumerator === null || marketValueCents === null
    ? "Onvoldoende gegevens"
    : grossYieldNumerator < marketValueCents * 4n
      ? "Laag"
      : grossYieldNumerator <= marketValueCents * 7n
        ? "Gemiddeld"
        : "Sterk";
  const recommendation = energy.energy_score < 70
    ? "Verduurzaming aanbevolen"
    : energy.energy_score <= 90
      ? "Optimalisatie aanbevolen"
      : "Hoogwaardig vastgoedprofiel";

  return {
    property: {
      property_id: property.propertyId,
      name: property.naam ?? null,
      address: property.adres,
      postcode: property.postcode ?? null,
      city: property.plaats ?? null,
      construction_year: property.bouwjaar,
      living_area_m2: property.woonoppervlak,
      energy_label: property.energielabel,
      monthly_rent_eur: property.huurprijs ?? null,
      market_value_eur: property.marktwaarde ?? null,
    },
    energy_brain: {
      score: energy.energy_score,
      recommended_measure: energy.recommended_measure,
      estimated_investment_eur: energy.estimated_investment,
      estimated_annual_saving_eur: energy.estimated_annual_saving,
      payback_years: energy.payback_years,
      indicative: true as const,
    },
    profitability: {
      gross_yield_percent: grossYield,
      classification,
      basis: "Jaarhuur / opgegeven marktwaarde",
      note: grossYield === null
        ? "Vul een geldige huurprijs en marktwaarde in om dit percentage te berekenen."
        : "Dit is rendement op marktwaarde. Het is niet de BAR op totale investering uit de RealEstateX-beleidscontrole.",
    },
    investment_policy: investmentPolicy(deal),
    recommendation,
    disclaimer: "Dit rapport is een indicatieve momentopname en geen taxatie, energieprestatieberekening, installatieadvies of formele investeringsgoedkeuring. Het marktrendement en de afzonderlijke RealEstateX-beleidstoets gebruiken verschillende grondslagen.",
    generated_at: new Date().toISOString(),
  };
}
