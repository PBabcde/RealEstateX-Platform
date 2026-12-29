import { ArrowUpRight, CircleHelp } from "lucide-react";
import { Link } from "wouter";
import type {
  PropertyEnrichmentAreaSummary,
  PropertyEnrichmentFieldEvidence,
  PropertyEnrichmentItem,
  PropertyEnrichmentResponse,
} from "@workspace/api-client-react";

const euro = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const number = new Intl.NumberFormat("nl-NL", { maximumFractionDigits: 2 });

export function CatchEnrichmentResults({ result }: { result: PropertyEnrichmentResponse }) {
  return <section
    className="mt-4 space-y-3"
    aria-live="polite"
    data-testid="property-enrichment-results"
  >
    <p className="rounded-lg bg-white/70 px-3 py-2 text-xs leading-5 text-[#52675a]" role="status" data-testid="property-enrichment-summary">
      {result.message}
    </p>
    <div className="grid gap-2 sm:grid-cols-2" data-testid="property-enrichment-source-states">
      {result.sourceStates.map((source) => <div key={source.provider} className="rounded-lg border border-[#d9e2d8] bg-white px-3 py-2 text-[10px]" data-status={source.status}>
        <p className="font-bold text-[#40584a]">{source.provider} · {sourceStatusLabel(source.status)}</p>
        <p className="mt-1 leading-4 text-[#68766b]">{source.message}</p>
      </div>)}
    </div>
    {result.areaSummaries.length > 0 && <section className="rounded-xl border border-[#d2ddd2] bg-white p-4" data-testid="property-enrichment-area-summary">
      <p className="mono text-[9px] font-semibold uppercase tracking-[.15em] text-[#6b806e]">Gebiedsinformatie · geen objectenlijst</p>
      <p className="mt-1 text-[10px] leading-4 text-[#68766b]">Alleen officiële straat- of gebiedsvermeldingen zijn getoond. Er zijn geen panden, gebouwtotalen, koop-/verhuurstatus of prijzen uit deze streek afgeleid.</p>
      <div className="mt-3 space-y-2">
        {result.areaSummaries.map((summary, index) => <AreaSummaryCard key={`${summary.kind}-${summary.name}-${index}`} summary={summary} index={index} />)}
      </div>
    </section>}
    {result.results.map((item, index) => <EnrichedPropertyCard key={`${item.address}-${index}`} item={item} index={index} />)}
    <p className="text-[10px] leading-5 text-[#68766b]">
      Dit zijn geregistreerde BAG-adressen, geen aanbodmeldingen. Vraagprijs, energielabel en WOZ zijn onbekend zolang daar geen toegestane bron voor is gekoppeld.
    </p>
  </section>;
}

