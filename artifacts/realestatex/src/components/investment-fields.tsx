import { PropertyAddressCheck } from "./address-check";
import type { InvestmentAssumptions, InvestmentAssessment } from "@workspace/api-client-react";
import { ADDRESS_EVIDENCE_VALIDITY_DAYS, BASELINE_HEAT_PUMP_KW } from "@workspace/investment-policy";

export const emptyInvestmentAssumptions = (): InvestmentAssumptions => ({
  acquisitionCosts: 0, heatPumpCosts: 0, pvCosts: 0, heatPumpKw: BASELINE_HEAT_PUMP_KW,
  glassGlassPv: true, vacancyPercent: 0, annualOperatingCosts: 0,
  radiusKm: 60,
});

/** Extra fields inside existing deal/scenario forms, not a new screen. */
export function InvestmentFields({ value, onChange, address = "" }: {
  address?: string;
  value?: InvestmentAssumptions;
  onChange: (value: InvestmentAssumptions) => void;
}) {
  const current = value ?? emptyInvestmentAssumptions();
  const change = (patch: Partial<InvestmentAssumptions>) => onChange({ ...current, ...patch });
  const fields = [
    ["acquisitionCosts", "Aankoopkosten (€)", 0],
    ["heatPumpCosts", "5 kW-warmtepomp, geïnstalleerd (€)", 0.01],
    ["pvCosts", "Glas-op-glas-PV, geïnstalleerd (€)", 0.01],
    ["vacancyPercent", "Leegstand (%)", 0],
    ["annualOperatingCosts", "Exploitatiekosten per jaar (€)", 0],
  ] as const;
  return <fieldset className="my-4 space-y-3 rounded-xl border border-border p-4">
    <legend className="px-1 text-xs font-bold">Gezamenlijke investeringstoets</legend>
    <p className="text-xs text-muted-foreground">Bruto BAR ≥ 7,5%. Grondslag: aankoop + aankoopkosten + renovatie exclusief kit + warmtepomp + PV. Geen aftrek van subsidies. Controleer ook de standaardwaarden van 0.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map(([key, label, min]) => <label key={key} className="text-xs font-semibold">{label}
        <input required type="number" step="0.01" min={min} max={key === "vacancyPercent" ? 100 : undefined}
          value={current[key]} onChange={event => change({ [key]: Number(event.target.value) })}
          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" data-testid={`investment-${key}`} />
      </label>)}
        <label className="text-xs font-semibold">Straal Gorinchem (50–60 km)<input required type="number" min="50" max="60" step="0.01" value={current.radiusKm} onChange={event => change({ radiusKm: Number(event.target.value) })} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" /></label>
      <label className="text-xs font-semibold">Warmtepompbaseline (kW)<input required type="number" min="5" max="5" value={current.heatPumpKw} onChange={event => change({ heatPumpKw: Number(event.target.value) })} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" /></label>
    </div>
    <PropertyAddressCheck key={address} address={address} radiusKm={current.radiusKm} />
    <label className="flex gap-2 text-xs"><input type="checkbox" checked={current.glassGlassPv} onChange={event => change({ glassGlassPv: event.target.checked })} /> Glas-op-glas-zonnepanelen opgenomen in de afzonderlijke PV-kosten.</label>
    <details className="space-y-2 border-t pt-3 text-xs" open={Boolean(current.rentCertificate || current.rentStart)}>
      <summary className="cursor-pointer font-semibold">Nederland · WWS en kale aanvangshuur</summary>
      <p>Alleen nieuwe contracten in 2026 of 2027 voor zelfstandige woningen zonder opslagen of uitzonderingen. Vlaanderen valt hierbuiten.</p>
      <label className="block font-semibold">Ingangsdatum (peildatum)
        <input type="date" className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2" value={current.rentStart ?? ''} onChange={e => change({rentStart:e.target.value})} />
      </label>
      <label className="block font-semibold">Ondertekende rapportcode van de WWS-beoordelaar
        <textarea rows={2} maxLength={4096} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 font-normal" value={current.rentCertificate ?? ''} onChange={e => change({rentCertificate:e.target.value.trim()})} />
      </label>
      <p>Laat de beoordelaar de <a className="underline" target="_blank" rel="noreferrer" href="https://www.huurcommissie.nl/support/huurprijscheck">Huurprijscheck</a> controleren. Handmatige punten en een losse pdf volstaan niet. Zonder bewijs kun je opslaan, maar niet doorgaan.</p>
    </details>
    <p className="text-xs text-muted-foreground">De 5 kW-baseline vervangt geen dimensionering door een installateur. Deze toets is geen WWS- of juridische goedkeuring.</p>
  </fieldset>;
}

