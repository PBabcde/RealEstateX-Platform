import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type HomepageCatch,
  type ContributionLinksResponse,
  getListHomepageCatchesQueryKey,
  getListHomepageCatchArchiveQueryKey,
  getGetHomepageCatchOfTheDayQueryKey,
  getGetPublicContributionLinksQueryKey,
  useGetPublicContributionLinks,
  useGetHomepageCatchOfTheDay,
  useListHomepageCatches,
  useListHomepageCatchArchive,
  customFetch,
} from "@workspace/api-client-react";
import { ArrowDownRight, ArrowUpRight, CalendarDays, MessageCircle, Newspaper, Search, ShieldCheck } from "lucide-react";
import { Link } from "wouter";
import {
  filterHomepageCatches,
  hasCompleteCatchSource,
  type HomepageCatchRegionFilter,
  type HomepageCatchRingFilter,
  scoreGoldenMatch,
  type GoldenCatchFilter,
} from "@/lib/catch-golden";
import { getAmsterdamDayKey, getDailyCatchSelection, groupCatchArchiveByDay } from "@/lib/catch-creation";
import { PUBLIC_SOURCE_CATALOG } from "@/lib/public-source-catalog";
import {
  getCoachPickOfTheDay,
  getPublishedCatchCarouselItem,
  getPublishedCatchCarouselItems,
  getPublishedNewsfeedItems,
} from "@/lib/catch-carousel";
import { trackEvent } from "@/lib/measurement";

const euro = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const dateFormatter = new Intl.DateTimeFormat("nl-NL", { dateStyle: "medium" });
const filterClass = "mt-1.5 w-full rounded-xl border border-[#d7d8ce] bg-[#fffefa] px-3.5 py-3 text-sm text-[#273c36] outline-none transition focus:border-[#537963] focus:ring-2 focus:ring-[#537963]/15";
const cardClass = "rounded-2xl border border-border bg-card p-5 sm:p-6";

function isHttpsCitation(value: string | null | undefined): boolean {
  if (!value?.trim()) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function apiErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object" && "data" in error && error.data && typeof error.data === "object") {
    const message = (error.data as { error?: unknown }).error;
    if (typeof message === "string") return message;
  }
  return fallback;
}

