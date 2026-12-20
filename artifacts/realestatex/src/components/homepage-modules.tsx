import { useMemo, useState } from "react";
import {
  type HomepageCatch,
  getListHomepageCatchesQueryKey,
  useListHomepageCatches,
} from "@workspace/api-client-react";
import { ArrowDownRight, ArrowUpRight, Search, ShieldCheck } from "lucide-react";
import { Link } from "wouter";
import {
  createDefaultGoldenProfile,
  rankGoldenCatches,
  scoreGoldenMatch,
  type GoldenCatchFilter,
} from "@/lib/catch-golden";

const euro = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const dateFormatter = new Intl.DateTimeFormat("nl-NL", { dateStyle: "medium" });
const filterClass = "mt-1.5 w-full rounded-xl border border-[#d7d8ce] bg-[#fffefa] px-3.5 py-3 text-sm text-[#273c36] outline-none transition focus:border-[#537963] focus:ring-2 focus:ring-[#537963]/15";

type Ring = "all" | "ring1" | "ring2" | "ring3";
type Region = "all" | "vlaanderen" | "portugal" | "panama";

export function HomepageCatchOfTheDay() {
  const query = useListHomepageCatches({
    query: { retry: false, queryKey: getListHomepageCatchesQueryKey() },
  });
  const [search, setSearch] = useState("");
  const [ring, setRing] = useState<Ring>("all");
  const [region, setRegion] = useState<Region>("all");
  const [ownerEnteredOnly, setOwnerEnteredOnly] = useState(false);
  const [matchFilter, setMatchFilter] = useState<GoldenCatchFilter>("all");

  const published = useMemo(() => (query.data ?? []).filter((item) => item.isActive), [query.data]);
  const results = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("nl-NL");
    const filtered = published.filter((item) => {
      const text = [item.title, item.summary, item.location, item.propertyType, item.sourceLabel]
        .filter(Boolean).join(" ").toLocaleLowerCase("nl-NL");
      if (needle && !text.includes(needle)) return false;
      if (ring !== "all" && item.searchRing !== ring) return false;
      if (ring === "ring3" && region !== "all" && item.ring3Region !== region) return false;
      if (ownerEnteredOnly && !item.ownerEntered) return false;
      return true;
    });
    return rankGoldenCatches(filtered, createDefaultGoldenProfile())
      .filter(({ match }) => matchFilter === "all" ||
        (matchFilter === "matches"
          ? !match.criteria.some((item) => item.status === "mismatch" || item.status === "unknown")
          : match.criteria.some((item) => item.status === "mismatch" || item.status === "unknown")));
  }, [published, search, ring, region, ownerEnteredOnly, matchFilter]);

  return (
    <section className="overflow-hidden rounded-[1.75rem] border border-[#ded9ca] bg-[#f7f4eb] shadow-[0_16px_45px_rgba(43,58,47,.07)]" aria-labelledby="catch-of-day-title" data-testid="section-catch-of-the-day">
      <div className="grid gap-6 border-b border-[#e4dfd2] px-5 py-6 sm:px-8 sm:py-8 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <p className="mono flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.18em] text-[#71836d]"><span className="h-1.5 w-1.5 rounded-full bg-[#6f8b69]" /> Catch · gepubliceerd</p>
          <h2 id="catch-of-day-title" className="display mt-3 text-3xl font-bold tracking-[-.055em] text-[#263b34] sm:text-4xl">Kandidaten, met de feiten erbij.</h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#68766b]">Handmatig ingevoerd en pas zichtbaar na expliciete publicatie. Wat niet is ingevuld, blijft onbekend. Bronnen worden alleen getoond als ze zijn opgegeven.</p>
        </div>
        <Link href="/golden-profiel" className="inline-flex w-fit items-center gap-2 rounded-xl bg-[#2b493b] px-4 py-3 text-xs font-bold text-[#f7f4eb] transition hover:bg-[#20392e]" data-testid="link-catches-golden-profile">
          Vergelijk met Golden <ArrowDownRight size={14} />
        </Link>
      </div>

      <div className="px-5 py-5 sm:px-8">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
          <label className="text-[11px] font-bold text-[#65756a]">Zoek in kandidaten
            <span className="relative block"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#809087]" /><input value={search} onChange={(event) => setSearch(event.target.value)} className={`${filterClass} pl-9`} placeholder="Titel, plaats, omschrijving…" data-testid="public-catch-filter-text" /></span>
          </label>
          <label className="text-[11px] font-bold text-[#65756a]">Zoekring
            <select value={ring} onChange={(event) => { setRing(event.target.value as Ring); if (event.target.value !== "ring3") setRegion("all"); }} className={filterClass} data-testid="public-catch-filter-ring">
              <option value="all">Alle zoekringen</option><option value="ring1">Ring 1 · Gorinchem e.o.</option><option value="ring2">Ring 2 · Het Gooi</option><option value="ring3">Ring 3 · internationaal</option>
            </select>
          </label>
          <label className="text-[11px] font-bold text-[#65756a]">Regio Ring 3
            <select value={region} onChange={(event) => setRegion(event.target.value as Region)} disabled={ring !== "ring3"} className={`${filterClass} disabled:opacity-50`} data-testid="public-catch-filter-region">
              <option value="all">Alle regio’s</option><option value="vlaanderen">Vlaanderen</option><option value="portugal">Portugal</option><option value="panama">Panama</option>
            </select>
          </label>
          <label className="text-[11px] font-bold text-[#65756a]">Golden-status
            <select value={matchFilter} onChange={(event) => setMatchFilter(event.target.value as GoldenCatchFilter)} className={filterClass} data-testid="select-public-catch-filter">
              <option value="all">Alle statussen</option><option value="matches">Geen bekende afwijking</option><option value="review">Afwijking of onbekend</option>
            </select>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#596c60]">
            <input type="checkbox" checked={ownerEnteredOnly} onChange={(event) => setOwnerEnteredOnly(event.target.checked)} className="h-4 w-4 accent-[#51755d]" data-testid="public-catch-filter-owner-entered" />
            Alleen door eigenaar ingevoerd
          </label>
          <p className="mono text-[10px] text-[#78847a]" data-testid="status-public-catch-count">{query.isSuccess ? `${results.length} van ${published.length} gepubliceerd` : "Gepubliceerde kandidaten"}</p>
        </div>

        {query.isLoading ? <div className="mt-5 grid gap-3 md:grid-cols-2" role="status" aria-label="Gepubliceerde kandidaten laden"><div className="skeleton h-72 rounded-2xl" /><div className="skeleton h-72 rounded-2xl" /></div>
          : query.isError ? <div className="mt-5 rounded-2xl border border-[#dfc9be] bg-[#fbf2ed] p-5 text-sm text-[#805b4a]" role="alert" data-testid="error-public-catch"><p>De gepubliceerde kandidaten konden niet worden geladen. Dit is een laadfout, geen lege zoekuitkomst.</p><button onClick={() => query.refetch()} className="mt-3 rounded-lg border border-[#cba99a] px-3 py-2 text-xs font-bold" data-testid="button-retry-public-catch">Opnieuw proberen</button></div>
            : published.length === 0 ? <div className="mt-5 rounded-2xl border border-dashed border-[#d4d0c3] bg-[#fbfaf5] p-7" data-testid="empty-public-catches"><p className="mono text-[10px] uppercase tracking-[.16em] text-[#7a8878]">Geen live aanbodfeed</p><h3 className="display mt-2 text-xl font-bold text-[#2d4137]">Er zijn nu geen gepubliceerde kandidaten.</h3><p className="mt-2 max-w-xl text-sm leading-6 text-[#6f7b70]">Alleen handmatig ingevoerde items die een eigenaar expliciet publiceert verschijnen hier. Je kunt later terugkeren; er worden geen meldingen verstuurd.</p><Link href="/golden-profiel" className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-[#3d674f] underline underline-offset-4" data-testid="link-empty-catches-golden">Bekijk je Golden-profiel <ArrowUpRight size={13} /></Link></div>
              : results.length ? <div className="mt-5 grid gap-4 xl:grid-cols-2" data-testid="list-public-catches">{results.map(({ candidate, match }) => <PublicCatchCard key={candidate.id} item={candidate} match={match} />)}</div>
                : <div className="mt-5 rounded-2xl border border-dashed border-[#d4d0c3] bg-[#fbfaf5] p-6 text-sm text-[#6f7b70]" data-testid="empty-filtered-catches"><p className="font-bold text-[#33483c]">Geen kandidaten bij deze filters.</p><p className="mt-1">Dit betekent niet dat er geen kandidaten bestaan; pas je zoekopdracht of zoekring aan.</p><button onClick={() => { setSearch(""); setRing("all"); setRegion("all"); setOwnerEnteredOnly(false); setMatchFilter("all"); }} className="mt-3 text-xs font-bold underline underline-offset-4" data-testid="button-clear-catch-filters">Wis filters</button></div>}
      </div>
    </section>
  );
}

