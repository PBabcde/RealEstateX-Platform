import { useMemo, useState, type FormEvent } from "react";
import {
  getListHomepageCatchesQueryKey,
  useLookupPropertyEnrichment,
  useListHomepageCatches,
  type PropertyEnrichmentResponse,
} from "@workspace/api-client-react";
import { ArrowUpRight, CheckCircle2, CircleHelp, LoaderCircle, Search, Trash2 } from "lucide-react";
import { Link } from "wouter";
import {
  createPrivateQuickCatchResult,
  validateQuickCatchInput,
  type PrivateQuickCatchResult,
} from "@/lib/catch-quick-start";
import { CatchEnrichmentResults } from "./catch-enrichment-results";
import {
  createDefaultGoldenProfile,
  GOLDEN_PROFILE_STORAGE_KEY,
  parseGoldenProfile,
} from "@/lib/catch-golden";

const inputClass = "min-h-16 w-full rounded-xl border border-[#d1d9d0] bg-white px-4 text-base text-[#263b34] outline-none transition placeholder:text-[#89958b] focus:border-[#52765d] focus:ring-2 focus:ring-[#52765d]/15";
const euro = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

export function CatchQuickStart() {
  const catches = useListHomepageCatches({
    query: { retry: false, queryKey: getListHomepageCatchesQueryKey() },
  });
  const enrichmentLookup = useLookupPropertyEnrichment();
  const published = useMemo(() => catches.data ?? [], [catches.data]);
  const [value, setValue] = useState("");
  const [result, setResult] = useState<PrivateQuickCatchResult | null>(null);
  const [enriched, setEnriched] = useState<PropertyEnrichmentResponse | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitState, setSubmitState] = useState<"idle" | "pending" | "ready" | "empty" | "error" | "unfetched">("idle");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitState("pending");
    setError("");
    setNotice("");
    setResult(null);
    setEnriched(null);
    if (catches.isLoading) {
      setSubmitState("error");
      setNotice("Gepubliceerde Catch-gegevens worden nog geladen.");
      return;
    }
    const validation = validateQuickCatchInput(value);
    if (!validation.ok) {
      setSubmitState("error");
      setError(validation.message);
      return;
    }
    let profile = createDefaultGoldenProfile();
    try {
      profile = parseGoldenProfile(window.localStorage.getItem(GOLDEN_PROFILE_STORAGE_KEY)) ?? profile;
    } catch {
      // The quick result remains usable when browser storage is unavailable.
    }
    const next = createPrivateQuickCatchResult(value, published, profile);
    if (!next) {
      setSubmitState("error");
      setError("Dit resultaat kon niet worden gemaakt. Controleer de invoer.");
      return;
    }
    const query = value.trim();
    setValue("");
    if (next.match) {
      setResult(next);
      setSubmitState("ready");
      setNotice("Er is een exacte match met bestaande gepubliceerde Catch-data gevonden.");
      return;
    }
    if (next.kind === "https_url") {
      setResult(next);
      setSubmitState("unfetched");
      setNotice("Deze link is niet opgehaald. Alleen een adres of plaats wordt naar de openbare adresdienst gestuurd.");
      return;
    }
    setNotice("De locatie wordt alleen voor deze controle naar PDOK gestuurd en niet door RealEstateX bewaard of gelogd.");
    try {
      const response = await enrichmentLookup.mutateAsync({ data: { query } });
      setEnriched(response);
      if (response.status === "unavailable") {
        setSubmitState("error");
        setError("PDOK/BAG kon geen gegevens leveren door een tijdelijke service- of verbindingsfout. Dit is geen lege zoekuitkomst; niet opgehaalde kenmerken blijven onbekend.");
      } else {
        setSubmitState(response.status === "empty" ? "empty" : response.status === "unsupported" ? "unfetched" : "ready");
      }
    } catch {
      setResult(next);
      setSubmitState("error");
      setError("PDOK/BAG kon niet worden geraadpleegd. Dit is een verbindingsfout, geen lege zoekuitkomst.");
    }
  }

  function clearResult() {
    setResult(null);
    setEnriched(null);
    setSubmitState("idle");
    setNotice("Het resultaat is van dit scherm verwijderd.");
  }

  return <section
    className="mx-auto mb-5 max-w-7xl rounded-2xl border border-[#cdd9cf] bg-[#e9f0e9] p-5 shadow-[0_10px_30px_rgba(41,61,53,.05)] sm:p-7"
    aria-labelledby="quick-catch-title"
    data-testid="section-quick-catch-start"
  >
    <div className="mx-auto max-w-5xl">
      <div>
        <p className="mono text-[10px] font-semibold uppercase tracking-[.16em] text-[#64806d]">Zoeken op bron-onderbouwde gegevens</p>
        <h2 id="quick-catch-title" className="display mt-2 text-2xl font-bold tracking-[-.04em] text-[#263b34] sm:text-3xl">Zoek op straat, plaats of omgeving</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[#637568]">Vul een adres, straat, centrum, stad of streek in. De zoekfunctie vergelijkt eerst gepubliceerde Catch-items en raadpleegt daarna officiële Nederlandse adres- en gebiedsgegevens via PDOK/BAG. Aanbodpagina’s worden niet opgehaald.</p>
      </div>
      <form onSubmit={submit} className="mt-4 rounded-2xl border border-[#d6dfd6] bg-[#f8fbf7] p-3 sm:p-4" data-testid="form-quick-catch">
        <label htmlFor="quick-catch-input" className="sr-only">Zoek op straat, plaats of omgeving</label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="quick-catch-input"
            value={value}
            onChange={(event) => { setValue(event.target.value); setSubmitState("idle"); }}
            className={inputClass}
            maxLength={240}
            autoComplete="off"
            placeholder="Zoek op straat, plaats of omgeving"
            aria-describedby="quick-catch-privacy"
            aria-label="Zoek op straat, plaats of omgeving"
            data-testid="input-quick-catch"
          />
          <button type="submit" disabled={catches.isLoading || enrichmentLookup.isPending} aria-busy={catches.isLoading || enrichmentLookup.isPending} className="inline-flex min-h-16 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#29483a] px-6 text-sm font-bold text-[#f7f4eb] transition hover:bg-[#20392e] disabled:cursor-wait disabled:opacity-65" data-testid="button-quick-catch-submit">
            {catches.isLoading || enrichmentLookup.isPending || submitState === "pending"
              ? <><LoaderCircle size={17} className="animate-spin" /> Gegevens laden</>
              : submitState === "ready"
                ? <><CheckCircle2 size={17} /> Resultaat klaar</>
                : submitState === "empty"
                  ? <><CircleHelp size={17} /> Geen match</>
                  : submitState === "error"
                    ? <><CircleHelp size={17} /> Zoeken mislukt</>
                    : submitState === "unfetched"
                      ? <><CircleHelp size={17} /> Link niet opgehaald</>
                      : <><Search size={17} /> Zoek</>}
          </button>
        </div>
        <p id="quick-catch-privacy" className="mt-2 text-[10px] leading-4 text-[#718072]">PDOK/BAG levert adres- en gebouwregistraties, geen koop- of verhuuraanbod. RealEstateX slaat de zoekinvoer niet op; er is geen aanbodconnector actief.</p>
        {catches.isLoading && <p className="mt-2 inline-flex items-center gap-1.5 text-[10px] text-[#718072]" role="status" data-testid="status-quick-catch-data"><LoaderCircle size={12} className="animate-spin" /> Gepubliceerde brongegevens laden…</p>}
        {catches.isError && <p className="mt-2 text-[10px] text-[#8a5c4f]" role="status" data-testid="error-quick-catch-data">Gepubliceerde gegevens zijn niet beschikbaar; dit resultaat blijft onbekend.</p>}
        {enrichmentLookup.isPending && <p className="mt-2 text-xs text-[#637568]" role="status" data-testid="status-property-enrichment">PDOK/BAG wordt geraadpleegd…</p>}
        {error && <p className="mt-2 text-xs font-semibold text-[#8a5146]" role="alert" data-testid="error-quick-catch-input">{error}</p>}
      </form>
    </div>

    {notice && <p className="mt-3 text-[10px] text-[#637568]" role="status" data-testid="status-quick-catch-storage">{notice}</p>}
    {result && <QuickCatchResult result={result} onClear={clearResult} />}
    {enriched && <CatchEnrichmentResults result={enriched} />}
  </section>;
}