export function HomepageCatchOfTheDay() {
  const query = useListHomepageCatches({
    query: { retry: false, queryKey: getListHomepageCatchesQueryKey() },
  });
  const archive = useListHomepageCatchArchive({
    query: { retry: false, queryKey: getListHomepageCatchArchiveQueryKey() },
  });
  const [search, setSearch] = useState("");
  const [ring, setRing] = useState<HomepageCatchRingFilter>("all");
  const [region, setRegion] = useState<HomepageCatchRegionFilter>("all");
  const [ownerEnteredOnly, setOwnerEnteredOnly] = useState(false);
  const [matchFilter, setMatchFilter] = useState<GoldenCatchFilter>("all");
  const [featureFilter, setFeatureFilter] = useState("all");
  const [dailyKey, setDailyKey] = useState(() => getAmsterdamDayKey());
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  const dailyCatchQuery = useGetHomepageCatchOfTheDay({
    query: { retry: false, queryKey: [...getGetHomepageCatchOfTheDayQueryKey(), dailyKey] },
  });
  const dailyCatch = dailyCatchQuery.data ?? null;

  useEffect(() => {
    const timer = window.setInterval(() => setDailyKey(getAmsterdamDayKey()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  const published = useMemo<HomepageCatch[]>(
    () => getPublishedCatchCarouselItems(query.data ?? []),
    [query.data],
  );
  const dailySelection = useMemo(() => {
    return dailyCatchQuery.data
      ? getDailyCatchSelection([dailyCatchQuery.data], dailyKey, undefined, 1)
      : [];
  }, [dailyCatchQuery.data, dailyKey]);
  const results = useMemo(() => {
    const filtered = filterHomepageCatches(dailySelection.map(({ candidate }) => candidate), {
      search,
      ring,
      region,
      ownerEnteredOnly,
    });
    const filteredIds = new Set(filtered.map((candidate) => candidate.id));
    return dailySelection.filter(({ candidate }) => filteredIds.has(candidate.id))
      .filter(({ candidate }) => featureFilter === "all" || Boolean(candidate.featureEvidence?.[featureFilter]?.value))
      .filter(({ match }) => matchFilter === "all" ||
        (matchFilter === "matches"
          ? !match.criteria.some((item) => item.status === "mismatch" || item.status === "unknown")
          : match.criteria.some((item) => item.status === "mismatch" || item.status === "unknown")));
  }, [dailySelection, search, ring, region, ownerEnteredOnly, matchFilter, featureFilter]);
  const archiveGroups = useMemo(() => groupCatchArchiveByDay(archive.data ?? []), [archive.data]);

  useEffect(() => {
    if (reducedMotion || carouselPaused || published.length < 2) return;
    const timer = window.setInterval(() => {
      setCarouselIndex((current) => (current + 1) % published.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [published.length, carouselPaused, reducedMotion]);

  useEffect(() => {
    const selectedId = dailySelection[0]?.candidate.id;
    setCarouselIndex(Math.max(0, published.findIndex((item) => item.id === selectedId)));
  }, [dailyKey, dailySelection, published]);

  return (
    <section className="overflow-hidden rounded-[1.75rem] border border-[#ded9ca] bg-[#f7f4eb] shadow-[0_16px_45px_rgba(43,58,47,.07)]" aria-labelledby="catch-of-day-title" data-testid="section-catch-of-the-day">
      <div className="grid gap-6 border-b border-[#e4dfd2] px-5 py-6 sm:px-8 sm:py-8 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <p className="mono flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.18em] text-[#71836d]"><span className="h-1.5 w-1.5 rounded-full bg-[#6f8b69]" /> Catch · dagelijkse selectie uit gepubliceerde items</p>
          <h2 id="catch-of-day-title" className="display mt-3 text-3xl font-bold tracking-[-.055em] text-[#263b34] sm:text-4xl">Elke dag één kans die de moeite waard is</h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#68766b]">De dagelijkse keuze wisselt automatisch uit items die Eli al met bron heeft gepubliceerd. De selectie publiceert niets nieuws. Wat niet is ingevuld, blijft onbekend.</p>
          {dailyCatchQuery.isSuccess && dailyCatchQuery.data && <p className="mt-3 text-sm font-semibold text-[#40584a]" data-testid="daily-catch-highlight-title">Vandaag geselecteerd: {dailyCatchQuery.data.title || "Titel onbekend"}</p>}
        </div>
        <Link href="/golden-profiel" className="inline-flex w-fit items-center gap-2 rounded-xl bg-[#2b493b] px-4 py-3 text-xs font-bold text-[#f7f4eb] transition hover:bg-[#20392e]" data-testid="link-catches-golden-profile">
          Vergelijk met Golden <ArrowDownRight size={14} />
        </Link>
      </div>

      <div className="px-5 py-5 sm:px-8">
        {query.isSuccess && dailyCatchQuery.isSuccess && dailySelection.length > 0 && <PublishedCatchCarousel
          items={published}
          index={carouselIndex}
          onIndexChange={setCarouselIndex}
          paused={carouselPaused}
          setPaused={setCarouselPaused}
          reducedMotion={reducedMotion}
          dailyCatchId={dailySelection[0]?.candidate.id ?? ""}
        />}
        <details className="rounded-xl border border-[#d7d8ce] bg-[#fffefa] p-3" data-testid="details-public-catch-filters">
          <summary className="cursor-pointer text-xs font-bold text-[#40584a]">Zoeken en filters</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
          <label className="text-[11px] font-bold text-[#65756a]">Zoek in kandidaten
            <span className="relative block"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#809087]" /><input value={search} onChange={(event) => setSearch(event.target.value)} className={`${filterClass} pl-9`} placeholder="Titel, plaats, omschrijving…" data-testid="public-catch-filter-text" /></span>
          </label>
          <label className="text-[11px] font-bold text-[#65756a]">Zoekring
            <select value={ring} onChange={(event) => { setRing(event.target.value as HomepageCatchRingFilter); if (event.target.value !== "ring3") setRegion("all"); }} className={filterClass} data-testid="public-catch-filter-ring">
              <option value="all">Alle zoekringen</option><option value="ring1">Ring 1 · Gorinchem e.o.</option><option value="ring2">Ring 2 · Het Gooi</option><option value="ring3">Ring 3 · internationaal</option>
            </select>
          </label>
          <label className="text-[11px] font-bold text-[#65756a]">Regio Ring 3
            <select value={region} onChange={(event) => setRegion(event.target.value as HomepageCatchRegionFilter)} disabled={ring !== "ring3"} className={`${filterClass} disabled:opacity-50`} data-testid="public-catch-filter-region">
              <option value="all">Alle regio’s</option><option value="vlaanderen">Vlaanderen</option><option value="spain">Spanje</option><option value="portugal">Portugal</option><option value="panama">Panama</option>
            </select>
          </label>
          <label className="text-[11px] font-bold text-[#65756a]">Golden-status
            <select value={matchFilter} onChange={(event) => setMatchFilter(event.target.value as GoldenCatchFilter)} className={filterClass} data-testid="select-public-catch-filter">
              <option value="all">Alle statussen</option><option value="matches">Geen bekende afwijking</option><option value="review">Afwijking of onbekend</option>
            </select>
          </label>
          <label className="text-[11px] font-bold text-[#65756a]">Bron-onderbouwd kenmerk
            <select value={featureFilter} onChange={(event) => setFeatureFilter(event.target.value)} className={filterClass} data-testid="select-public-catch-feature-filter">
              <option value="all">Alle kenmerken</option>
              <option value="waterfront">Aan water</option><option value="historic">Historisch</option>
              <option value="a1_location">A1-locatie</option><option value="view">Uitzicht</option>
              <option value="transformation">Transformatie</option><option value="asking_price">Vraagprijs</option>
              <option value="energy_label">Energielabel</option><option value="build_year">Bouwjaar</option>
              <option value="vacancy">Leegstand</option><option value="owner_use_and_remainder">Eigen gebruik / restgebruik</option>
              <option value="ring_region">Ring / regio</option>
            </select>
          </label>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#596c60]">
            <input type="checkbox" checked={ownerEnteredOnly} onChange={(event) => setOwnerEnteredOnly(event.target.checked)} className="h-4 w-4 accent-[#51755d]" data-testid="public-catch-filter-owner-entered" />
            Alleen door eigenaar ingevoerd
          </label>
          <p className="mono text-[10px] text-[#78847a]" data-testid="status-public-catch-count">{query.isSuccess ? `${results.length} van maximaal 1 in de dagelijkse selectie` : "Dagelijkse Catch-selectie"}</p>
          </div>
        </details>

        {query.isLoading || dailyCatchQuery.isLoading ? <div className="mt-5 grid gap-3 md:grid-cols-2" role="status" aria-label="Gepubliceerde kandidaten laden"><div className="skeleton h-72 rounded-2xl" /><div className="skeleton h-72 rounded-2xl" /></div>
          : query.isError || dailyCatchQuery.isError ? <div className="mt-5 rounded-2xl border border-[#dfc9be] bg-[#fbf2ed] p-5 text-sm text-[#805b4a]" role="alert" data-testid="error-public-catch"><p>De gepubliceerde kandidaten of dagselectie konden niet worden geladen. Dit is een laadfout, geen lege zoekuitkomst.</p><button onClick={() => { void query.refetch(); void dailyCatchQuery.refetch(); }} className="mt-3 rounded-lg border border-[#cba99a] px-3 py-2 text-xs font-bold" data-testid="button-retry-public-catch">Opnieuw proberen</button></div>
            : published.length === 0 ? <div className="mt-5 rounded-2xl border border-dashed border-[#d4d0c3] bg-[#fbfaf5] p-7" data-testid="empty-public-catches"><p className="mono text-[10px] uppercase tracking-[.16em] text-[#7a8878]">Handmatig beheerde shortlist</p><h3 className="display mt-2 text-xl font-bold text-[#2d4137]">Er zijn nu geen gepubliceerde kandidaten.</h3><p className="mt-2 max-w-xl text-sm leading-6 text-[#6f7b70]">Er is geen automatische aanbodfeed. Een eigenaar kan een Catch handmatig invoeren en expliciet publiceren; onbekende gegevens blijven leeg.</p><div className="mt-4 flex flex-wrap gap-4"><Link href="/control-room/homepage" className="inline-flex items-center gap-2 text-xs font-bold text-[#3d674f] underline underline-offset-4" data-testid="link-empty-catches-owner-entry">Eigenaar: open Catch-beheer met PIN <ArrowUpRight size={13} /></Link><Link href="/golden-profiel" className="inline-flex items-center gap-2 text-xs font-bold text-[#3d674f] underline underline-offset-4" data-testid="link-empty-catches-golden">Bekijk je Golden-profiel <ArrowUpRight size={13} /></Link></div></div>
              : !dailyCatchQuery.data ? <div className="mt-5 rounded-2xl border border-dashed border-[#d4d0c3] bg-[#fbfaf5] p-6 text-sm leading-6 text-[#6f7b70]" data-testid="empty-daily-catch">Er is voor vandaag geen gepubliceerde Catch met een geldige bronselectie. Er zijn geen automatische vondsten.</div>
                : results.length ? <div className="mt-5 grid gap-4 xl:grid-cols-2" data-testid="list-public-catches">{results.map(({ candidate, match }) => <PublicCatchCard key={candidate.id} item={candidate} match={match} dailyCatchId={dailyCatch?.id ?? null} />)}</div>
                 : <div className="mt-5 rounded-2xl border border-dashed border-[#d4d0c3] bg-[#fbfaf5] p-6 text-sm text-[#6f7b70]" data-testid="empty-filtered-catches"><p className="font-bold text-[#33483c]">Geen kandidaten bij deze filters.</p><p className="mt-1">Dit betekent niet dat er geen kandidaten bestaan; pas je zoekopdracht of zoekring aan.</p><button onClick={() => { setSearch(""); setRing("all"); setRegion("all"); setOwnerEnteredOnly(false); setMatchFilter("all"); setFeatureFilter("all"); }} className="mt-3 text-xs font-bold underline underline-offset-4" data-testid="button-clear-catch-filters">Wis filters</button></div>}
      </div>
      <CatchArchive groups={archiveGroups} isLoading={archive.isLoading} isError={archive.isError} onRetry={() => void archive.refetch()} />
    </section>
  );
}

function PublishedCatchCarousel({
  items,
  index,
  onIndexChange,
  paused,
  setPaused,
  reducedMotion,
  dailyCatchId,
}: {
  items: HomepageCatch[];
  index: number;
  onIndexChange: (index: number) => void;
  paused: boolean;
  setPaused: (paused: boolean) => void;
  reducedMotion: boolean;
  dailyCatchId: string;
}) {
  const item = getPublishedCatchCarouselItem(items, index);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    setPaused(isHovered || isFocused);
  }, [isHovered, isFocused, setPaused]);

  if (!item) return null;
  const sourceIsValid = hasCompleteCatchSource(item.sourceLabel, item.sourceUrl) && isHttpsCitation(item.sourceUrl);
  const publishedDate = item.publishedAt && !Number.isNaN(Date.parse(item.publishedAt))
    ? dateFormatter.format(new Date(item.publishedAt))
    : "Onbekend";
  const next = (direction: number) =>
    onIndexChange((index + direction + items.length) % items.length);

  return <section
    className="mb-5 overflow-hidden rounded-2xl border border-[#c9d9d0] bg-[#f2f7f3]"
    role="region"
    tabIndex={0}
    aria-label="Gepubliceerde Catch-carrousel"
    aria-roledescription="carrousel"
    data-testid="published-catch-carousel"
    onFocusCapture={() => setIsFocused(true)}
    onBlurCapture={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsFocused(false);
    }}
    onMouseEnter={() => setIsHovered(true)}
    onMouseLeave={() => setIsHovered(false)}
  >
    <div className="grid gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(190px,.72fr)_auto] sm:items-center sm:p-5">
      <div className="min-w-0">
        <p className="mono text-[9px] font-semibold uppercase tracking-[.16em] text-[#55745e]">Echte gepubliceerde Catch · {index + 1} van {items.length}</p>
        <h3 className="display mt-2 truncate text-xl font-bold text-[#263b34]" data-testid="published-catch-carousel-title">{item.title || "Titel onbekend"}</h3>
        <p className="mt-1 text-xs text-[#68766b]">{item.address || "Adres onbekend"} · {item.location || "Plaats onbekend"}</p>
        {item.id === dailyCatchId && <p className="mt-2 inline-flex rounded-full bg-[#e2eee5] px-2.5 py-1 text-[10px] font-bold text-[#315c4c]" data-testid="badge-daily-catch-carousel">Vandaag geselecteerd</p>}
        <dl className="mt-3 grid gap-2 text-[10px] sm:grid-cols-3">
          <div><dt className="text-[#7a887d]">Ring / land</dt><dd className="font-semibold text-[#40584a]" data-testid="published-catch-carousel-region">{ringLabel(item)}</dd></div>
          <div><dt className="text-[#7a887d]">Vraagprijs</dt><dd className="font-semibold text-[#40584a]" data-testid="published-catch-carousel-price">{item.askingPrice == null ? "Onbekend" : euro.format(item.askingPrice)}</dd></div>
          <div><dt className="text-[#7a887d]">Gepubliceerd</dt><dd className="font-semibold text-[#40584a]" data-testid="published-catch-carousel-date">{publishedDate}</dd></div>
        </dl>
        <p className="mt-3 text-[10px] text-[#68766b]">Bron: {sourceIsValid
          ? <a href={item.sourceUrl!} target="_blank" rel="noreferrer" className="font-semibold underline" data-testid="published-catch-carousel-source">{item.sourceLabel} ↗</a>
          : "Geen geldige bronverwijzing beschikbaar"}</p>
      </div>
      <div
        className="catch-scene min-h-36 overflow-hidden rounded-xl border border-white/50"
        data-ring={item.searchRing ?? "unknown"}
        data-paused={paused || reducedMotion}
        role="img"
        aria-label={`Schematisch regiobeeld voor ${item.location || "onbekende plaats"}; geen echte objectfoto.`}
        data-testid="catch-scene-placeholder"
      >
        <div className="catch-scene-drift" aria-hidden="true"><span /><span /><span /></div>
        <div className="relative z-10 flex h-full min-h-36 flex-col justify-between p-4">
          <p className="mono text-[9px] font-bold uppercase tracking-[.13em]">Schematisch regiobeeld</p>
          <div><p className="text-sm font-bold">{item.location || ringLabel(item)}</p><p className="mt-1 text-[9px] font-medium opacity-80">Illustratie · geen echte objectfoto</p></div>
        </div>
      </div>
      <div className="flex items-center gap-2 sm:justify-end">
        <button type="button" disabled={items.length < 2} onClick={() => next(-1)} aria-label="Vorige gepubliceerde Catch" className="grid h-10 w-10 place-items-center rounded-lg border border-[#c9d9d0] bg-white text-[#315c4c] disabled:opacity-40" data-testid="button-catch-carousel-previous">‹</button>
        <button type="button" disabled={items.length < 2} onClick={() => next(1)} aria-label="Volgende gepubliceerde Catch" className="grid h-10 w-10 place-items-center rounded-lg border border-[#c9d9d0] bg-white text-[#315c4c] disabled:opacity-40" data-testid="button-catch-carousel-next">›</button>
        <span className="sr-only" aria-live="polite">{paused ? "Carrousel gepauzeerd" : "Carrousel wisselt automatisch als beweging is toegestaan"}</span>
      </div>
    </div>
  </section>;
}

function CatchArchive({
  groups, isLoading, isError, onRetry,
}: {
  groups: Array<{ day: string; items: HomepageCatch[] }>;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  return <div className="border-t border-[#e4dfd2] bg-[#f1eee5] px-5 py-5 sm:px-8" data-testid="section-catch-archive">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="mono text-[9px] uppercase tracking-[.16em] text-[#788978]">Terugblik</p><h3 className="display mt-1 text-xl font-bold text-[#2d4137]">Eerder gepubliceerd</h3></div><span className="text-[10px] text-[#78847a]">Gegroepeerd op publicatiedag · Amsterdam</span></div>
    {isLoading ? <div className="mt-4 space-y-2" role="status" aria-label="Catch-archief laden"><div className="skeleton h-12 rounded-xl" /><div className="skeleton h-12 rounded-xl" /></div>
      : isError ? <div className="mt-4 rounded-xl border border-[#dfc9be] bg-[#fbf2ed] p-3 text-xs text-[#805b4a]" role="alert">Het Catch-archief kon niet worden geladen. <button onClick={onRetry} className="font-bold underline" data-testid="button-retry-catch-archive">Opnieuw proberen</button></div>
        : groups.length ? <div className="mt-4 space-y-3">{groups.map((group) => <section key={group.day} className="grid gap-2 sm:grid-cols-[130px_1fr] sm:items-start" data-testid={`catch-archive-day-${group.day}`}><time className="mono pt-2 text-[10px] font-semibold text-[#768477]">{group.day}</time><div className="grid gap-2 md:grid-cols-2">{group.items.map((item) => <article key={item.id} className="rounded-xl border border-[#dfddd2] bg-[#fffefa] px-4 py-3"><h4 className="text-xs font-bold text-[#344b3d]">{item.title || "Titel onbekend"}</h4><p className="mt-1 text-[10px] text-[#7a867c]">{item.location || "Locatie onbekend"} · {item.isActive ? "Nog gepubliceerd" : "Publicatie beëindigd"}</p></article>)}</div></section>)}</div>
          : <p className="mt-4 rounded-xl border border-dashed border-[#d5d2c7] bg-[#fbfaf5] p-4 text-xs leading-5 text-[#79847b]" data-testid="empty-catch-archive">Er zijn nog geen eerdere publicaties in het archief.</p>}
  </div>;
}

function ringLabel(item: HomepageCatch): string {
  if (item.searchRing === "ring1") return "Ring 1 · Gorinchem e.o.";
  if (item.searchRing === "ring2") return "Ring 2 · Het Gooi";
  if (item.searchRing === "ring3") return `Ring 3${item.ring3Region ? ` · ${item.ring3Region}` : ""}`;
  return "Zoekring onbekend";
}

function catchCategoryLabels(item: HomepageCatch): string[] {
  const labels: string[] = [];
  const propertyType = item.propertyType?.toLocaleLowerCase("nl-NL") ?? "";
  const sourceText = `${item.sourceLabel ?? ""} ${item.sourceUrl ?? ""}`.toLocaleLowerCase("nl-NL");
  const transformationEvidence = item.featureEvidence?.transformation ??
    item.featureEvidence?.transformation_cost;
  if (/\b(veiling(?:en)?|executie|faillissement)\b/u.test(sourceText)) labels.push("Veilingen");
  if (/\b(winkel|kantoor|bedrijf|commercieel|bedrijfsruimte)\b/u.test(propertyType)) labels.push("Commercieel");
  if (transformationEvidence?.value?.trim() && isHttpsCitation(transformationEvidence.sourceUrl)) {
    labels.push("Transformatie");
  }
  if (["e", "f", "g"].includes((item.energyLabel ?? "").trim().toLowerCase())) {
    labels.push("Energy Upgrade");
  }
  if (/\b(woon|woning|woonhuis|huis|appartement|residentieel|villa)\b/u.test(propertyType)) {
    labels.push("Residentieel");
  }
  return labels.length ? labels : ["Categorie onbekend"];
}

function PublicCatchCard({ item, match, dailyCatchId }: { item: HomepageCatch; match: ReturnType<typeof scoreGoldenMatch>; dailyCatchId: string | null }) {
  const facts: [string, string][] = [
    ["Vraagprijs", item.askingPrice == null ? "Onbekend" : euro.format(item.askingPrice)],
    ["Aanbodtype", item.offeringType ?? "Onbekend"],
    ["Bruto BAR", item.grossYieldPercent == null ? "Onbekend" : `${item.grossYieldPercent.toLocaleString("nl-NL")}%`],
    ["Oppervlakte", item.floorAreaSqm == null ? "Onbekend" : `${item.floorAreaSqm} m²`],
    ["Eenheden", item.unitCount == null ? "Onbekend" : String(item.unitCount)],
    ["Energielabel", item.energyLabel || "Onbekend"],
    ["Eigen gebruik", item.ownerUseAreaSqm == null ? "Onbekend" : `${item.ownerUseAreaSqm} m²`],
    ["Maandhuur", item.monthlyRent == null ? "Onbekend" : euro.format(item.monthlyRent)],
    ["Restgebruik", item.remainderUse === "rent" ? "Verhuren" : item.remainderUse === "sell" ? "Verkopen" : item.remainderUse === "rent_or_sell" ? "Verhuren of verkopen" : "Onbekend"],
    ["Transformatiepotentieel", item.transformationPotential || "Onbekend"],
    ["Waargenomen op", item.observedAt && !Number.isNaN(Date.parse(item.observedAt)) ? dateFormatter.format(new Date(item.observedAt)) : "Onbekend"],
    ["WWS-punten", item.wwsPoints == null ? "Onbekend · niet gevalideerd" : `${item.wwsPoints} · ingevoerd`],
    ["Vergunning", item.permitStatus == null ? "Onbekend / niet gecontroleerd" : `${item.permitStatus} · ingevoerd`],
    ["Monument", item.monumentStatus == null ? "Onbekend" : item.monumentStatus === "yes" ? "Ja · ingevoerd" : "Nee · ingevoerd"],
    ["Leegstand", item.vacancyStatus == null ? "Onbekend" : item.vacancyStatus === "yes" ? "Ja · ingevoerd" : "Nee · ingevoerd"],
    ["Renovatiekosten", item.renovationCost == null ? "Onbekend" : euro.format(item.renovationCost)],
    ["Beschikbaarheid", item.availabilityTiming ?? "Onbekend"],
  ];
  const hasCitation = hasCompleteCatchSource(item.sourceLabel, item.sourceUrl) && isHttpsCitation(item.sourceUrl);
  const citedFeatures = Object.entries(item.featureEvidence ?? {}).filter(([, evidence]) =>
    Boolean(evidence.value.trim() && evidence.citationExcerpt.trim()) &&
    isHttpsCitation(evidence.sourceUrl) &&
    evidence.sourceUrl.trim() === item.sourceUrl?.trim(),
  );
  return <article className="overflow-hidden rounded-2xl border border-[#e0ddcf] bg-[#fffefa] shadow-[0_7px_22px_rgba(43,58,47,.045)]" data-testid={`card-public-catch-${item.id}`}>
    <div className="border-b border-[#eeece2] px-5 py-5 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><p className="mono text-[9px] font-semibold uppercase tracking-[.16em] text-[#788978]">{ringLabel(item)}</p><h3 className="display mt-2 text-xl font-bold tracking-[-.04em] text-[#263b34]">{item.title || "Titel onbekend"}</h3><p className="mt-1 text-xs font-semibold text-[#718077]">{item.address || "Adres onbekend"} · {item.location || "Locatie onbekend"} · {item.propertyType || "Type onbekend"}</p></div>
        <div className="shrink-0 rounded-xl bg-[#eff3e9] px-3 py-2 text-right"><span className="mono text-xl font-bold text-[#345a43]">{match.score ?? "—"}</span><span className="text-[9px] text-[#718077]"> / 100</span><p className="text-[9px] text-[#718077]">indicatieve match</p></div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Catch-categorieën" data-testid={`public-catch-categories-${item.id}`}>
        {catchCategoryLabels(item).map((category) => category === "Energy Upgrade"
          ? <a key={category} href="https://energyxsuite.nl" target="_blank" rel="noreferrer" className="rounded-full bg-[#edf4ef] px-2.5 py-1 text-[9px] font-bold text-[#315c45] underline" data-testid={`public-catch-category-${item.id}-energy-upgrade`}>Energy Upgrade · EnergyX Suite</a>
          : <span key={category} className="rounded-full bg-[#f4f1e8] px-2.5 py-1 text-[9px] font-bold text-[#82724f]" data-testid={`public-catch-category-${item.id}-${category.toLowerCase().replaceAll(" ", "-")}`}>{category}</span>)}
      </div>
      <p className="mt-3 text-sm leading-6 text-[#5f6e64]">{item.summary || "Omschrijving onbekend."}</p>
      <div className="mt-4 flex flex-wrap gap-2 text-[10px] font-semibold">
        {item.ownerEntered && <span className="rounded-full bg-[#eef2e9] px-2.5 py-1 text-[#4c6850]" data-testid={`badge-owner-entered-${item.id}`}>Eigenaar ingevoerd</span>}
        {citedFeatures.map(([key, evidence]) => <span key={key} className="rounded-full bg-[#eef3ee] px-2.5 py-1 text-[#3f674f]" data-testid={`badge-public-catch-feature-${item.id}-${key}`}>{key.replaceAll("_", " ")}: {evidence.value}</span>)}
        <span className="rounded-full bg-[#f4f1e8] px-2.5 py-1 text-[#82724f]">Gepubliceerd {item.publishedAt && !Number.isNaN(Date.parse(item.publishedAt)) ? dateFormatter.format(new Date(item.publishedAt)) : "datum onbekend"}</span>
        {hasCitation ? <a href={item.sourceUrl!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-[#eef3ee] px-2.5 py-1 text-[#3f674f] underline underline-offset-2" data-testid={`link-public-catch-source-${item.id}`}>Bron: {item.sourceLabel} <ArrowUpRight size={11} /></a> : <span className="rounded-full bg-[#f4f1e8] px-2.5 py-1 text-[#82724f]">Geen bronverwijzing opgegeven</span>}
      </div>
    </div>
    <div className="grid grid-cols-2 gap-2 px-5 py-4 sm:grid-cols-3 sm:px-6">{facts.map(([label, value]) => <div key={label} className="rounded-xl bg-[#f8f7f1] px-3 py-2.5" data-testid={`public-fact-${item.id}-${label.toLowerCase().replaceAll(" ", "-")}`}><p className="text-[9px] font-semibold uppercase tracking-[.08em] text-[#829087]">{label}</p><p className="mt-1 text-xs font-bold text-[#394d41]">{value}</p></div>)}</div>
    {citedFeatures.length > 0 && <div className="px-5 pb-4 sm:px-6" data-testid={`list-public-catch-evidence-${item.id}`}>
      <details className="rounded-xl border border-[#e3e2d8] bg-[#fbfaf5] p-3">
        <summary className="cursor-pointer text-xs font-bold text-[#45654e]">Broncitaten bij kenmerken · {citedFeatures.length}</summary>
        <div className="mt-3 space-y-3">{citedFeatures.map(([key, evidence]) => <article key={key} className="border-t border-[#e9e8de] pt-3" data-testid={`public-catch-evidence-${item.id}-${key}`}>
          <p className="text-[10px] font-bold uppercase tracking-wide text-[#536d58]">{key.replaceAll("_", " ")}</p>
          <p className="mt-1 text-xs font-semibold text-[#394d41]">{evidence.value}</p>
          <blockquote className="mt-1 border-l-2 border-[#a8b8a5] pl-2 text-[10px] leading-5 text-[#79847b]">{evidence.citationExcerpt}</blockquote>
          <a href={evidence.sourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#44654e] underline" data-testid={`link-public-feature-source-${item.id}-${key}`}>Open dezelfde bron <ArrowUpRight size={10} /></a>
        </article>)}</div>
      </details>
    </div>}
    <div className="px-5 pb-5 sm:px-6">
      <details className="rounded-xl border border-[#e3e2d8] bg-[#fbfaf5] p-3" data-testid={`details-public-catch-score-${item.id}`}>
        <summary className="cursor-pointer text-xs font-bold text-[#45654e]">Hoe komt de match tot stand? {match.earnedPoints}/{match.possiblePoints} punten</summary>
        <ul className="mt-3 space-y-2">{match.criteria.map((criterion) => <li key={criterion.key} className="flex items-start justify-between gap-3 border-t border-[#e9e8de] pt-2 text-[10px]" data-testid={`public-criterion-${item.id}-${criterion.key}`}><span><strong>{criterion.label}</strong><span className="mt-0.5 block leading-4 text-[#79847b]">{criterion.detail}</span></span><span className="shrink-0 font-bold text-[#536d58]">{criterion.status === "match" ? "Past" : criterion.status === "mismatch" ? "Wijkt af" : criterion.status === "data_available" ? "Invoer · 0 punten" : criterion.status === "unknown" ? "Onbekend" : "Niet ingesteld"}</span></li>)}</ul>
        <p className="mt-3 text-[10px] leading-4 text-[#79847b]">Indicatief op basis van ingevoerde gegevens. Onbekend telt niet als match; er is geen onafhankelijke verificatie.</p>
      </details>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-[10px] leading-4 text-[#79847b]"><ShieldCheck size={12} className="mr-1 inline" /> Handmatig ingevoerd; geen live marktfeed, taxatie of vergunningcontrole.</p>
        <div className="flex flex-wrap gap-3">{item.detailUrl && <a href={item.detailUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-[#44654e] underline underline-offset-4" data-testid={`link-public-catch-details-${item.id}`}>Ingevoerde objectlink <ArrowUpRight size={12} /></a>}<Link href="/golden-profiel" className="text-xs font-bold text-[#44654e] underline underline-offset-4" data-testid={`link-compare-golden-${item.id}`}>Golden vergelijken</Link><Link href={`/control-room/catch-creatie?catchId=${encodeURIComponent(item.id)}`} className="text-xs font-bold text-[#44654e] underline underline-offset-4" data-testid={`link-public-catch-scenario-${item.id}`}>Scenario openen</Link>{match.score != null && match.score >= 70 && <Link href={`/ai-architect?${new URLSearchParams({ address: item.address ?? "", area: item.floorAreaSqm == null ? "" : String(item.floorAreaSqm), score: String(match.score), ...(dailyCatchId === item.id ? { catchId: item.id } : {}) }).toString()}`} className="inline-flex min-h-11 items-center rounded-lg border border-[#9ab99f] bg-[#edf5ed] px-3 py-2 text-xs font-bold text-[#315b40]" data-testid={`link-ai-architect-high-score-${item.id}`}>AI-architect concept</Link>}{dailyCatchId === item.id && match.score != null && match.score >= 70 && <Link href={`/ai-projectleider-premium?${new URLSearchParams({ catchId: item.id }).toString()}`} className="inline-flex min-h-11 items-center rounded-lg border border-[#b48f55] bg-[#f8f0df] px-3 py-2 text-xs font-bold text-[#604c2b]" data-testid={`link-premium-project-leader-${item.id}`}>AI Projectleider Premium · PIN</Link>}</div>
      </div>
    </div>
  </article>;
}

function HomepageNewsfeed() {
  const query = useQuery({
    queryKey: ["homepage", "newsfeed"],
    retry: false,
    queryFn: () => customFetch<Array<{
      id: string; title: string; summary: string; content: string; sourceLabel?: string | null;
      sourceUrl?: string | null; sourceTopic?: string | null; whyRelevant?: string | null;
      actionLabel?: string | null; isAutomated?: boolean; isPublished: boolean; publishedAt?: string | null;
    }>>("/api/homepage/newsfeed"),
  });
  const catchCandidatesQuery = useListHomepageCatches({
    query: { retry: false, queryKey: getListHomepageCatchesQueryKey() },
  });
  const [dailyKey, setDailyKey] = useState(() => getAmsterdamDayKey());
  const dailyCatchQuery = useGetHomepageCatchOfTheDay({
    query: { retry: false, queryKey: [...getGetHomepageCatchOfTheDayQueryKey(), dailyKey] },
  });
  const dailyCatch = dailyCatchQuery.data ?? null;
  useEffect(() => {
    const timer = window.setInterval(() => setDailyKey(getAmsterdamDayKey()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const citedNews = useMemo(() => getPublishedNewsfeedItems(query.data ?? []), [query.data]);
  const coachPick = useMemo(
    () => getCoachPickOfTheDay(catchCandidatesQuery.data ?? []),
    [catchCandidatesQuery.data],
  );
  const coachRisks = coachPick?.score.criteria
    .filter((criterion) => criterion.status === "mismatch" || criterion.status === "unknown")
    .slice(0, 3) ?? [];
  const coachOpportunities = coachPick?.score.criteria
    .filter((criterion) => criterion.status === "match")
    .slice(0, 3) ?? [];
  return (
    <section className={cardClass} aria-labelledby="homepage-news-title" data-testid="section-homepage-newsfeed">
      <div className="flex items-center gap-2 text-[#287b6a]"><Newspaper size={15} /><p className="mono text-[10px] uppercase tracking-[0.16em]">Markt & inzichten</p></div>
      <h2 id="homepage-news-title" className="display mt-3 text-xl font-bold">Nieuwsfeed</h2>
      <article className="mt-4 rounded-xl border border-[#d8e2d8] bg-[#f5f8f3] p-4" data-testid="newsfeed-insight-of-day">
        <p className="mono text-[9px] font-semibold uppercase tracking-[.13em] text-[#64806d]">Insight of the Day · regelgebaseerd</p>
        {citedNews[0] ? <>
          <h3 className="mt-1 text-sm font-bold text-[#33483c]">{citedNews[0].title}</h3>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{citedNews[0].whyRelevant || citedNews[0].summary}</p>
          <div className="mt-2 flex flex-wrap gap-3 text-[10px]">
            <span>{citedNews[0].publishedAt ? `${citedNews[0].isAutomated ? "Ingelezen" : "Gepubliceerd"} ${dateFormatter.format(new Date(citedNews[0].publishedAt))}` : "Ingelezen datum onbekend"}</span>
            {citedNews[0].sourceUrl && <a href={citedNews[0].sourceUrl} target="_blank" rel="noreferrer" className="font-semibold text-[#287b6a] underline">Officiële bron</a>}
            {citedNews[0].actionLabel && citedNews[0].sourceUrl && <a href={citedNews[0].sourceUrl} target="_blank" rel="noreferrer" className="font-semibold text-[#287b6a] underline">{citedNews[0].actionLabel}</a>}
          </div>
          <p className="mt-2 text-[10px] text-muted-foreground">Vaste onderwerpregels selecteerden dit item; er is geen AI-beoordeling of voorspelling gedaan.</p>
        </> : coachPick ? <>
          <h3 className="mt-1 text-sm font-bold text-[#33483c]">Waarom {coachPick.candidate.title} scoort zoals het doet</h3>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">Er is geen nieuwe relevante nieuwsbron. Deze regelgebaseerde uitleg gebruikt een al gepubliceerde Catch met bron: {coachPick.score.score}/{coachPick.score.possiblePoints}; onbekende criteria leveren geen punten op.</p>
          <ul className="mt-2 space-y-1 text-[10px] leading-4 text-muted-foreground">
            {coachPick.score.criteria.filter((criterion) => criterion.status !== "match").slice(0, 3).map((criterion) => <li key={criterion.key}><strong>{criterion.label} · {criterion.status === "mismatch" ? "wijkt af" : "onbekend"}:</strong> {criterion.detail}</li>)}
          </ul>
          {coachPick.candidate.sourceUrl && <a href={coachPick.candidate.sourceUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-[10px] font-semibold text-[#287b6a] underline">Bron bij deze score-uitleg</a>}
          <p className="mt-2 text-[10px] text-muted-foreground">Er is geen nieuw object of nieuwsfeit verzonnen.</p>
        </> : <p className="mt-2 text-xs leading-5 text-muted-foreground" data-testid="empty-insight-of-day">Geen relevante, bronvermelde openbare update of gepubliceerde Catch beschikbaar. Er is geen inzicht verzonnen.</p>}
      </article>
      <article className="mt-3 rounded-xl border border-[#e2d8c6] bg-[#fbf7ef] p-4" data-testid="newsfeed-coach-pick">
        <p className="mono text-[9px] font-semibold uppercase tracking-[.13em] text-[#8b704b]">Coach Pick van de Dag · bronanalyse, geen AI-selectie</p>
        {catchCandidatesQuery.isLoading ? <p className="mt-2 text-xs text-muted-foreground" role="status">Gepubliceerde kandidaten met bron laden…</p>
          : catchCandidatesQuery.isError ? <p className="mt-2 text-xs text-muted-foreground" role="alert">De Coach Pick is tijdelijk niet beschikbaar.</p>
            : coachPick ? <>
              <h3 className="mt-1 text-sm font-bold text-[#493b2a]">{coachPick.candidate.title}</h3>
              <p className="mt-1 text-[10px] text-muted-foreground">Gekozen op bron-onderbouwde criteria en zichtbare afwijkingen, niet op uiterlijk of hoogste score. Er worden alleen al gepubliceerde Catches met bron bekeken.</p>
              <p className="mt-2 text-[10px]"><strong>Analyse:</strong> {coachPick.score.score}/{coachPick.score.possiblePoints} · {coachPick.evidenceCount}/8 criteria bekend · {coachPick.mismatchCount} bekende afwijkingen.</p>
              <p className="mt-1 text-[10px]"><strong>Kansen:</strong> {coachOpportunities.length ? coachOpportunities.map((item) => item.label).join(" · ") : "Geen bron-onderbouwde pluspunten."}</p>
              <p className="mt-1 text-[10px]"><strong>Risico’s / onbekend:</strong> {coachRisks.length ? coachRisks.map((item) => item.label).join(" · ") : "Geen open criteria in de standaard Golden-match."}</p>
              <p className="mt-1 text-[10px]"><strong>Volgende stap:</strong> controleer de genoemde criteria bij de bron vóór een besluit.</p>
              {coachPick.candidate.sourceUrl && <a href={coachPick.candidate.sourceUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-[10px] font-semibold text-[#287b6a] underline">Bron van deze Catch</a>}
            </> : <p className="mt-2 text-xs leading-5 text-muted-foreground" data-testid="empty-coach-pick">Er is geen gepubliceerde Catch om te analyseren; de Coach Pick blijft leeg.</p>}
      </article>
      <details className="mt-3 rounded-xl border border-border bg-background p-4" data-testid="public-source-status">
        <summary className="cursor-pointer text-xs font-bold">Openbare bronstatus en grenzen</summary>
        <ul className="mt-3 space-y-2 text-[10px] leading-4 text-muted-foreground">
          {PUBLIC_SOURCE_CATALOG.map((source) => <li key={source.id} data-testid={`public-source-${source.id}`}>
            <strong>{source.name} · {source.status}:</strong> {source.detail}
            {"sourceUrl" in source && <><a href={source.sourceUrl} target="_blank" rel="noreferrer" className="ml-1 font-semibold text-[#287b6a] underline">bron</a></>}
          </li>)}
        </ul>
      </details>
      <article className="mt-4 rounded-xl border border-[#d8e2d8] bg-[#f5f8f3] p-4" data-testid="newsfeed-daily-catch">
        <p className="mono text-[9px] font-semibold uppercase tracking-[.13em] text-[#64806d]">Dagelijkse Catch · {dailyKey}</p>
        {dailyCatchQuery.isLoading ? <p className="mt-2 text-xs text-muted-foreground" role="status">Gepubliceerde Catch met bron laden…</p>
          : dailyCatchQuery.isError ? <p className="mt-2 text-xs text-muted-foreground" role="alert">De dagelijkse Catch is tijdelijk niet beschikbaar; er zijn geen nieuwe vondsten opgehaald.</p>
            : dailyCatch ? <>
              <h3 className="mt-1 text-sm font-bold text-[#33483c]">{dailyCatch.title}</h3>
              {dailyCatch.summary && <p className="mt-1 text-xs leading-5 text-muted-foreground">{dailyCatch.summary}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-3 text-[10px]">
                <span>{dailyCatch.sourceLabel}</span>
                {dailyCatch.publishedAt && <span>{dateFormatter.format(new Date(dailyCatch.publishedAt))}</span>}
                <a href={dailyCatch.sourceUrl!} target="_blank" rel="noreferrer" className="font-semibold text-[#287b6a] underline" data-testid="link-newsfeed-daily-catch-source">Catch-bron</a>
                <Link href="/#catch-of-the-day" className="font-semibold text-[#287b6a] underline" data-testid="link-newsfeed-daily-catch">Bekijk Catch of the Day</Link>
              </div>
              <p className="mt-2 text-[10px] text-muted-foreground">Dagselectie uit al door Eli gepubliceerde Catch-items; er wordt niets automatisch gepubliceerd.</p>
            </> : <p className="mt-2 text-xs leading-5 text-muted-foreground" data-testid="empty-newsfeed-daily-catch">Er is geen actieve gepubliceerde Catch met bron; er zijn geen automatische vondsten.</p>}
      </article>
      {query.isLoading ? <p className="mt-4 text-sm text-muted-foreground" role="status">Berichten laden…</p>
        : query.isError ? <p className="mt-4 text-sm text-muted-foreground" role="alert">De nieuwsfeed is tijdelijk niet beschikbaar.</p>
          : citedNews.length ? (
            <div className="mt-4 divide-y divide-border">
              {citedNews.map((post) => (
                <article key={post.id} className="py-3 first:pt-0 last:pb-0">
                  <h3 className="text-sm font-bold">{post.title}</h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">{post.summary}</p>
                  {post.isAutomated && post.whyRelevant && <p className="mt-2 rounded-lg bg-[#f4f6ef] p-2 text-[10px] leading-4 text-[#566b58]" data-testid={`news-relevance-${post.id}`}>{post.whyRelevant}</p>}
                  <details className="mt-2 text-xs text-muted-foreground">
                    <summary className="w-fit cursor-pointer font-semibold text-[#287b6a]">Lees meer</summary>
                    <p className="mt-2 whitespace-pre-wrap leading-5">{post.content}</p>
                  </details>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[10px] text-muted-foreground">
                    {post.publishedAt && <span className="inline-flex items-center gap-1"><CalendarDays size={11} />{post.isAutomated ? "Ingelezen " : ""}{dateFormatter.format(new Date(post.publishedAt))}</span>}
                    {post.sourceLabel && <span>{post.sourceLabel}</span>}
                    <a href={post.sourceUrl!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#287b6a] underline underline-offset-2" data-testid={`link-news-source-${post.id}`}>Bron openen <ArrowUpRight size={11} /></a>
                    {post.isAutomated && post.actionLabel && <a href={post.sourceUrl!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#287b6a] underline underline-offset-2" data-testid={`link-news-action-${post.id}`}>{post.actionLabel} <ArrowUpRight size={11} /></a>}
                  </div>
                </article>
              ))}
            </div>
          ) : <p className="mt-3 text-sm leading-6 text-muted-foreground" data-testid="empty-homepage-newsfeed">Er zijn nog geen gepubliceerde nieuwsberichten met een volledige bronverwijzing.</p>}
    </section>
  );
}

function CommunityBoard() {
  const queryClient = useQueryClient();
  const posts = useQuery({
    queryKey: ["community", "posts"],
    retry: false,
    queryFn: () => customFetch<Array<{ id: string; authorName: string; message: string; createdAt: string }>>("/api/community/posts"),
  });
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const createPost = useMutation({
    mutationFn: (data: { authorName?: string; message: string }) => customFetch("/api/community/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),
    onSuccess: async () => {
      setError("");
      setSuccess("Je bericht is geplaatst.");
      await queryClient.invalidateQueries({ queryKey: ["community", "posts"] });
      formRef.current?.reset();
    },
    onError: (caught) => {
      setSuccess("");
      setError(apiErrorMessage(caught, "Je bericht kon niet worden geplaatst. Probeer het later opnieuw."));
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    const form = new FormData(event.currentTarget);
    createPost.mutate({
      authorName: String(form.get("authorName") ?? "").trim() || undefined,
      message: String(form.get("message") ?? "").trim(),
    });
  }

  return (
    <section className={`${cardClass} lg:col-span-2`} aria-labelledby="community-board-title" data-testid="section-community-board">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,.75fr)]">
        <div>
          <div className="flex items-center gap-2 text-[#287b6a]"><MessageCircle size={15} /><p className="mono text-[10px] uppercase tracking-[0.16em]">Community</p></div>
          <h2 id="community-board-title" className="display mt-3 text-xl font-bold">Communitybord</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">Lees ervaringen en deel een bericht. Gebruik geen persoonsgegevens die je niet openbaar wilt maken.</p>
          {posts.isLoading ? <p className="mt-4 text-sm text-muted-foreground" role="status">Berichten laden…</p>
            : posts.isError ? <p className="mt-4 text-sm text-muted-foreground" role="alert">Het communitybord is tijdelijk niet beschikbaar.</p>
              : posts.data?.length ? (
                <div className="mt-4 max-h-[360px] space-y-2 overflow-y-auto pr-1">
                  {posts.data.map((post) => (
                    <article key={post.id} className="rounded-xl border border-border/80 bg-background p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-bold">{post.authorName}</p><time className="text-[10px] text-muted-foreground">{dateFormatter.format(new Date(post.createdAt))}</time></div>
                      <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-muted-foreground">{post.message}</p>
                    </article>
                  ))}
                </div>
              ) : <p className="mt-4 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Nog geen berichten. Deel als eerste een ervaring.</p>}
        </div>
        <form ref={formRef} onSubmit={submit} className="space-y-3 rounded-xl bg-secondary/50 p-4" data-testid="form-community-post">
          <h3 className="text-sm font-bold">Deel een bericht</h3>
          <label className="block text-xs font-semibold">Weergavenaam (optioneel)
            <input name="authorName" maxLength={80} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm" placeholder="Bezoeker" />
          </label>
          <label className="block text-xs font-semibold">Bericht
            <textarea name="message" required minLength={4} maxLength={1200} rows={4} className="mt-1 w-full resize-y rounded-lg border border-border bg-background px-3 py-2.5 text-sm" placeholder="Wat wil je delen?" data-testid="textarea-community-message" />
          </label>
          <p className="text-[10px] leading-4 text-muted-foreground">Maximaal drie berichten per tien minuten per verbinding.</p>
          {error && <p className="text-xs font-semibold text-destructive" role="alert">{error}</p>}
          {success && <p className="text-xs font-semibold text-[#287b6a]" role="status">{success}</p>}
          <button type="submit" disabled={createPost.isPending} className="w-full rounded-xl bg-primary px-4 py-3 text-xs font-bold text-primary-foreground disabled:opacity-60" data-testid="button-community-submit">{createPost.isPending ? "Plaatsen…" : "Bericht plaatsen"}</button>
        </form>
      </div>
    </section>
  );
}

export function HomepageNewsAndCommunity() {
  return (
    <div className="mt-5 grid gap-5 lg:grid-cols-2">
      <HomepageNewsfeed />
      <CommunityBoard />
    </div>
  );
}

export function HomepageContributionLinks() {
  const query = useGetPublicContributionLinks({
    query: {
      queryKey: getGetPublicContributionLinksQueryKey(),
      retry: false,
      staleTime: 30_000,
    },
  });
  const links: ContributionLinksResponse = query.data ?? [];

  return (
    <section
      className="mt-5 rounded-2xl border border-[#d7e2dc] bg-[#f2f7f3] p-5 sm:p-6"
      aria-labelledby="homepage-contribution-title"
      data-testid="section-homepage-contributions"
    >
      <p className="mono text-[9px] uppercase tracking-[0.15em] text-[#287b6a]">Vrijwillig · geen betaling in RealEstateX</p>
      <h2 id="homepage-contribution-title" className="display mt-1 text-xl font-bold">Draag vrijblijvend bij</h2>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        De rekentools blijven gratis. Kies alleen zelf een bedrag als je dat wilt; er wordt niets gestart zonder jouw klik.
      </p>
      {query.isLoading ? (
        <p className="mt-3 text-xs text-muted-foreground" role="status">Beschikbare bijdrage-links laden…</p>
      ) : query.isError ? (
        <p className="mt-3 text-xs text-muted-foreground" role="alert">Bijdrage-links zijn tijdelijk niet beschikbaar.</p>
      ) : links.length ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {links.map((link) => (
            <a
              key={link.amountEur}
              href={link.href}
              target="_blank"
              rel="noreferrer"
              onClick={() => trackEvent("contribution_click", "realestatex")}
              className="inline-flex min-h-10 items-center rounded-xl border border-[#c9d9d0] bg-white px-3 text-xs font-bold text-[#315c4c] hover:bg-[#e7f1ec]"
              data-testid={`link-home-contribution-${link.amountEur}`}
            >
              €{link.amountEur} via Tikkie
            </a>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-xs text-muted-foreground" data-testid="empty-home-contributions">
          Er zijn momenteel geen bijdrage-links geconfigureerd.
        </p>
      )}
    </section>
  );
}
