import { ArrowLeft, ArrowUpRight, CircleHelp, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import type { HomepageCatch } from "@workspace/api-client-react";
import type { PremiumAnalysisResult, PremiumInputs } from "@/lib/ai-project-leader-premium";

export interface AiProjectleiderPremiumViewProps {
  candidate: HomepageCatch | null;
  mode: "loading" | "error" | "empty" | "ready";
  errorMessage?: string;
  emptyMessage?: string;
  onRetry?: () => void;
  onBack: () => void;
  inputs: PremiumInputs;
  onInputChange: (name: keyof PremiumInputs, value: string) => void;
  result: PremiumAnalysisResult | null;
  agentPanel?: ReactNode;
}

const disclaimer =
  "Conceptprognose, geen investeringsadvies, vergunningadvies of bouwkundig advies. Laat vergunningen, brandveiligheid, fundering, asbest en kosten toetsen door bevoegde professionals.";
const panel = "rounded-2xl border border-[#dcded4] bg-[#fffefa] p-5 shadow-[0_8px_24px_rgba(47,61,48,.045)] sm:p-6";
const fieldClass = "mt-1.5 min-h-11 w-full rounded-lg border border-[#d4d9cf] bg-[#fffefa] px-3 py-2 text-sm tabular-nums text-[#30443a] outline-none transition focus-visible:ring-2 focus-visible:ring-[#66836d] focus-visible:ring-offset-1";

const uncertaintyTopics = [
  { key: "permit", label: "Vergunningen" },
  { key: "asbestos", label: "Asbest" },
  { key: "foundation", label: "Fundering" },
  { key: "saleability", label: "Verkoopbaarheid locatie" },
  { key: "parking", label: "Parkeernorm" },
  { key: "fire", label: "Brandveiligheid" },
  { key: "energy_subsidy", label: "Energie / subsidie" },
  { key: "timeline", label: "Planning" },
];

function formatMoney(value: unknown): string {
  const amount = numeric(value);
  return amount === null
    ? "Onbekend"
    : new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(amount);
}

function numeric(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function displayValue(value: unknown): string {
  if (value == null || value === "") return "Onbekend";
  if (typeof value === "number") return value.toLocaleString("nl-NL");
  if (typeof value === "string") return value;
  return "Onbekend";
}

function normalizeKey(key: string): string {
  return key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLocaleLowerCase("nl-NL");
}

function getSourceUrl(candidate: HomepageCatch): string | null {
  const raw = candidate.sourceUrl?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password ? parsed.href : null;
  } catch {
    return null;
  }
}

function permitLabel(value: HomepageCatch["permitStatus"]): string {
  if (value === "checked") return "Gecontroleerd · ingevoerd";
  if (value === "not_required") return "Niet vereist · ingevoerd";
  if (value === "blocked") return "Geblokkeerd · ingevoerd";
  if (value === "not_checked") return "Niet gecontroleerd · ingevoerd";
  return "Onbekend";
}

function fieldLabel(key: string): string {
  const labels: Record<string, string> = {
    renovationLowPerSqm: "Renovatie laag · €/bruikbare m²",
    renovationHighPerSqm: "Renovatie hoog · €/bruikbare m²",
    financeShareLowPct: "Financieringsaandeel laag · %",
    financeShareHighPct: "Financieringsaandeel hoog · %",
    interestLowPct: "Rente laag · %",
    interestHighPct: "Rente hoog · %",
    termYears: "Looptijd financiering · jaar",
    exitPriceLowPerSqm: "Verkoopprijs exit laag · €/bruikbare m²",
    exitPriceHighPerSqm: "Verkoopprijs exit hoog · €/bruikbare m²",
    saleCostLowPct: "Verkoopkosten laag · %",
    saleCostHighPct: "Verkoopkosten hoog · %",
    timelineLowMonths: "Doorlooptijd laag · maanden",
    timelineHighMonths: "Doorlooptijd hoog · maanden",
  };
  return labels[key] ?? normalizeKey(key);
}

function resultRecord(result: PremiumAnalysisResult | null): Record<string, unknown> {
  return result && typeof result === "object" ? result as unknown as Record<string, unknown> : {};
}

function getVariants(record: Record<string, unknown>): Array<Record<string, unknown>> {
  const raw = record.variants;
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"));
}

function pick(record: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null && record[key] !== "") return record[key];
  }
  return undefined;
}