function QuickCatchResult({ result, onClear }: { result: PrivateQuickCatchResult; onClear: () => void }) {
  const match = result.match;
  const matchedCriteria = match?.golden.criteria.filter((item) => item.status === "match") ?? [];
  const unknownCriteria = match?.golden.criteria.filter((item) => item.status === "unknown") ?? [];
  const hasScorableGoldenFacts = Boolean(match?.golden.criteria.some(
    (item) => item.status === "match" || item.status === "mismatch",
  ));
  return <div className="mt-4 rounded-xl border border-[#d2ddd2] bg-white p-4 sm:p-5" data-testid="quick-catch-result">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="mono text-[9px] font-semibold uppercase tracking-[.15em] text-[#6b806e]">Privéresultaat · alleen deze browser</p>
        <h3 className="mt-1 text-sm font-bold text-[#33483c]" data-testid="quick-catch-result-title">{match?.title ?? result.input}</h3>
        <p className="mt-1 text-[10px] text-[#748177]">
        {match ? "Exacte match met een gepubliceerde Catch" : result.kind === "https_url" ? "Link door jou aangeleverd · niet opgehaald of gecontroleerd" : "Locatie · niet aan een gepubliceerde Catch gekoppeld"}
        </p>
      </div>
      <button type="button" onClick={onClear} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#d7ddd5] px-3 text-[10px] font-semibold text-[#617267]" data-testid="button-clear-quick-catch">
        <Trash2 size={13} /> Verwijder
      </button>
    </div>
    {match ? <>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <Fact label="Adres / plaats" value={match.address?.trim() || match.location || "Onbekend"} />
        <Fact label="Vraagprijs" value={match.askingPrice == null ? "Onbekend" : euro.format(match.askingPrice)} />
        <Fact label="Woonoppervlak" value={match.floorAreaSqm == null ? "Onbekend" : `${new Intl.NumberFormat("nl-NL", { maximumFractionDigits: 2 }).format(match.floorAreaSqm)} m²`} />
        <Fact label="Energielabel" value={match.energyLabel ?? "Onbekend"} />
        <Fact label="Golden-score" value={!hasScorableGoldenFacts || match.golden.score == null ? "Niet te scoren" : `${match.golden.score}% · ${match.golden.earnedPoints} punten`} />
      </div>
      <p className="mt-3 text-xs font-semibold text-[#40584a]" data-testid="quick-catch-eli-score">
        {match.eliCriteria.knownCount === 0
          ? "Eli-criteria: geen bron-onderbouwde kenmerken om te scoren."
          : `Eli-criteria: ${match.eliCriteria.positiveCount} bevestigde pluspunten uit ${match.eliCriteria.knownCount} bekende kenmerken.`}
        {" "}Onbekend levert geen punten op.
      </p>
      <details className="mt-2 rounded-lg border border-[#e1e7e0] bg-[#fbfcfa] px-3 py-2" data-testid="details-quick-catch-eli-criteria">
        <summary className="cursor-pointer text-[10px] font-bold text-[#536a58]">Toon criteria, status en broncitaten</summary>
        <ul className="mt-2 space-y-2">
          {match.eliCriteria.criteria.map((criterion) => <li key={criterion.key} className="border-t border-[#e7ebe5] pt-2 text-[10px]" data-testid={`quick-catch-criterion-${criterion.key}`}>
            <p className="font-semibold text-[#40584a]">{criterion.label} · {criterion.status === "match" ? "onderbouwd signaal" : criterion.status === "mismatch" ? "niet passend volgens bron" : "onbekend"}</p>
            {criterion.value && <p className="mt-0.5 text-[#68766b]">{criterion.value} · “{criterion.citationExcerpt}” · <a href={match.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline">bron</a></p>}
          </li>)}
        </ul>
      </details>
      <p className="mt-3 text-[10px] leading-5 text-[#66766a]" data-testid="quick-catch-score-explanation">
        {matchedCriteria.length
          ? `Bron-onderbouwde matches: ${matchedCriteria.map((item) => item.label).join(", ")}.`
          : "Nog geen bron-onderbouwde matches; onbekend krijgt geen positieve punten."}
        {unknownCriteria.length > 0 && ` ${unknownCriteria.length} criteria blijven onbekend.`}
      </p>
      <p className="mt-2 text-[10px] text-[#66766a]">Bron: <a href={match.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline" data-testid="quick-catch-match-source">{match.sourceLabel}</a></p>
    </> : <>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5" data-testid="quick-catch-unknown-fields">
        <Fact label="Adres / plaats" value="Onbekend" />
        <Fact label="Vraagprijs" value="Onbekend" />
        <Fact label="Woonoppervlak" value="Onbekend" />
        <Fact label="Energielabel" value="Onbekend" />
        <Fact label="Golden-score" value="Niet te scoren" />
      </div>
      <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-[#68766b]" data-testid="quick-catch-score-explanation">
        <CircleHelp size={15} className="mt-0.5 shrink-0" />
        {result.scoreExplanation}
      </p>
      {result.sourceUrl && <p className="mt-2 text-[10px] text-[#66766a]">Aangeleverde link: <a href={result.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline" data-testid="quick-catch-user-link">open zelf</a></p>}
    </>}
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#e4e9e3] pt-3">
      <p className="inline-flex items-center gap-1.5 text-[10px] text-[#68766b]"><CheckCircle2 size={13} /> Geen object gepubliceerd, contact gelegd of bod gedaan.</p>
      <Link href="/golden-profiel" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#edf4ef] px-3 text-[10px] font-bold text-[#315c45]" data-testid="link-quick-catch-golden">
        Golden vergelijken <ArrowUpRight size={12} />
      </Link>
    </div>
  </div>;
}

function Fact({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg bg-[#f5f7f2] p-3"><p className="text-[9px] uppercase tracking-[.1em] text-[#829087]">{label}</p><p className="mt-1 text-xs font-semibold text-[#40584a]" data-testid={`quick-catch-fact-${label.toLowerCase()}`}>{value}</p></div>;
}