function AreaSummaryCard({ summary, index }: { summary: PropertyEnrichmentAreaSummary; index: number }) {
  return <article className="rounded-lg border border-[#e1e7e0] bg-[#fbfcfa] p-3" data-testid={`area-summary-${index}`}>
    <p className="text-[9px] font-semibold uppercase tracking-[.1em] text-[#829087]">{areaKindLabel(summary.kind)}</p>
    <h3 className="mt-1 text-sm font-bold text-[#33483c]">{summary.name}</h3>
    {(summary.municipality || summary.province) && <p className="mt-1 text-[10px] text-[#748177]">
      {[summary.municipality, summary.province].filter(Boolean).join(" · ")}
    </p>}
    <p className="mt-2 text-[10px] leading-4 text-[#68766b]">
      “{summary.citationExcerpt}” · {summary.sourceName} · {new Date(summary.retrievedAt).toLocaleString("nl-NL")}
    </p>
    <a href={summary.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-8 items-center text-[10px] font-semibold text-[#315c45] underline">
      Open PDOK-bron
    </a>
  </article>;
}

function EnrichedPropertyCard({ item, index }: { item: PropertyEnrichmentItem; index: number }) {
  const evidenceEntries = Object.entries(item.evidence);
  return <article className="rounded-xl border border-[#d2ddd2] bg-white p-4 sm:p-5" data-testid={`enriched-property-${index}`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="mono text-[9px] font-semibold uppercase tracking-[.15em] text-[#6b806e]">Privéresultaat · openbare adresgegevens</p>
        <h3 className="mt-1 text-sm font-bold text-[#33483c]" data-testid={`enriched-property-title-${index}`}>{item.address}</h3>
        <p className="mt-1 text-[10px] text-[#748177]">{item.municipality} · geen koop- of verhuurstatus beschikbaar</p>
      </div>
      <p className="rounded-full bg-[#edf4ef] px-3 py-1.5 text-[10px] font-bold text-[#315c45]" data-testid={`enriched-property-score-${index}`}>
        Eli-score: {item.score.positivePoints} pluspunten · {item.score.knownCriteria}/{item.score.totalCriteria} bekend
      </p>
    </div>

    <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
      <Fact label="Adres / plaats" value={item.address} />
      <Fact label="Vraagprijs" value={item.askingPriceEur == null ? "Onbekend" : euro.format(item.askingPriceEur)} />
      <Fact label="BAG-oppervlakte VBO" value={item.floorAreaSqm == null ? "Onbekend" : `${number.format(item.floorAreaSqm)} m²`} />
      <Fact label="Energielabel" value={item.energyLabel ?? "Onbekend"} />
      <Fact label="Bouwjaar" value={item.buildYear == null ? "Onbekend" : String(item.buildYear)} />
      <Fact label="WOZ" value={item.wozValueEur == null ? "Onbekend" : euro.format(item.wozValueEur)} />
      <Fact label="BAG-gebruiksdoel" value={item.usePurposes.length ? item.usePurposes.join(", ") : "Onbekend"} />
      <Fact label="BAG-pandstatus" value={item.buildingStatus ?? "Onbekend"} />
    </div>

    <p className="mt-3 text-xs font-semibold text-[#40584a]">
      Onbekende gegevens blijven onbekend en leveren geen positieve punten op.
    </p>
    <details className="mt-2 rounded-lg border border-[#e1e7e0] bg-[#fbfcfa] px-3 py-2" data-testid={`enriched-property-evidence-${index}`}>
      <summary className="cursor-pointer text-[10px] font-bold text-[#536a58]">Toon criteria, bronnen en ophaaltijd</summary>
      <ul className="mt-2 space-y-2">
        {item.criteria.map((criterion) => <li key={criterion.key} className="border-t border-[#e7ebe5] pt-2 text-[10px]">
          <p className="font-semibold text-[#40584a]">{criterion.label} · {criterion.status === "match" ? "bron-onderbouwd pluspunt" : criterion.status === "mismatch" ? "niet passend volgens bron" : "onbekend"}</p>
          {criterion.evidence && <Evidence evidence={criterion.evidence} />}
        </li>)}
        {evidenceEntries.map(([key, evidence]) => <li key={key} className="border-t border-[#e7ebe5] pt-2 text-[10px]">
          <p className="font-semibold text-[#40584a]">{fieldLabel(key)} · {evidence.value}</p>
          <Evidence evidence={evidence} />
        </li>)}
      </ul>
    </details>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#e4e9e3] pt-3">
      <p className="inline-flex items-start gap-1.5 text-[10px] leading-4 text-[#68766b]">
        <CircleHelp size={13} className="mt-0.5 shrink-0" /> Geen aanbod is opgehaald, opgeslagen, gepubliceerd of gecontacteerd.
      </p>
      <Link href="/golden-profiel" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#edf4ef] px-3 text-[10px] font-bold text-[#315c45]" data-testid={`link-enriched-golden-${index}`}>
        Golden vergelijken <ArrowUpRight size={12} />
      </Link>
    </div>
  </article>;
}

function Evidence({ evidence }: { evidence: PropertyEnrichmentFieldEvidence }) {
  return <p className="mt-0.5 leading-4 text-[#68766b]">
    “{evidence.citationExcerpt}” · {evidence.sourceName} · {new Date(evidence.retrievedAt).toLocaleString("nl-NL")}
    {" · "}<a href={evidence.sourceUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline">bron</a>
  </p>;
}

function Fact({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg bg-[#f5f7f2] p-3">
    <p className="text-[9px] uppercase tracking-[.1em] text-[#829087]">{label}</p>
    <p className="mt-1 break-words text-xs font-semibold text-[#40584a]" data-testid={`enriched-fact-${label.toLowerCase().replaceAll(" ", "-")}`}>{value}</p>
  </div>;
}

function sourceStatusLabel(status: string): string {
  switch (status) {
    case "active": return "actief";
    case "empty": return "leeg";
    case "unavailable": return "tijdelijk onbereikbaar";
    case "partial": return "gedeeltelijk";
    default: return "niet geraadpleegd";
  }
}

function areaKindLabel(kind: PropertyEnrichmentAreaSummary["kind"]): string {
  switch (kind) {
    case "street": return "Straat in PDOK";
    case "place": return "Woonplaats in PDOK";
    case "municipality": return "Gemeente in PDOK";
    case "province": return "Provincie in PDOK";
  }
}

function fieldLabel(key: string): string {
  switch (key) {
    case "address": return "Adres";
    case "municipality": return "Gemeente";
    case "floorAreaSqm": return "BAG-oppervlakte";
    case "buildYear": return "Bouwjaar";
    case "usePurposes": return "BAG-gebruiksdoel";
    case "buildingStatus": return "BAG-pandstatus";
    case "cbsAreaContext": return "CBS-buurtcontext";
    default: return key;
  }
}
