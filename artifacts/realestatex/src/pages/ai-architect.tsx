import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Link } from "wouter";
import { ArrowLeft, FileImage, FileText, LoaderCircle, ShieldCheck, Sparkles, Trash2, Upload } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import {
  AI_ARCHITECT_DISCLAIMER,
  COMMON_AREA_PERCENT,
  COST_PER_USABLE_SQM_HIGH,
  COST_PER_USABLE_SQM_LOW,
  formatFileSize,
  generateArchitectVariants,
  MAX_ARCHITECT_UPLOAD_BYTES,
  type ArchitectInput,
  type ArchitectResult,
  type ArchitectWishPreset,
  validateArchitectUpload,
} from "@/lib/ai-architect";

const panel = "rounded-2xl border border-[#e1e4dc] bg-white p-5 shadow-sm sm:p-7";
const input = "mt-1 min-h-12 w-full rounded-xl border border-[#d5dbd2] bg-white px-3 text-base text-[#263b34] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58785e]";
const presetOptions: Array<{ id: ArchitectWishPreset; title: string; detail: string }> = [
  { id: "owner_3x50", title: "Eigen wonen + 3 appartementen", detail: "Eigen wonen ≥100 m² en 3 × 50 m² voor verhuur/verkoop" },
  { id: "two_spacious", title: "Twee ruime eenheden", detail: "Twee grotere scenario-eenheden" },
  { id: "max_compact", title: "Maximaal compacte eenheden", detail: "Rekenmaat vanaf 35 m² per eenheid, geen wettelijke norm" },
  { id: "care_ready", title: "Zorg / levensloopbestendig", detail: "Ruimte voor mogelijke toegankelijke indelingen; niet getoetst" },
];
const riskChecks = [
  "Splitsvergunning en gemeentelijke regels",
  "Brandveiligheid en vluchtroutes",
  "Parkeernorm en beschikbare parkeerplaatsen",
  "VvE en juridische splitsbaarheid",
  "Monumentstatus en beschermd stadsgezicht",
  "Fundering en constructie",
  "Geluid en brandcompartimentering",
  "Daglicht en ventilatie",
  "Nutsvoorzieningen en afzonderlijke aansluitingen",
];

function prefillFromUrl() {
  if (typeof window === "undefined") return { address: "", area: "", score: null as number | null, catchId: null as string | null };
  const params = new URLSearchParams(window.location.search);
  const scoreValue = params.get("score")?.trim() ?? "";
  const rawScore = scoreValue ? Number(scoreValue) : Number.NaN;
  const areaValue = params.get("area")?.trim() ?? "";
  return {
    address: params.get("address")?.slice(0, 240) ?? "",
    area: areaValue ? areaValue.slice(0, 12) : "",
    score: Number.isFinite(rawScore) && rawScore >= 0 && rawScore <= 100 ? rawScore : null,
    catchId: params.get("catchId")?.trim().slice(0, 120) || null,
  };
}

function euro(value: number) {
  return new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(value);
}