function ringLabel(item: HomepageCatch): string {
  if (item.searchRing === "ring1") return "Ring 1 · Gorinchem e.o.";
  if (item.searchRing === "ring2") return "Ring 2 · Het Gooi";
  if (item.searchRing === "ring3") return `Ring 3${item.ring3Region ? ` · ${item.ring3Region}` : ""}`;
  return "Zoekring onbekend";
}

function PublicCatchCard({ item, match }: { item: HomepageCatch; match: ReturnType<typeof scoreGoldenMatch> }) {
  const facts: [string, string][] = [
    ["Vraagprijs", item.askingPrice == null ? "Onbekend" : euro.format(item.askingPrice)],
    ["Aanbodtype", item.offeringType ?? "Onbekend"],
    ["Bruto BAR", item.grossYieldPercent == null ? "Onbekend" : `${item.grossYieldPercent.toLocaleString("nl-NL")}%`],
    ["Oppervlakte", item.floorAreaSqm == null ? "Onbekend" : `${item.floorAreaSqm} m²`],
    ["Eenheden", item.unitCount == null ? "Onbekend" : String(item.unitCount)],
    ["Energielabel", item.energyLabel || "Onbekend"],
    ["Eigen gebruik", item.ownerUseAreaSqm == null ? "Onbekend" : `${item.ownerUseAreaSqm} m²`],
    ["Maandhuur", item.monthlyRent == null ? "Onbekend" : euro.format(item.monthlyRent)],
    ["WWS-punten", item.wwsPoints == null ? "Onbekend · niet gevalideerd" : `${item.wwsPoints} · ingevoerd`],
    ["Vergunning", item.permitStatus == null ? "Onbekend / niet gecontroleerd" : `${item.permitStatus} · ingevoerd`],
    ["Monument", item.monumentStatus == null ? "Onbekend" : item.monumentStatus === "yes" ? "Ja · ingevoerd" : "Nee · ingevoerd"],
    ["Leegstand", item.vacancyStatus == null ? "Onbekend" : item.vacancyStatus === "yes" ? "Ja · ingevoerd" : "Nee · ingevoerd"],
    ["Renovatiekosten", item.renovationCost == null ? "Onbekend" : euro.format(item.renovationCost)],
    ["Beschikbaarheid", item.availabilityTiming ?? "Onbekend"],
  ];
  const hasCitation = Boolean(item.sourceLabel?.trim() && item.sourceUrl?.trim());
  return <article className="overflow-hidden rounded-2xl border border-[#e0ddcf] bg-[#fffefa] shadow-[0_7px_22px_rgba(43,58,47,.045)]" data-testid={`card-public-catch-${item.id}`}>
    <div className="border-b border-[#eeece2] px-5 py-5 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><p className="mono text-[9px] font-semibold uppercase tracking-[.16em] text-[#788978]">{ringLabel(item)}</p><h3 className="display mt-2 text-xl font-bold tracking-[-.04em] text-[#263b34]">{item.title || "Titel onbekend"}</h3><p className="mt-1 text-xs font-semibold text-[#718077]">{item.location || "Locatie onbekend"} · {item.propertyType || "Type onbekend"}</p></div>
        <div className="shrink-0 rounded-xl bg-[#eff3e9] px-3 py-2 text-right"><span className="mono text-xl font-bold text-[#345a43]">{match.score ?? "—"}</span><span className="text-[9px] text-[#718077]"> / 100</span><p className="text-[9px] text-[#718077]">indicatieve match</p></div>
      </div>
      <p className="mt-3 text-sm leading-6 text-[#5f6e64]">{item.summary || "Omschrijving onbekend."}</p>
      <div className="mt-4 flex flex-wrap gap-2 text-[10px] font-semibold">
        {item.ownerEntered && <span className="rounded-full bg-[#eef2e9] px-2.5 py-1 text-[#4c6850]" data-testid={`badge-owner-entered-${item.id}`}>Eigenaar ingevoerd</span>}
        <span className="rounded-full bg-[#f4f1e8] px-2.5 py-1 text-[#82724f]">Gepubliceerd {item.publishedAt && !Number.isNaN(Date.parse(item.publishedAt)) ? dateFormatter.format(new Date(item.publishedAt)) : "datum onbekend"}</span>
        {hasCitation ? <a href={item.sourceUrl!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-[#eef3ee] px-2.5 py-1 text-[#3f674f] underline underline-offset-2" data-testid={`link-public-catch-source-${item.id}`}>Bron: {item.sourceLabel} <ArrowUpRight size={11} /></a> : <span className="rounded-full bg-[#f4f1e8] px-2.5 py-1 text-[#82724f]">Geen bronverwijzing opgegeven</span>}
      </div>
    </div>
    <div className="grid grid-cols-2 gap-2 px-5 py-4 sm:grid-cols-3 sm:px-6">{facts.map(([label, value]) => <div key={label} className="rounded-xl bg-[#f8f7f1] px-3 py-2.5" data-testid={`public-fact-${item.id}-${label.toLowerCase().replaceAll(" ", "-")}`}><p className="text-[9px] font-semibold uppercase tracking-[.08em] text-[#829087]">{label}</p><p className="mt-1 text-xs font-bold text-[#394d41]">{value}</p></div>)}</div>
    <div className="px-5 pb-5 sm:px-6">
      <details className="rounded-xl border border-[#e3e2d8] bg-[#fbfaf5] p-3" data-testid={`details-public-catch-score-${item.id}`}>
        <summary className="cursor-pointer text-xs font-bold text-[#45654e]">Hoe komt de match tot stand? {match.earnedPoints}/{match.possiblePoints} punten</summary>
        <ul className="mt-3 space-y-2">{match.criteria.map((criterion) => <li key={criterion.key} className="flex items-start justify-between gap-3 border-t border-[#e9e8de] pt-2 text-[10px]" data-testid={`public-criterion-${item.id}-${criterion.key}`}><span><strong>{criterion.label}</strong><span className="mt-0.5 block leading-4 text-[#79847b]">{criterion.detail}</span></span><span className="shrink-0 font-bold text-[#536d58]">{criterion.status === "match" ? "Past" : criterion.status === "mismatch" ? "Wijkt af" : criterion.status === "data_available" ? "Invoer · 0 punten" : criterion.status === "unknown" ? "Onbekend" : "Niet ingesteld"}</span></li>)}</ul>
        <p className="mt-3 text-[10px] leading-4 text-[#79847b]">Indicatief op basis van ingevoerde gegevens. Onbekend telt niet als match; er is geen onafhankelijke verificatie.</p>
      </details>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-[10px] leading-4 text-[#79847b]"><ShieldCheck size={12} className="mr-1 inline" /> Handmatig ingevoerd; geen live marktfeed, taxatie of vergunningcontrole.</p>
        <div className="flex gap-3">{item.detailUrl && <a href={item.detailUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-[#44654e] underline underline-offset-4" data-testid={`link-public-catch-details-${item.id}`}>Ingevoerde objectlink <ArrowUpRight size={12} /></a>}<Link href="/golden-profiel" className="text-xs font-bold text-[#44654e] underline underline-offset-4" data-testid={`link-compare-golden-${item.id}`}>Golden vergelijken</Link></div>
      </div>
    </div>
  </article>;
}