export function InvestmentResult({ assessment }: { assessment?: InvestmentAssessment }) {
  if (!assessment) return <p className="text-xs text-amber-800">Investeringstoets ontbreekt; vul de aannames aan.</p>;
  const rent = assessment.rentReview;
  const money = (n:number) => n.toLocaleString("nl-NL", {style:"currency",currency:"EUR"});
  const percent = (value: number | null) => value === null ? "Onbekend" : `${value.toLocaleString("nl-NL", {maximumFractionDigits: 2})}%`;
  return <div className="my-3 rounded-xl border border-border p-3 text-xs" data-testid="investment-result">
    <p className="font-bold">{assessment.eligible ? "Investeringstoets gehaald" : "Investeringstoets niet gehaald"}</p>
    <p className="mt-1">Bruto BAR op invoerhuur: {percent(assessment.grossYieldPercent)} · Netto huurrendement: {percent(assessment.netYieldPercent)}</p>
    <p>Totale investering: {assessment.totalInvestment === null ? "onbekend" : `€ ${assessment.totalInvestment.toLocaleString("nl-NL")}`} · {assessment.circle ? `Cirkel ${assessment.circle}` : "geen cirkel"}</p>
    <p className="break-words">{assessment.regionVerification}</p>
    {/(?:Adrescontrole verlopen|Brongegevens voor dit adres zijn gewijzigd)/i.test(assessment.regionVerification) &&
      <p role="alert" className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
        De adrescontrole is verlopen of de brongegevens zijn veranderd. Adresmetingen zijn {ADDRESS_EVIDENCE_VALIDITY_DAYS} dagen geldig. Open de investeringsaannames hieronder en kies ‘Adres opnieuw toetsen’ voordat je deze deal beoordeelt.
      </p>}
    {rent && <div className="mt-2 space-y-1 break-words border-t pt-2">
      <p className="font-semibold">Huurtoets: {rent.status}</p>
      <p>Peildatum: {rent.date || 'ontbreekt'} · Bron: {rent.source.startsWith('https://') ? <a className="underline" href={rent.source} target="_blank" rel="noreferrer">{rent.source}</a> : rent.source}</p>
      {rent.missing.length > 0 && <p>Ontbreekt of ongeldig: {rent.missing.join('; ')}.</p>}
      {rent.assessedRent !== null && <>
        <p>{rent.regime} · {rent.points} punten · Rapport {rent.reference}</p>
        <p>WWS-maximum: {rent.maximum === null ? 'geen' : money(rent.maximum)} · Rekenhuur: {money(rent.assessedRent)} per maand</p>
        <p>Bruto BAR na huurtoets: {percent(rent.grossBar)} · 7,5% {rent.barPassed === null ? 'niet getoetst' : rent.barPassed ? 'gehaald' : 'niet gehaald'}</p>
      </>}
    </div>}
    {assessment.reasons.length > 0 && <ul className="mt-2 list-disc pl-4">{assessment.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>}
    <p className="mt-2 text-muted-foreground">Baseline 5 kW + glas-op-glas-PV. Geen officiële uitspraak of juridische goedkeuring.</p>
  </div>;
}