function band(record: Record<string, unknown>, lowKeys: string[], highKeys: string[], formatter: (value: unknown) => string): string {
  const low = pick(record, lowKeys);
  const high = pick(record, highKeys);
  if (low == null && high == null) return "Onbekend";
  return `${formatter(low)} – ${formatter(high)}`;
}

function VariantCard({ variant, index }: { variant: Record<string, unknown>; index: number }) {
  const count = numeric(pick(variant, ["apartmentCount", "apartments", "unitCount", "units", "numberOfApartments"])) ?? index + 1;
  const renovation = band(
    variant,
    ["renovationCostLow", "renovationLow", "costLow", "renovationCostMin"],
    ["renovationCostHigh", "renovationHigh", "costHigh", "renovationCostMax"],
    formatMoney,
  );
  const financing = band(
    variant,
    ["financingShareLow", "financingLow", "loanShareLow"],
    ["financingShareHigh", "financingHigh", "loanShareHigh"],
    (value) => value == null ? "Onbekend" : `${displayValue(value)}%`,
  );
  const exit = band(
    variant,
    ["exitPricePerSqmLow", "exitLow", "salePricePerSqmLow", "exitSalePriceLow"],
    ["exitPricePerSqmHigh", "exitHigh", "salePricePerSqmHigh", "exitSalePriceHigh"],
    (value) => value == null ? "Onbekend" : `${formatMoney(value)} / m²`,
  );
  const renovationPerApartment = band(
    variant,
    ["renovationCostPerApartmentLow"],
    ["renovationCostPerApartmentHigh"],
    formatMoney,
  );
  const projectCost = band(variant, ["projectCostLow"], ["projectCostHigh"], formatMoney);
  const loanAmount = band(variant, ["loanAmountLow"], ["loanAmountHigh"], formatMoney);
  const monthlyPayment = band(variant, ["monthlyPaymentLow"], ["monthlyPaymentHigh"], formatMoney);
  const financingInterest = band(variant, ["financingInterestLow"], ["financingInterestHigh"], formatMoney);
  const netExit = band(variant, ["netExitLow"], ["netExitHigh"], formatMoney);
  const margin = band(variant, ["marginLow"], ["marginHigh"], formatMoney);
  const timeline = band(
    variant,
    ["timelineLowMonths"],
    ["timelineHighMonths"],
    (value) => value == null ? "Onbekend" : `${displayValue(value)} maanden`,
  );
  const apartmentAreas = Array.isArray(variant.apartmentAreasSqm)
    ? variant.apartmentAreasSqm.filter((value): value is number => typeof value === "number" && Number.isFinite(value))
    : [];
  const apartmentAreasText = apartmentAreas.length
    ? `${apartmentAreas.map((value) => `${value.toLocaleString("nl-NL")} m²`).join(" + ")}`
    : "Onbekend";
  const status = pick(variant, ["status", "feasibilityStatus", "summaryStatus"]);
  return <article className="rounded-xl border border-[#dfe2d8] bg-[#fbfcf8] p-4" data-testid={`premium-variant-${count}-apartments`}>
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="mono text-[10px] uppercase tracking-[.13em] text-[#7b897b]">Scenario · {count} {count === 1 ? "appartement" : "appartementen"}</p>
        <h3 className="mt-1 text-lg font-bold tracking-tight text-[#30443a]" data-testid={`premium-variant-title-${count}`}>{displayValue(pick(variant, ["title", "name"])) === "Onbekend" ? `${count} appartementen` : displayValue(pick(variant, ["title", "name"]))}</h3>
      </div>
      <span className="rounded-full border border-[#d9ded4] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#53685a]" data-testid={`premium-variant-status-${count}`}>{displayValue(status)}</span>
    </div>
    <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
      <div className="rounded-lg bg-white p-3"><dt className="text-[11px] text-[#7b897b]">Renovatiekosten · band</dt><dd className="mt-1 font-semibold tabular-nums text-[#30443a]" data-testid={`premium-variant-renovation-${count}`}>{renovation}</dd></div>
      <div className="rounded-lg bg-white p-3"><dt className="text-[11px] text-[#7b897b]">Financiering · band</dt><dd className="mt-1 font-semibold tabular-nums text-[#30443a]" data-testid={`premium-variant-financing-${count}`}>{financing}</dd></div>
      <div className="rounded-lg bg-white p-3"><dt className="text-[11px] text-[#7b897b]">Exit · band</dt><dd className="mt-1 font-semibold tabular-nums text-[#30443a]" data-testid={`premium-variant-exit-${count}`}>{exit}</dd></div>
    </dl>
    <dl className="mt-2 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-lg bg-white p-3"><dt className="text-[#7b897b]">Bruikbare m² per appartement</dt><dd className="mt-1 font-semibold tabular-nums" data-testid={`premium-variant-apartment-areas-${count}`}>{apartmentAreasText}</dd></div>
      <div className="rounded-lg bg-white p-3"><dt className="text-[#7b897b]">Renovatie per appartement</dt><dd className="mt-1 font-semibold tabular-nums" data-testid={`premium-variant-per-apartment-cost-${count}`}>{renovationPerApartment}</dd></div>
      <div className="rounded-lg bg-white p-3"><dt className="text-[#7b897b]">Aankoop + renovatie</dt><dd className="mt-1 font-semibold tabular-nums" data-testid={`premium-variant-project-cost-${count}`}>{projectCost}</dd></div>
      <div className="rounded-lg bg-white p-3"><dt className="text-[#7b897b]">Lening · band</dt><dd className="mt-1 font-semibold tabular-nums" data-testid={`premium-variant-loan-${count}`}>{loanAmount}</dd></div>
      <div className="rounded-lg bg-white p-3"><dt className="text-[#7b897b]">Maandlast · annuïtair</dt><dd className="mt-1 font-semibold tabular-nums" data-testid={`premium-variant-monthly-payment-${count}`}>{monthlyPayment}</dd></div>
      <div className="rounded-lg bg-white p-3"><dt className="text-[#7b897b]">Rente binnen planning</dt><dd className="mt-1 font-semibold tabular-nums" data-testid={`premium-variant-interest-${count}`}>{financingInterest}</dd></div>
      <div className="rounded-lg bg-white p-3"><dt className="text-[#7b897b]">Netto exit na verkoopkosten</dt><dd className="mt-1 font-semibold tabular-nums" data-testid={`premium-variant-net-exit-${count}`}>{netExit}</dd></div>
      <div className="rounded-lg bg-white p-3"><dt className="text-[#7b897b]">Projectmarge vóór belasting</dt><dd className="mt-1 font-semibold tabular-nums" data-testid={`premium-variant-margin-${count}`}>{margin}</dd></div>
      <div className="rounded-lg bg-white p-3"><dt className="text-[#7b897b]">Ingevoerde doorlooptijd</dt><dd className="mt-1 font-semibold tabular-nums" data-testid={`premium-variant-timeline-${count}`}>{timeline}</dd></div>
    </dl>
  </article>;
}

