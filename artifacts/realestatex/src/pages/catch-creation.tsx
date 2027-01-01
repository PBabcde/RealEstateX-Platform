import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import {
  getListAdminHomepageCatchItemsQueryKey,
  useListAdminHomepageCatchItems,
} from "@workspace/api-client-react";
import { ArrowLeft, ArrowRight, CircleAlert, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { calculateCatchSplitScenario } from "@/lib/catch-creation";
import { HiddenOpportunityPanel } from "@/components/hidden-opportunity-panel";
import { scoreHiddenOpportunity } from "@/lib/hidden-opportunity-score";

const fieldClass = "mt-1.5 w-full rounded-xl border border-[#d6d8ca] bg-[#fffefa] px-3.5 py-3 text-sm text-[#2d4037] outline-none transition focus:border-[#55775f] focus:ring-2 focus:ring-[#55775f]/15";
const euro = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const num = (value: string): number | null => value.trim() === "" ? null : Number(value);
export function CatchCreationPage() {
  const [, setLocation] = useLocation();
  const catches = useListAdminHomepageCatchItems({
    query: { retry: false, queryKey: getListAdminHomepageCatchItemsQueryKey() },
  });
  const initialCatchId = new URLSearchParams(window.location.search).get("catchId") ?? "";
  const [catchId, setCatchId] = useState(initialCatchId);
  const selected = catches.data?.find((item) => item.id === catchId);
  const [unitCount, setUnitCount] = useState<2 | 3>(2);
  const [locationClass, setLocationClass] = useState<"a" | "b_c" | "unknown">("unknown");
  const [ownerUseUnits, setOwnerUseUnits] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [acquisitionCosts, setAcquisitionCosts] = useState("");
  const [renovationPerUnit, setRenovationPerUnit] = useState("");
  const [heatPumpInstalledCost, setHeatPumpInstalledCost] = useState("");
  const [pvInstalledCost, setPvInstalledCost] = useState("");
  const [monthlyRentPerUnit, setMonthlyRentPerUnit] = useState("");
  const [salePricePerUnit, setSalePricePerUnit] = useState("");
  const initializedCatchId = useRef("");

  useEffect(() => {
    if (!selected || initializedCatchId.current === selected.id) return;
    initializedCatchId.current = selected.id;
    setPurchasePrice(selected.askingPrice == null ? "" : String(selected.askingPrice));
  }, [selected]);
  const ownerUseValue = ownerUseUnits.trim() ? Number(ownerUseUnits) : Number.NaN;
  const ownerUseValid = Number.isInteger(ownerUseValue) && ownerUseValue >= 0 && ownerUseValue <= unitCount;
  const locationClassLabel = locationClass === "a"
    ? "A-locatie · eigen inschatting"
    : locationClass === "b_c"
      ? "B/C-locatie · eigen inschatting"
      : "Onbekend";
  const scenario = useMemo(() => calculateCatchSplitScenario({
    purchasePrice: num(purchasePrice),
    acquisitionCosts: num(acquisitionCosts),
    unitCount,
    renovationPerUnit: num(renovationPerUnit),
    heatPumpInstalledCost: num(heatPumpInstalledCost),
    pvInstalledCost: num(pvInstalledCost),
    ownerUseUnits: ownerUseValid ? ownerUseValue : Number.NaN,
    monthlyRentPerUnit: ownerUseValid ? num(monthlyRentPerUnit) : null,
    salePricePerUnit: ownerUseValid ? num(salePricePerUnit) : null,
  }), [purchasePrice, acquisitionCosts, unitCount, renovationPerUnit, heatPumpInstalledCost, pvInstalledCost, ownerUseUnits, ownerUseValue, ownerUseValid, monthlyRentPerUnit, salePricePerUnit]);

  function selectCatch(id: string) {
    setCatchId(id);
    const item = catches.data?.find((candidate) => candidate.id === id);
    initializedCatchId.current = id;
    setPurchasePrice(item?.askingPrice == null ? "" : String(item.askingPrice));
    setAcquisitionCosts("");
    setRenovationPerUnit("");
    setHeatPumpInstalledCost("");
    setPvInstalledCost("");
    setMonthlyRentPerUnit("");
    setOwnerUseUnits("");
    setLocation(id ? `/control-room/catch-creatie?catchId=${encodeURIComponent(id)}` : "/control-room/catch-creatie");
  }

  const displayValue = (value: number | null, suffix = "") => value == null || !Number.isFinite(value) ? "Onbekend" : `${euro.format(value)}${suffix}`;
  return <AppShell>
    <main className="mx-auto min-h-[100dvh] max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-10" data-testid="page-catch-creation">
      <header className="overflow-hidden rounded-[1.75rem] border border-[#d8d9cb] bg-[#f7f4eb] p-6 sm:p-9">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-3xl">
            <p className="mono text-[10px] uppercase tracking-[.18em] text-[#71836d]">Control room · scenario workspace</p>
            <h1 className="display mt-3 text-4xl font-bold tracking-[-.06em] text-[#263b34] sm:text-5xl">Van Catch naar scenario.</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[#68766b]">Reken met expliciete aannames voor 2 of 3 eenheden. Een leeg veld blijft onbekend; dit is een verkenning, geen advies of haalbaarheidsverklaring.</p>
          </div>
          <Link href="/control-room/homepage" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#d0d5c7] bg-[#fffefa] px-4 text-xs font-bold text-[#365544]" data-testid="link-scenario-back-catch"><ArrowLeft size={14} /> Catch beheren</Link>
        </div>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[#e2dfd2] bg-[#fffefa]/80 p-3"><span className="mono text-[9px] uppercase tracking-[.12em] text-[#829087]">01 · Selecteer</span><p className="mt-1 text-xs font-semibold text-[#415549]">Ook concepten zijn beschikbaar</p></div>
          <div className="rounded-xl border border-[#e2dfd2] bg-[#fffefa]/80 p-3"><span className="mono text-[9px] uppercase tracking-[.12em] text-[#829087]">02 · Aannames</span><p className="mt-1 text-xs font-semibold text-[#415549]">Vul alleen eigen scenario-input in</p></div>
          <div className="rounded-xl border border-[#e2dfd2] bg-[#fffefa]/80 p-3"><span className="mono text-[9px] uppercase tracking-[.12em] text-[#829087]">03 · Controle</span><p className="mt-1 text-xs font-semibold text-[#415549]">Vergunning en WWS blijven checks</p></div>
        </div>
      </header>

      <section className="grid gap-5 lg:grid-cols-[.78fr_1.22fr]">
        <article className="rounded-2xl border border-[#dce1d9] bg-[#fffefa] p-5 sm:p-7">
          <div className="flex items-start justify-between gap-3"><div><p className="mono text-[9px] uppercase tracking-[.16em] text-[#788978]">Bronrecord</p><h2 className="display mt-2 text-2xl font-bold tracking-[-.04em] text-[#263b34]">Kies een Catch</h2></div><span className="rounded-full bg-[#edf3ee] px-3 py-1.5 text-[9px] font-bold text-[#4b6953]">Adminlijst · concepten inbegrepen</span></div>
          {catches.isLoading ? <div className="mt-5 space-y-3" role="status" aria-label="Catch-lijst laden"><div className="skeleton h-12 rounded-xl" /><div className="skeleton h-20 rounded-xl" /></div>
            : catches.isError ? <div className="mt-5 rounded-xl border border-[#dfc9be] bg-[#fbf2ed] p-4 text-xs text-[#805b4a]" role="alert"><p>Catch-records konden niet worden geladen.</p><button onClick={() => void catches.refetch()} className="mt-2 font-bold underline" data-testid="button-retry-scenario-catches">Opnieuw proberen</button></div>
              : <label className="mt-5 block text-xs font-bold text-[#607267]">Catch-record
                <select value={catchId} onChange={(event) => selectCatch(event.target.value)} className={fieldClass} data-testid="select-scenario-catch">
                  <option value="">Selecteer een Catch</option>
                  {(catches.data ?? []).map((item) => <option value={item.id} key={item.id}>{item.title || "Titel onbekend"} · {item.isActive ? "Gepubliceerd" : "Concept"}</option>)}
                </select>
              </label>}
          {selected ? <div className="mt-4 rounded-xl border border-[#e2e4da] bg-[#f8f7f1] p-4" data-testid="scenario-selected-catch">
            <div className="flex items-start justify-between gap-3"><div><p className="mono text-[9px] uppercase tracking-[.12em] text-[#829087]">{selected.isActive ? "Gepubliceerd" : "Concept"} · {selected.location || "Locatie onbekend"}</p><h3 className="mt-1 text-sm font-bold text-[#354b3e]">{selected.title || "Titel onbekend"}</h3></div><span className="text-[10px] font-semibold text-[#7b887c]">{selected.observedAt ? `Waargenomen ${selected.observedAt}` : "Waarnemingsdatum onbekend"}</span></div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-[10px]"><p className="rounded-lg bg-white/75 p-2.5"><span className="block uppercase tracking-wide text-[#829087]">Vraagprijs</span><strong className="mt-1 block text-[#40584a]">{selected.askingPrice == null ? "Onbekend" : euro.format(selected.askingPrice)}</strong></p><p className="rounded-lg bg-white/75 p-2.5"><span className="block uppercase tracking-wide text-[#829087]">Oppervlakte</span><strong className="mt-1 block text-[#40584a]">{selected.floorAreaSqm == null ? "Onbekend" : `${selected.floorAreaSqm} m²`}</strong></p><p className="rounded-lg bg-white/75 p-2.5"><span className="block uppercase tracking-wide text-[#829087]">Ingevoerde maandhuur · verdeling onbekend</span><strong className="mt-1 block text-[#40584a]">{selected.monthlyRent == null ? "Onbekend" : euro.format(selected.monthlyRent)}</strong></p></div>
            <Link href="/control-room/homepage" className="mt-3 inline-flex items-center gap-1 text-[10px] font-bold text-[#466b50] underline underline-offset-4" data-testid="link-edit-selected-catch">Catch-gegevens aanpassen <ArrowRight size={11} /></Link>
          </div> : <div className="mt-5 rounded-xl border border-dashed border-[#d8ddd3] p-4 text-xs leading-5 text-[#748078]">Selecteer een item uit de adminlijst. Er worden geen voorbeeldobjecten toegevoegd.</div>}
        </article>

        <article className="rounded-2xl border border-[#dce1d9] bg-[#fffefa] p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="mono text-[9px] uppercase tracking-[.16em] text-[#788978]">Scenario-invoer</p><h2 className="display mt-2 text-2xl font-bold tracking-[-.04em] text-[#263b34]">Splitsen, verhuren of verkopen</h2></div><div className="inline-flex rounded-xl border border-[#d9ded3] bg-[#f7f7f1] p-1" role="group" aria-label="Aantal eenheden">{([2, 3] as const).map((count) => <button type="button" key={count} onClick={() => { setUnitCount(count); if (Number(ownerUseUnits) > count) setOwnerUseUnits(String(count)); }} className={`rounded-lg px-4 py-2 text-xs font-bold ${unitCount === count ? "bg-[#315642] text-[#fffefa]" : "text-[#6d7b70]"}`} data-testid={`button-scenario-units-${count}`}>{count} eenheden</button>)}</div></div>
          <p className="mt-2 text-xs leading-5 text-[#78847a]">Aankoopprijs wordt voorgesteld vanuit de Catch als die bekend is. Aankoopkosten, verbouwkosten per eenheid (exclusief installaties), warmtepomp en PV worden apart ingevoerd en tellen elk eenmaal mee. Gebruik 5 kW als vaste warmtepomp-rekenbasis en controleer of die passend is. Catch-maandhuur wordt niet automatisch als huur per eenheid geïnterpreteerd. Huur en verkoop zijn alternatieven voor dezelfde resterende eenheden en worden niet bij elkaar opgeteld.</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-[#607267]">Locatie-inschatting<select value={locationClass} onChange={(event) => setLocationClass(event.target.value as typeof locationClass)} className={fieldClass} data-testid="select-scenario-location-class"><option value="unknown">Onbekend</option><option value="a">A-locatie · eigen inschatting</option><option value="b_c">B/C-locatie · eigen inschatting</option></select><span className="mt-1 block text-[10px] font-normal text-muted-foreground">Niet onafhankelijk bevestigd en verandert de berekening niet.</span></label>
            <MoneyField label="Aankoopprijs (€)" value={purchasePrice} onChange={setPurchasePrice} testId="input-scenario-purchase" />
            <MoneyField label="Aankoopkosten (€)" value={acquisitionCosts} onChange={setAcquisitionCosts} testId="input-scenario-acquisition-costs" />
            <MoneyField label="Verbouwkosten per eenheid (€)" value={renovationPerUnit} onChange={setRenovationPerUnit} testId="input-scenario-renovation" />
            <MoneyField label="Geïnstalleerde warmtepomp · 5 kW-basis (€)" value={heatPumpInstalledCost} onChange={setHeatPumpInstalledCost} testId="input-scenario-heat-pump" />
            <MoneyField label="Geïnstalleerde glas-op-glas-PV (€)" value={pvInstalledCost} onChange={setPvInstalledCost} testId="input-scenario-pv" />
            <label className="text-xs font-semibold text-[#607267]">Eenheden voor eigen gebruik<select value={ownerUseUnits} onChange={(event) => setOwnerUseUnits(event.target.value)} className={fieldClass} data-testid="select-scenario-owner-units"><option value="">Onbekend / kiezen</option>{Array.from({ length: unitCount + 1 }, (_, count) => <option value={count} key={count}>{count}</option>)}</select></label>
            <MoneyField label="Maandhuur per resterende eenheid (€)" value={monthlyRentPerUnit} onChange={setMonthlyRentPerUnit} testId="input-scenario-rent" />
            <MoneyField label="Verkoopprijs per resterende eenheid (€)" value={salePricePerUnit} onChange={setSalePricePerUnit} testId="input-scenario-sale" />
          </div>
          <div className="mt-5 flex gap-3 rounded-xl border border-[#e6dfca] bg-[#faf7ed] p-4 text-[11px] leading-5 text-[#75694e]"><CircleAlert size={16} className="mt-0.5 shrink-0" /><p><strong>Aannames, geen feiten.</strong> Ontbrekende aankoop-, installatie-, renovatie- of verdelingsinvoer houdt investering onbekend. Huur en verkoop gebruiken alleen wat hierboven is ingevuld. Uitkomsten zijn bruto en houden geen rekening met financiering, belastingen, leegstand, transactiekosten of onderhoud.</p></div>
        </article>
      </section>

      {selected && <HiddenOpportunityPanel
        candidate={selected}
        assessment={scoreHiddenOpportunity(selected)}
        showSourceCategories
      />}

      <section className="rounded-2xl border border-[#cfdccf] bg-[#edf3ee] p-5 sm:p-7" aria-labelledby="scenario-results-title">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="mono text-[9px] uppercase tracking-[.16em] text-[#64806d]">Rekenuitkomst · lokaal in deze sessie</p><h2 id="scenario-results-title" className="display mt-2 text-2xl font-bold tracking-[-.04em] text-[#263b34]">Scenario-overzicht</h2></div><span className="rounded-full border border-[#d2ddd1] bg-[#f9fbf7] px-3 py-2 text-[10px] font-bold text-[#55705d]">{unitCount} eenheden · {ownerUseValid ? `${scenario.rentedUnits} verhuur- of ${scenario.saleUnits} verkoop-eenheden` : "verdeling onbekend"}</span></div>
        {scenario.missingInvestmentInputs.length > 0 && <p className="mt-4 rounded-xl border border-[#e2d5c1] bg-[#fbf7ef] p-3 text-xs leading-5 text-[#75694e]" data-testid="scenario-missing-inputs">Totaal investering is onbekend zolang deze invoer ontbreekt: {scenario.missingInvestmentInputs.join(", ")}.</p>}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label="Locatie-inschatting" value={locationClassLabel} />
          <Metric label="Totale investering" value={displayValue(scenario.totalInvestment)} prominent />
          <Metric label="Bruto jaarhuur" value={displayValue(scenario.annualGrossRent)} />
          <Metric label="Indicatieve bruto BAR" value={scenario.grossBarPercent == null || !Number.isFinite(scenario.grossBarPercent) ? "Onbekend" : `${scenario.grossBarPercent.toLocaleString("nl-NL", { maximumFractionDigits: 1 })}%`} />
          <Metric label="Terugverdientijd" value={scenario.paybackYears == null || !Number.isFinite(scenario.paybackYears) ? "Onbekend" : `${scenario.paybackYears.toLocaleString("nl-NL", { maximumFractionDigits: 1 })} jaar`} />
          <Metric label="Verkoopopbrengst" value={displayValue(scenario.saleProceeds)} />
          <Metric label="Bruto verkoopresultaat" value={scenario.saleReturnPercent == null || !Number.isFinite(scenario.saleReturnPercent) ? "Onbekend" : `${scenario.saleReturnPercent.toLocaleString("nl-NL", { maximumFractionDigits: 1 })}%`} />
          <Metric label="Vergunning" value="Controle vereist" />
          <Metric label="WWS" value="Controle vereist" />
        </div>
        <p className="mt-4 flex items-start gap-2 text-[10px] leading-5 text-[#68796c]"><ShieldCheck size={14} className="mt-0.5 shrink-0" /> Geen advies, taxatie, vergunningsoordeel of bevestiging van splitsbaarheid. Controleer lokale regels, WWS en brongegevens onafhankelijk.</p>
      </section>
      <footer className="flex flex-wrap justify-between gap-3 border-t border-[#dce2dc] pt-4 text-[10px] text-[#78847a]"><span>Scenario niet opgeslagen; invoer blijft alleen op dit scherm.</span><Link href="/" className="font-bold underline underline-offset-4" data-testid="link-scenario-public-home">Terug naar RealEstateX</Link></footer>
    </main>
  </AppShell>;
}

function MoneyField({ label, value, onChange, testId }: { label: string; value: string; onChange: (value: string) => void; testId: string }) {
  return <label className="text-xs font-semibold text-[#607267]">{label}<input type="number" min="0" step="100" value={value} onChange={(event) => onChange(event.target.value)} placeholder="Onbekend" className={fieldClass} data-testid={testId} /></label>;
}

function Metric({ label, value, prominent = false }: { label: string; value: string; prominent?: boolean }) {
  return <div className={`rounded-xl border border-[#d9e1d8] p-4 ${prominent ? "bg-[#315642] text-[#fffefa]" : "bg-[#f9fbf7] text-[#40584a]"}`}><p className={`text-[9px] font-bold uppercase tracking-[.1em] ${prominent ? "text-[#c3d3c4]" : "text-[#829087]"}`}>{label}</p><p className={`mono mt-2 font-bold ${prominent ? "text-xl" : "text-base"}`} data-testid={`scenario-result-${label.toLowerCase().replaceAll(" ", "-")}`}>{value}</p></div>;
}