export function AiArchitectTool() {
  const prefill = useRef(prefillFromUrl()).current;
  const fileInput = useRef<HTMLInputElement>(null);
  const [address, setAddress] = useState(prefill.address);
  const [area, setArea] = useState(prefill.area);
  const [floors, setFloors] = useState("");
  const [budget, setBudget] = useState("");
  const [preset, setPreset] = useState<ArchitectWishPreset>("owner_3x50");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileError, setFileError] = useState("");
  const [result, setResult] = useState<ArchitectResult | null>(null);
  const [feedback, setFeedback] = useState<{ state: "pending" | "success" | "error"; message: string } | null>(null);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (!selectedFile || !selectedFile.type.startsWith("image/")) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    setFileError("");
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    const validation = validateArchitectUpload(file, rightsConfirmed);
    if (!validation.ok) {
      setSelectedFile(null);
      setFileError(validation.message);
      event.currentTarget.value = "";
      return;
    }
    setSelectedFile(file);
  }

  function removeFile() {
    setSelectedFile(null);
    setFileError("");
    if (fileInput.current) fileInput.current.value = "";
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(null);
    setFeedback(null);
    const totalAreaSqm = Number(area);
    if (!Number.isFinite(totalAreaSqm) || totalAreaSqm <= 0) {
      setFeedback({ state: "error", message: "Vul een positieve totale vloeroppervlakte in. Zonder m² is er geen eerlijke variantberekening." });
      return;
    }
    setGenerating(true);
    setFeedback({ state: "pending", message: "De rekenvarianten worden samengesteld…" });
    await new Promise((resolve) => window.setTimeout(resolve, 40));
    const inputData: ArchitectInput = {
      totalAreaSqm,
      floors: floors.trim() ? Number(floors) : null,
      budget: budget.trim() ? Number(budget) : null,
      preset,
    };
    const generated = generateArchitectVariants(inputData);
    setResult(generated);
    setGenerating(false);
    setFeedback(generated.variants.length
      ? { state: "success", message: `${generated.variants.length} rekenvariant(en) gemaakt. Er is geen tekening gegenereerd en geen haalbaarheid vastgesteld.` }
      : { state: "error", message: generated.emptyMessage ?? "Er past geen rekenvariant." });
  }

  const selectedPreset = presetOptions.find((option) => option.id === preset)!;
  return <AppShell>
    <main className="mx-auto min-h-[100dvh] max-w-5xl space-y-5 bg-[#f7f8f5] px-4 py-5 text-[#263b34] sm:px-6 sm:py-9" data-testid="page-ai-architect">
      <header className={`${panel} border-[#d7e2d5] bg-[#f1f6ef]`}>
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-bold text-[#42664e] underline underline-offset-4" data-testid="link-ai-architect-home"><ArrowLeft size={17} /> Terug naar RealEstateX</Link>
        <p className="mono mt-5 text-[10px] uppercase tracking-[.17em] text-[#758679]">RealEstateX · concepttool</p>
        <h1 className="display mt-2 text-3xl font-bold tracking-[-.05em] sm:text-4xl">AI-architect concept</h1>
        <p className="mt-3 max-w-3xl text-base leading-7 text-[#52675a]">Maak op basis van ingevoerde m² enkele rekenkundige indelingsscenario’s. Dit is regelgebaseerde oppervlaktemath, geen AI-beeld- of bouwkundige analyse.</p>
        {prefill.score != null && <p className="mt-3 inline-flex rounded-full bg-white px-3 py-2 text-sm font-bold text-[#315b40]" data-testid="text-prefilled-catch-score">Catch-score als referentie: {prefill.score}/100 · geen punten toegevoegd aan de indelingsvarianten</p>}
        {prefill.catchId && <Link href={`/ai-projectleider-premium?${new URLSearchParams({ catchId: prefill.catchId }).toString()}`} className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-xl border border-[#b48f55] bg-[#f8f0df] px-4 py-3 text-sm font-bold text-[#604c2b]" data-testid="link-ai-architect-premium-project-leader"><ShieldCheck size={16} aria-hidden="true" /> AI Projectleider Premium · PIN vereist</Link>}
        <p className="mt-4 rounded-xl border border-[#c7d7c5] bg-white p-4 text-sm font-semibold leading-6 text-[#3e5844]" data-testid="text-ai-architect-disclaimer">{AI_ARCHITECT_DISCLAIMER}</p>
      </header>

      <form onSubmit={(event) => void generate(event)} className="space-y-5">
        <section className={panel} aria-labelledby="architect-input-title">
          <p className="mono text-[10px] uppercase tracking-[.15em] text-[#758679]">Stap 1 · pand en wensen</p>
          <h2 id="architect-input-title" className="display mt-1 text-2xl font-bold">Wat wil je onderzoeken?</h2>
          {prefill.address && <p className="mt-2 rounded-lg bg-[#f5f7f2] p-3 text-sm" data-testid="text-prefilled-address">Catch-adres: <strong>{prefill.address}</strong></p>}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold sm:col-span-2">Adres of objectnaam · optioneel
              <input value={address} onChange={(event) => setAddress(event.target.value)} maxLength={240} className={input} placeholder="Bijvoorbeeld: Boerenstraat 24, Gorinchem" data-testid="input-architect-address" />
            </label>
            <label className="text-sm font-semibold">Totale vloeroppervlakte (m²) *
              <input required type="number" min="1" max="100000" step="0.1" inputMode="decimal" value={area} onChange={(event) => setArea(event.target.value)} className={input} placeholder="Bijvoorbeeld 290" data-testid="input-architect-area" />
            </label>
            <label className="text-sm font-semibold">Aantal bouwlagen · optioneel
              <input type="number" min="1" max="50" step="1" inputMode="numeric" value={floors} onChange={(event) => setFloors(event.target.value)} className={input} placeholder="Onbekend laten" data-testid="input-architect-floors" />
            </label>
            <label className="text-sm font-semibold sm:col-span-2">Richtbudget · optioneel
              <input type="number" min="0" step="1000" inputMode="numeric" value={budget} onChange={(event) => setBudget(event.target.value)} className={input} placeholder="Onbekend laten" data-testid="input-architect-budget" />
              <span className="mt-1 block text-xs font-normal text-[#758679]">Alleen vergelijken met de indicatieve rekenrange hieronder; geen offerte.</span>
            </label>
          </div>
          <fieldset className="mt-5">
            <legend className="text-sm font-bold">Kies een wens · één tik</legend>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {presetOptions.map((option) => <button key={option.id} type="button" aria-pressed={preset === option.id} onClick={() => setPreset(option.id)} className={`min-h-16 touch-manipulation rounded-xl border p-3 text-left transition-colors ${preset === option.id ? "border-[#719376] bg-[#edf5ed] ring-2 ring-[#719376]/25" : "border-[#dce2d8] bg-white hover:bg-[#f7f8f5]"}`} data-testid={`button-architect-preset-${option.id}`}>
                <span className="block text-sm font-bold">{option.title}</span><span className="mt-1 block text-xs leading-5 text-[#69776b]">{option.detail}</span>
              </button>)}
            </div>
          </fieldset>
        </section>

        <section className={panel} aria-labelledby="architect-upload-title">
          <p className="mono text-[10px] uppercase tracking-[.15em] text-[#758679]">Optioneel · lokale referentie</p>
          <h2 id="architect-upload-title" className="display mt-1 text-xl font-bold">Plattegrond of foto</h2>
          <p className="mt-2 text-sm leading-6 text-[#52675a]">Bestand blijft in deze browser; het wordt niet verstuurd, opgeslagen op een server of door OCR/AI gelezen. Het is alleen een visuele referentie voor jou.</p>
          <label className="mt-4 flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border border-[#dce2d8] bg-[#fafbf9] p-3 text-sm font-semibold">
            <input type="checkbox" checked={rightsConfirmed} onChange={(event) => {
              setRightsConfirmed(event.target.checked);
              if (!event.target.checked) removeFile();
            }} className="mt-0.5 h-5 w-5 accent-[#315b40]" data-testid="checkbox-architect-file-rights" />
            Ik mag deze tekening/foto gebruiken.
          </label>
          <label className={`mt-3 flex min-h-14 items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-3 text-sm font-bold ${rightsConfirmed ? "cursor-pointer border-[#9ab99f] bg-[#f7faf6] text-[#315b40]" : "cursor-not-allowed border-[#dce2d8] bg-[#f5f6f3] text-[#8b948b]"}`}>
            <Upload size={18} /> Kies PDF of afbeelding
            <input ref={fileInput} type="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/gif" disabled={!rightsConfirmed} onChange={chooseFile} className="sr-only" data-testid="input-architect-file" />
          </label>
          <p className="mt-2 text-xs text-[#758679]">Maximaal {formatFileSize(MAX_ARCHITECT_UPLOAD_BYTES)}. Geen Funda-tekeningen ophalen.</p>
          {fileError && <p className="mt-3 text-sm font-semibold text-destructive" role="alert" data-testid="error-architect-file">{fileError}</p>}
          {selectedFile && <div className="mt-4 grid gap-3 rounded-xl border border-[#dce2d8] bg-[#fafbf9] p-3 sm:grid-cols-[minmax(0,220px)_1fr] sm:items-center" data-testid="architect-file-preview">
            {previewUrl ? <img src={previewUrl} alt="Lokale visuele referentie" className="max-h-48 w-full rounded-lg border border-[#e1e4dc] bg-white object-contain" data-testid="img-architect-preview" /> : <div className="grid min-h-28 place-items-center rounded-lg bg-white text-[#52675a]">{selectedFile.type === "application/pdf" ? <FileText size={32} /> : <FileImage size={32} />}</div>}
            <div className="min-w-0"><p className="break-all text-sm font-bold" data-testid="text-architect-file-name">{selectedFile.name}</p><p className="mt-1 text-xs text-[#758679]" data-testid="text-architect-file-size">{formatFileSize(selectedFile.size)} · alleen in deze browser</p><p className="mt-2 text-xs leading-5 text-[#758679]">De berekening gebruikt dit bestand niet.</p><button type="button" onClick={removeFile} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#d8c9c2] px-3 text-sm font-bold text-[#89584d]" data-testid="button-remove-architect-file"><Trash2 size={15} /> Verwijderen</button></div>
          </div>}
        </section>

        <section className={`${panel} border-[#cbdac9]`}>
          <p className="text-sm leading-6 text-[#52675a]">Rekenaanname: {COMMON_AREA_PERCENT}% van het totale oppervlak gaat eerst af voor algemene delen/ontsluiting. Kosten zijn indicatief €{COST_PER_USABLE_SQM_LOW.toLocaleString("nl-NL")}–€{COST_PER_USABLE_SQM_HIGH.toLocaleString("nl-NL")} per bruikbare m². Onbekende vergunning-, funderings-, asbest- en installatiekosten zijn uitgesloten.</p>
          <button type="submit" disabled={generating} className="mt-4 inline-flex min-h-16 w-full touch-manipulation items-center justify-center gap-3 rounded-xl bg-[#315b40] px-5 py-4 text-lg font-bold text-white shadow-md transition hover:bg-[#254a33] disabled:cursor-wait disabled:opacity-65 sm:w-auto sm:min-w-80" aria-busy={generating} data-testid="button-generate-architect-variants">
            {generating ? <LoaderCircle size={22} className="animate-spin" /> : <Sparkles size={22} />}
            {generating ? "Varianten worden berekend…" : "Genereer conceptvarianten"}
          </button>
          {feedback && <p className={`mt-3 rounded-xl border p-3 text-sm font-semibold leading-6 ${feedback.state === "error" ? "border-destructive/30 bg-destructive/5 text-destructive" : feedback.state === "pending" ? "border-[#dce2d8] bg-white text-[#52675a]" : "border-[#c9dccb] bg-white text-[#315b40]"}`} role={feedback.state === "error" ? "alert" : "status"} data-state={feedback.state} data-testid="feedback-architect-generate">{feedback.message}</p>}
        </section>
      </form>

      {result && <section className="space-y-4" aria-labelledby="architect-results-title" data-testid="architect-results">
        <div className={panel}>
          <p className="mono text-[10px] uppercase tracking-[.15em] text-[#758679]">Stap 2 · rekenuitkomst</p>
          <h2 id="architect-results-title" className="display mt-1 text-2xl font-bold">Conceptvarianten{address.trim() ? ` · ${address.trim()}` : ""}</h2>
          <p className="mt-2 text-sm text-[#52675a]">Totaal {result.totalAreaSqm.toLocaleString("nl-NL")} m² − {result.commonAreaSqm.toLocaleString("nl-NL")} m² algemene ruimte ({result.commonAreaPercent}%) = {result.usableAreaSqm.toLocaleString("nl-NL")} m² bruikbaar.</p>
          <p className="mt-2 rounded-lg bg-[#f5f7f2] p-3 text-xs leading-5 text-[#637166]">Ruimtelijke fit is alleen het aandeel bruikbare m² dat de variant indeelt. Onbekende vergunningen, risico’s en gebouwgegevens krijgen geen punten; dit is geen investeringsscore.</p>
          {result.notices.map((notice) => <p key={notice} className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950" role="status">{notice}</p>)}
          {result.emptyMessage && <p className="mt-4 rounded-xl border border-dashed border-[#d5dbd2] p-4 text-sm leading-6 text-[#637166]" data-testid="empty-architect-variants">{result.emptyMessage}</p>}
          {result.variants.length > 0 && <div className="mt-4 grid gap-3 lg:grid-cols-3">{result.variants.map((variant, index) => <article key={variant.id} className="rounded-2xl border border-[#dce2d8] bg-[#fcfdfb] p-4" data-testid={`architect-variant-${index + 1}`}>
            <p className="mono text-[10px] uppercase tracking-[.14em] text-[#758679]">Variant {index + 1}</p>
            <h3 className="display mt-1 text-lg font-bold">{variant.title}</h3>
            <p className="mt-2 rounded-lg bg-[#edf5ed] p-2 text-sm font-bold text-[#315b40]" data-testid={`architect-fit-${index + 1}`}>m²-fit: {variant.fitScore}% · alleen ruimtebenutting</p>
            <ul className="mt-3 space-y-2">{variant.units.map((unit) => <li key={unit.label} className="rounded-lg border border-[#e5e8e1] bg-white p-2.5 text-sm" data-testid={`architect-unit-${index + 1}-${unit.label.replaceAll(" ", "-").toLowerCase()}`}><strong>{unit.label}: {unit.areaSqm.toLocaleString("nl-NL")} m²</strong><span className="mt-1 block text-xs leading-5 text-[#758679]">{unit.intendedUse}</span></li>)}</ul>
            <p className="mt-3 text-xs font-semibold">Ingedeeld {variant.allocatedAreaSqm} m² · over {variant.remainingUsableAreaSqm} m²</p>
            <ul className="mt-2 space-y-1 text-xs leading-5 text-[#637166]">{variant.reasons.map((reason) => <li key={reason}>• {reason}</li>)}</ul>
            <div className="mt-3 rounded-lg border border-[#e5e8e1] bg-white p-3">
              <p className="text-xs font-bold">Kostenindicatie · geen offerte</p>
              <p className="mt-1 text-sm font-bold" data-testid={`architect-cost-${index + 1}`}>{euro(variant.estimatedCostLow)}–{euro(variant.estimatedCostHigh)}</p>
              <p className="mt-1 text-[11px] leading-4 text-[#758679]">Bruikbare m² × €{COST_PER_USABLE_SQM_LOW.toLocaleString("nl-NL")}–€{COST_PER_USABLE_SQM_HIGH.toLocaleString("nl-NL")}/m². Vergunning, fundering, asbest en installaties uitgesloten.{budget.trim() ? ` Budgetvergelijking: ${variant.budgetStatus === "within_range" ? "binnen deze indicatieve range" : variant.budgetStatus === "over_range" ? "budget onder de indicatieve range" : "budget overlapt de indicatieve range"}.` : ""}</p>
            </div>
          </article>)}</div>}
        </div>
        {result.variants.length > 0 && <div className={panel}>
          <h2 className="display text-xl font-bold">Controleer dit vóór elk vervolg</h2>
          <p className="mt-1 text-sm leading-6 text-[#758679]">Deze punten zijn niet onderzocht of goedgekeurd door de tool.</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">{riskChecks.map((risk) => <li key={risk} className="flex min-h-12 items-start gap-2 rounded-lg bg-[#f7f8f5] p-3 text-sm leading-5"><span aria-hidden="true" className="mt-0.5 inline-grid h-4 w-4 shrink-0 place-items-center rounded border border-[#aab5a8]" />{risk}</li>)}</ul>
        </div>}
        <p className="rounded-xl border border-[#c7d7c5] bg-[#f1f6ef] p-4 text-sm font-semibold leading-6 text-[#3e5844]" data-testid="text-ai-architect-results-disclaimer">{result.disclaimer}</p>
        <p className="text-xs leading-5 text-[#758679]" data-testid="text-ai-architect-analysis-limit">Geen OCR, beeldherkenning, echte plattegrond of AI-modelaanroep. De tekening is alleen lokaal zichtbaar als referentie. Dit resultaat gebruikt alleen de ingevulde m², bouwlagen, wens en optioneel budget.</p>
      </section>}
      {!result && <p className="sr-only" aria-live="polite" data-testid="architect-preset-status">Gekozen wens: {selectedPreset.title}</p>}
    </main>
  </AppShell>;
}

export function AiArchitectPage() {
  return <AiArchitectTool />;
}