export function AiProjectleiderPremiumView({
  candidate, mode, errorMessage, emptyMessage, onRetry, onBack, inputs, onInputChange, result, agentPanel,
}: AiProjectleiderPremiumViewProps) {
  const inputEntries = Object.entries(inputs) as Array<[keyof PremiumInputs, string]>;
  const record = resultRecord(result);
  const variants = getVariants(record).filter((variant) => {
    const count = numeric(pick(variant, ["apartmentCount", "apartments", "unitCount", "numberOfApartments"]));
    return count == null || count >= 1 && count <= 3;
  }).slice(0, 3);
  const sourceUrl = candidate ? getSourceUrl(candidate) : null;

  return <main className="min-h-[100dvh] bg-[#f4f5ef] px-4 py-5 text-[#30443a] sm:px-6 sm:py-8" data-testid="page-ai-projectleider-premium">
    <div className="mx-auto max-w-6xl">
      <button type="button" onClick={onBack} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-bold text-[#496b54] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#66836d]" data-testid="button-premium-back">
        <ArrowLeft size={17} aria-hidden="true" /> Terug
      </button>

      <header className={`${panel} mt-4 overflow-hidden border-[#d6ded1] bg-[#eef3eb]`}>
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <p className="mono text-[10px] font-medium uppercase tracking-[.17em] text-[#718373]">RealEstateX · privéanalyse</p>
          <h1 className="display mt-2 text-3xl font-bold tracking-[-.045em] text-[#293e33] sm:text-4xl" data-testid="text-premium-page-title">AI Projectleider Premium</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#5b6d60]">Een eerste bandbreedte voor de Catch van vandaag — met bronfeiten, aannames en ontbrekende informatie duidelijk uit elkaar.</p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-lg border border-[#d5dfd2] bg-[#f9fbf7] px-3 py-2 text-xs font-semibold text-[#49644f]" data-testid="badge-premium-private">
            <ShieldCheck size={15} aria-hidden="true" /> Privé · alleen huidige Catch
          </div>
        </div>
        <p className="mt-5 border-t border-[#d9e1d5] pt-4 text-xs leading-5 text-[#657568]" data-testid="text-premium-scope">Deze presentatie berekent of verifieert niets zelf. Resultaten en invoer worden door de bovenliggende analyse aangeleverd; er worden geen gegevens opgeslagen of verzonden.</p>
          <p className="mt-2 text-xs leading-5 text-[#657568]" data-testid="text-premium-model-limit">Rekenmodel op ingevoerde bandbreedtes; geen externe AI-modelvoorspelling en geen Premium-abonnement of betaling geactiveerd.</p>
      </header>

      {agentPanel}

      {mode === "loading" && <section className={`${panel} mt-5`} role="status" aria-label="Catch-analyse laden" data-testid="status-premium-loading">
        <div className="skeleton h-4 w-40 rounded" /><div className="skeleton mt-4 h-8 max-w-lg rounded" /><div className="mt-5 grid gap-3 sm:grid-cols-3"><div className="skeleton h-20 rounded-xl" /><div className="skeleton h-20 rounded-xl" /><div className="skeleton h-20 rounded-xl" /></div>
        <p className="sr-only">De huidige Catch wordt geladen.</p>
      </section>}

      {mode === "error" && <section className="mt-5 rounded-2xl border border-[#e4c9bc] bg-[#fbf2ec] p-5" role="alert" data-testid="status-premium-error">
        <p className="text-sm font-bold text-[#704e42]">De Catch kon niet worden geladen.</p>
        <p className="mt-1 text-sm leading-6 text-[#80645a]" data-testid="text-premium-error-message">{errorMessage || "Dit is een laadfout, geen lege selectie."}</p>
        {onRetry && <button type="button" onClick={onRetry} className="mt-4 min-h-11 rounded-lg border border-[#cfae9f] bg-[#fffaf7] px-4 text-sm font-bold text-[#704e42] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#996e5d]" data-testid="button-premium-retry">Opnieuw proberen</button>}
      </section>}

      {(mode === "empty" || (mode === "ready" && !candidate)) && <section className={`${panel} mt-5 border-dashed`} data-testid="status-premium-empty">
        <div className="flex items-start gap-3"><CircleHelp className="mt-0.5 shrink-0 text-[#778579]" size={20} aria-hidden="true" /><div>
          <p className="font-bold text-[#30443a]">Geen toegestane Catch-selectie.</p>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[#68776a]" data-testid="text-premium-empty-message">{emptyMessage || "Er is geen object beschikbaar om in deze privéweergave te analyseren. Er wordt geen ander aanbod ingevuld of opgehaald."}</p>
        </div></div>
      </section>}

      {mode === "ready" && candidate && <>
        <section className={`${panel} mt-5`} aria-labelledby="premium-catch-title" data-testid="section-premium-source-facts">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="mono text-[10px] uppercase tracking-[.15em] text-[#788778]">Catch of the Day · bronvelden</p>
              <h2 id="premium-catch-title" className="mt-2 text-2xl font-bold tracking-[-.035em] text-[#2b4035] sm:text-3xl" data-testid="text-premium-candidate-title">{candidate.title || "Onbekend"}</h2>
              <p className="mt-2 text-sm leading-6 text-[#68776a]" data-testid="text-premium-candidate-location">{[candidate.address, candidate.location].filter(Boolean).join(" · ") || "Onbekend"}</p>
            </div>
            <span className="rounded-full border border-[#cbd8c9] bg-[#f2f7f0] px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-[#49644f]" data-testid="badge-premium-source-backed">Aangeleverd Catch-veld</span>
          </div>
          <dl className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Vraagprijs", candidate.askingPrice == null ? "Onbekend" : formatMoney(candidate.askingPrice), "asking-price"],
              ["Totale vloeroppervlakte", candidate.floorAreaSqm == null ? "Onbekend" : `${candidate.floorAreaSqm.toLocaleString("nl-NL")} m²`, "floor-area"],
              ["Energielabel", candidate.energyLabel?.trim() || "Onbekend", "energy-label"],
              ["Vergunningstatus", permitLabel(candidate.permitStatus), "permit-status"],
              ["Renovatiekosten · Catch", candidate.renovationCost == null ? "Onbekend" : formatMoney(candidate.renovationCost), "renovation-cost"],
            ].map(([label, value, id]) => <div key={id} className="rounded-xl border border-[#e5e7df] bg-[#fafbf8] px-3.5 py-3" data-testid={`premium-fact-${id}`}>
              <dt className="text-[10px] font-semibold uppercase tracking-[.08em] text-[#809084]">{label}</dt>
              <dd className="mt-1 text-sm font-bold text-[#3b5143]" data-testid={`premium-value-${id}`}>{value}</dd>
            </div>)}
          </dl>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#e6e8e1] pt-4 text-xs">
            <p className="text-[#778479]">Feiten hierboven zijn Catch-velden; geen onafhankelijke due diligence.</p>
            {sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 font-semibold text-[#48694f] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#66836d]" data-testid="link-premium-original-source">
              Originele bron{candidate.sourceLabel ? ` · ${candidate.sourceLabel}` : ""}<ArrowUpRight size={14} aria-hidden="true" />
            </a>}
            {!sourceUrl && <span className="text-[#899287]" data-testid="text-premium-source-missing">Bronlink: Onbekend</span>}
          </div>
        </section>

        <section className="mt-5 rounded-2xl border border-[#e1d8c5] bg-[#fbf7ee] p-5 sm:p-6" aria-labelledby="premium-inputs-title" data-testid="section-premium-inputs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="mono text-[10px] uppercase tracking-[.15em] text-[#8a7958]">Werkhypotheses</p><h2 id="premium-inputs-title" className="mt-1 text-xl font-bold tracking-tight text-[#433f32]">Rekeninvoer</h2></div>
            <span className="rounded-md border border-[#ddcfaf] bg-[#fffaf0] px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[.07em] text-[#786544]" data-testid="badge-premium-assumptions">Invoer/aannames, niet geverifieerd</span>
          </div>
          <p className="mt-2 text-xs leading-5 text-[#786e5d]">Pas de bandbreedtes aan. Wijzigingen gaan uitsluitend naar de parent callback en worden hier niet bewaard.</p>
          <div className="mt-4 grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
            {inputEntries.map(([name, value]) => {
              const key = String(name);
              const label = fieldLabel(key);
              return <label key={key} className="text-xs font-semibold text-[#625a4b]" data-testid={`label-premium-input-${key}`}>
                {label}
                <input type="number" inputMode="decimal" step="any" value={value} onChange={(event) => onInputChange(name, event.currentTarget.value)} className={fieldClass} aria-label={`${label} · invoer, niet geverifieerd`} data-testid={`input-premium-${key}`} />
              </label>;
            })}
          </div>
        </section>

        <section className={`${panel} mt-5`} aria-labelledby="premium-variants-title" data-testid="section-premium-variants">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><p className="mono text-[10px] uppercase tracking-[.15em] text-[#788778]">Scenariovergelijking</p><h2 id="premium-variants-title" className="mt-1 text-xl font-bold tracking-tight">1-, 2- en 3-appartementen</h2></div>
            <span className="text-xs text-[#7a877c]" data-testid="text-premium-variant-count">{variants.length} aangeleverde {variants.length === 1 ? "variant" : "varianten"}</span>
          </div>
          {result && result.errors.length > 0 && <ul className="mt-4 rounded-xl border border-[#e4c9bc] bg-[#fbf2ec] p-4 text-sm text-[#704e42]" role="alert" data-testid="list-premium-input-errors">{result.errors.map((error) => <li key={error}>{error}</li>)}</ul>}
          {variants.length > 0
            ? <div className="mt-4 grid gap-3">{variants.map((variant, index) => <VariantCard key={String(pick(variant, ["id", "apartmentCount", "units"]) ?? index)} variant={variant} index={index} />)}</div>
            : <p className="mt-4 rounded-xl border border-dashed border-[#d8ddd3] bg-[#fafbf8] p-4 text-sm text-[#748174]" data-testid="empty-premium-variants">Geen scenario-uitkomsten aangeleverd.</p>}
          {typeof record.summary === "string" && <p className="mt-4 rounded-xl bg-[#f5f6f1] p-3 text-sm leading-6 text-[#58685b]" data-testid="text-premium-result-summary">{record.summary}</p>}
        </section>

        <section className={`${panel} mt-5`} aria-labelledby="premium-uncertainty-title" data-testid="section-premium-uncertainties">
          <div><p className="mono text-[10px] uppercase tracking-[.15em] text-[#788778]">Open verificaties</p><h2 id="premium-uncertainty-title" className="mt-1 text-xl font-bold tracking-tight">Wat nog niet vaststaat</h2></div>
          <p className="mt-2 text-sm leading-6 text-[#68776a]">Alleen expliciet geciteerde Catch-evidence verschijnt als waarde. Ontbrekende onderbouwing blijft onbekend en telt niet mee.</p>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {uncertaintyTopics.map((topic, index) => {
              const uncertainty = result?.uncertainties.find((item) => item.key === topic.key);
              return <li key={topic.label} className="rounded-xl border border-[#e4e7df] bg-[#fafbf8] p-3.5" data-testid={`premium-uncertainty-${index + 1}`}>
                <p className="text-xs font-bold text-[#405447]" data-testid={`premium-uncertainty-title-${index + 1}`}>{topic.label}</p>
                {uncertainty?.state === "cited" ? <>
                  <p className="mt-1.5 text-sm font-semibold text-[#405447]" data-testid={`premium-uncertainty-value-${index + 1}`}>{uncertainty.value}</p>
                  <blockquote className="mt-2 border-l-2 border-[#b8c6b4] pl-2 text-xs leading-5 text-[#758176]" data-testid={`premium-uncertainty-citation-${index + 1}`}>{uncertainty.citationExcerpt}</blockquote>
                  {uncertainty.sourceUrl && <a href={uncertainty.sourceUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#48694f] underline underline-offset-4" data-testid={`link-premium-uncertainty-source-${index + 1}`}>Open bron<ArrowUpRight size={13} aria-hidden="true" /></a>}
                  <p className="mt-2 text-[10px] font-semibold text-[#758176]" data-testid={`premium-uncertainty-points-${index + 1}`}>0 punten · bronveld niet onafhankelijk gecontroleerd</p>
                </> : uncertainty?.state === "assumption" ? <>
                  <p className="mt-1.5 text-sm font-semibold text-[#405447]" data-testid={`premium-uncertainty-value-${index + 1}`}>{uncertainty.value}</p>
                  <p className="mt-2 text-[10px] font-semibold text-[#758176]" data-testid={`premium-uncertainty-points-${index + 1}`}>0 punten · gebruikersaanname, niet geverifieerd</p>
                </> : <p className="mt-1.5 text-xs font-medium text-[#818a80]" data-testid={`premium-uncertainty-unknown-${index + 1}`}>Onbekend — 0 punten</p>}
              </li>;
            })}
          </ul>
        </section>

        <p className="mt-5 rounded-xl border border-[#d6dfd2] bg-[#eef3eb] p-4 text-sm font-semibold leading-6 text-[#435a49]" data-testid="text-premium-disclaimer">{disclaimer}</p>
      </>}
    </div>
  </main>;
}
