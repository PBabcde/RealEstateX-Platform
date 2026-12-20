import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type HomepageCatch,
  getListHomepageCatchesQueryKey,
  useListHomepageCatches,
  customFetch,
} from "@workspace/api-client-react";
import { ArrowUpRight, CalendarDays, MessageCircle, Newspaper, Sparkles } from "lucide-react";
import { Link } from "wouter";
import {
  createEmptyCatchListFilters,
  createDefaultGoldenProfile,
  filterCatchRecords,
  filterGoldenCatches,
  rankGoldenCatches,
  type CatchListFilters,
  type GoldenCatchFilter,
} from "@/lib/catch-golden";

const cardClass = "rounded-2xl border border-border bg-card p-5 sm:p-6";
const dateFormatter = new Intl.DateTimeFormat("nl-NL", { dateStyle: "medium" });
const euroFormatter = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

function apiErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object" && "data" in error && error.data && typeof error.data === "object") {
    const message = (error.data as { error?: unknown }).error;
    if (typeof message === "string") return message;
  }
  return fallback;
}

export function HomepageCatchOfTheDay() {
  const query = useListHomepageCatches({ query: { retry: false, queryKey: getListHomepageCatchesQueryKey() } });
  const [filters, setFilters] = useState<CatchListFilters>(createEmptyCatchListFilters());
  const [matchFilter, setMatchFilter] = useState<GoldenCatchFilter>("all");
  const ranked = rankGoldenCatches(query.data ?? [], createDefaultGoldenProfile());
  const facetIds = new Set(filterCatchRecords(query.data ?? [], filters).map((candidate) => candidate.id));
  const visible = filterGoldenCatches(ranked.filter(({ candidate }) => facetIds.has(candidate.id)), "", matchFilter);
  return (
    <section className={`${cardClass} border-[#e4d8c2] bg-[#f7f1e6]`} aria-labelledby="catch-of-day-title" data-testid="section-catch-of-the-day">
      <div className="flex items-center gap-2 text-[#8b704b]"><Sparkles size={15} /><p className="mono text-[10px] uppercase tracking-[0.16em]">Catch of the Day</p></div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div><h2 id="catch-of-day-title" className="display text-xl font-bold text-[#332c22]">Geselecteerde kansen</h2><p className="mt-1 text-xs text-[#76674f]">Maximaal drie expliciet gepubliceerde items · handmatig samengesteld</p></div>
        <Link href="/golden-profiel" className="text-xs font-bold text-[#654f31] underline underline-offset-4" data-testid="link-catches-golden-profile">Vergelijk met Golden-profiel</Link>
      </div>
      {!query.isLoading && !query.isError && (query.data?.length ?? 0) > 0 && <div className="mt-4 space-y-3">
        <CatchListFilterControls filters={filters} onChange={setFilters} testIdPrefix="public-catch" />
        <label className="block max-w-xs text-[10px] font-semibold text-[#76674f]">Golden matchstatus<select value={matchFilter} onChange={(event) => setMatchFilter(event.target.value as GoldenCatchFilter)} className="mt-1 w-full rounded-lg border border-[#dfd3c2] bg-white/80 px-3 py-2 text-xs text-[#332c22]" data-testid="select-public-catch-filter"><option value="all">Alle matchstatussen</option><option value="matches">Zonder bekende afwijking</option><option value="review">Controleren / onbekend</option></select></label>
      </div>}
      {query.isLoading ? (
        <div className="mt-4 space-y-2" role="status" aria-label="Catch-lijst laden"><div className="skeleton h-28 rounded-xl" /><div className="skeleton h-28 rounded-xl" /></div>
      ) : query.isError ? (
        <div className="mt-4 text-sm text-[#76674f]" role="alert"><p>De gepubliceerde kandidaat kan nu niet worden geladen.</p><button onClick={() => query.refetch()} className="mt-2 font-semibold underline" data-testid="button-retry-public-catch">Opnieuw proberen</button></div>
      ) : query.data?.length ? visible.length ? <div className="mt-4 grid gap-4 xl:grid-cols-2">
        {visible.map(({ candidate, match }) => <PublicCatchCard key={candidate.id} item={candidate} match={match} />)}
      </div> : <p className="mt-4 rounded-xl border border-dashed border-[#ddcfba] p-4 text-sm text-[#76674f]">Geen gepubliceerde kansen voldoen aan deze zoek- en matchfilters.</p> : (
        <>
          <h2 className="display mt-3 text-xl font-bold text-[#332c22]">Nog geen openbare kans actief</h2>
          <p className="mt-2 text-sm leading-6 text-[#76674f]">Wanneer het team een item handmatig of semi-automatisch samenstelt en expliciet publiceert, verschijnt het hier. Geen live Funda- of marktfeed.</p>
          <Link href="/golden-profiel" className="mt-4 inline-flex rounded-xl border border-[#d8c9ad] bg-white/70 px-4 py-2.5 text-xs font-bold text-[#654f31]" data-testid="link-compare-golden-profile-empty">Bekijk het Golden-profiel</Link>
        </>
      )}
    </section>
  );
}

export function CatchListFilterControls({
  filters,
  onChange,
  testIdPrefix,
}: {
  filters: CatchListFilters;
  onChange: (next: CatchListFilters) => void;
  testIdPrefix: string;
}) {
  const update = <K extends keyof CatchListFilters,>(key: K, value: CatchListFilters[K]) => onChange({ ...filters, [key]: value });
  const fieldClass = "mt-1 w-full rounded-lg border border-[#d4dce1] bg-white/80 px-3 py-2 text-xs text-[#24384a]";
  return <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5" data-testid={`${testIdPrefix}-filter-controls`}>
    <label className="text-[10px] font-semibold text-[#76674f]">Zoek tekst<input value={filters.text} onChange={(event) => update("text", event.target.value)} className={fieldClass} placeholder="Titel, omschrijving, bron…" data-testid={`${testIdPrefix}-filter-text`} /></label>
    <label className="text-[10px] font-semibold text-[#76674f]">Locatie<input value={filters.location} onChange={(event) => update("location", event.target.value)} className={fieldClass} placeholder="Plaats of regio" data-testid={`${testIdPrefix}-filter-location`} /></label>
    <label className="text-[10px] font-semibold text-[#76674f]">Maximaal budget (€)<input type="number" min="0" step="1000" value={filters.maxBudget ?? ""} onChange={(event) => update("maxBudget", event.target.value.trim() ? Number(event.target.value) : null)} className={fieldClass} placeholder="Geen grens" data-testid={`${testIdPrefix}-filter-budget`} /></label>
    <label className="text-[10px] font-semibold text-[#76674f]">Type vastgoed<input value={filters.propertyType} onChange={(event) => update("propertyType", event.target.value)} className={fieldClass} placeholder="Bijv. woonhuis" data-testid={`${testIdPrefix}-filter-property-type`} /></label>
    <label className="text-[10px] font-semibold text-[#76674f]">Transformatie-/splitsingssignaal<select value={filters.transformSignal} onChange={(event) => update("transformSignal", event.target.value as CatchListFilters["transformSignal"])} className={fieldClass} data-testid={`${testIdPrefix}-filter-transform`}>
       <option value="all">Alle signalen</option><option value="signal">Omschrijving noemt transformatie/splitsing</option><option value="no_signal">Expliciet uitgesloten in omschrijving</option><option value="unknown">Onbekend</option>
    </select></label>
    <label className="flex items-start gap-2 rounded-lg border border-[#ded5c7] bg-white/50 p-2 text-[10px] leading-4 text-[#76674f] sm:col-span-2 xl:col-span-5">
      <input type="checkbox" checked={filters.includeUnknown} onChange={(event) => update("includeUnknown", event.target.checked)} className="mt-0.5 accent-[#34765d]" data-testid={`${testIdPrefix}-filter-include-unknown`} />
      Toon ook onbekende/review-items naast resultaten die aan de ingestelde filters voldoen. Onbekend wordt niet als positieve match behandeld.
    </label>
  </div>;
}

function PublicCatchCard({ item, match }: { item: HomepageCatch; match: ReturnType<typeof rankGoldenCatches>[number]["match"] }) {
  return <article className="rounded-xl border border-[#e4d8c2] bg-white/65 p-4" data-testid={`card-public-catch-${item.id}`}>
    <h3 className="display text-lg font-bold text-[#332c22]">{item.title}</h3>
    <p className="mt-1 text-xs font-semibold text-[#76674f]">{item.location || "Locatie onbekend"}{item.propertyType ? ` · ${item.propertyType}` : " · type onbekend"}</p>
    <p className="mt-3 text-sm leading-6 text-[#5d5344]">{item.summary || "Omschrijving onbekend."}</p>
      <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-semibold text-[#76674f]">
       <span className="rounded-full bg-[#f7f1e6] px-2.5 py-1">Kandidaten handmatig ingevoerd</span>
       <span className="rounded-full bg-[#f7f1e6] px-2.5 py-1">Score en volgorde automatisch berekend op ingevulde gegevens</span>
      <span className="rounded-full bg-[#f7f1e6] px-2.5 py-1">Gepubliceerd {item.publishedAt ? dateFormatter.format(new Date(item.publishedAt)) : "datum onbekend"}</span>
      <span className="rounded-full bg-[#f7f1e6] px-2.5 py-1">{item.sourceLabel ? `Ingevoerde bron: ${item.sourceLabel} · niet onafhankelijk gecontroleerd` : "Bronlabel niet opgegeven"}</span>
    </div>
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      <PublicFact label="Vraagprijs" value={item.askingPrice == null ? "Onbekend" : euroFormatter.format(item.askingPrice)} />
      <PublicFact label="Aanbodtype" value={item.offeringType ?? "Onbekend"} />
      <PublicFact label="Bruto BAR" value={item.grossYieldPercent == null ? "Onbekend" : `${item.grossYieldPercent.toLocaleString("nl-NL")}%`} />
      <PublicFact label="Oppervlakte / eenheden" value={`${item.floorAreaSqm == null ? "Oppervlakte onbekend" : `${item.floorAreaSqm} m²`} · ${item.unitCount == null ? "eenheden onbekend" : `${item.unitCount} eenheden`}`} />
      <PublicFact label="Energielabel" value={item.energyLabel || "Onbekend"} />
      <PublicFact label="Maandhuur" value={item.monthlyRent == null ? "Onbekend" : euroFormatter.format(item.monthlyRent)} />
      <PublicFact label="Eigen gebruik" value={item.ownerUseAreaSqm == null ? "Onbekend" : `${item.ownerUseAreaSqm} m²`} />
      <PublicFact label="WWS-punten" value={item.wwsPoints == null ? "Onbekend · niet gevalideerd" : `${item.wwsPoints} · handmatig ingevoerd`} />
      <PublicFact label="Vergunning" value={item.permitStatus == null ? "Onbekend / niet gecontroleerd" : `${item.permitStatus} · door beheer ingevoerd`} />
      <PublicFact label="Monument / leegstand" value={`${item.monumentStatus ?? "monument onbekend"} · ${item.vacancyStatus ?? "leegstand onbekend"}`} />
      <PublicFact label="Renovatiekosten" value={item.renovationCost == null ? "Onbekend" : euroFormatter.format(item.renovationCost)} />
      <PublicFact label="Beschikbaarheid" value={item.availabilityTiming ?? "Onbekend"} />
    </div>
    <details className="mt-3 rounded-lg border border-[#e4d8c2] bg-[#fbf8f1] p-3" data-testid={`details-public-catch-score-${item.id}`}>
      <summary className="cursor-pointer text-xs font-bold text-[#654f31]">Matchscore {match.score ?? "—"} / 100 · {match.earnedPoints}/{match.possiblePoints} punten</summary>
      <ul className="mt-2 space-y-2">{match.criteria.map((criterion) => <li key={criterion.key} className="flex justify-between gap-3 border-t border-[#e8dfd1] pt-2 text-[10px]" data-testid={`public-criterion-${item.id}-${criterion.key}`}><span><strong>{criterion.label}</strong><span className="block mt-0.5 text-[#76674f]">{criterion.detail}</span></span><span className="shrink-0 font-bold">{criterion.status === "match" ? "Past" : criterion.status === "mismatch" ? "Wijkt af" : criterion.status === "data_available" ? "Invoer beschikbaar · geen punten" : criterion.status === "unknown" ? "Onbekend" : "Niet ingesteld"}</span></li>)}</ul>
      <p className="mt-2 text-[10px] leading-4 text-[#76674f]">Indicatief. Onbekende gegevens leveren geen punten op; details zijn niet onafhankelijk geverifieerd.</p>
    </details>
    <p className="mt-3 text-[10px] leading-4 text-[#76674f]">Handmatig ingevoerd of aangeleverd; geen live Funda-/marktfeed, vergunningoordeel of gevalideerde WWS-indicatie.</p>
    <div className="mt-3 flex flex-wrap gap-3">
      {item.detailUrl && <a href={item.detailUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-[#654f31] underline underline-offset-4" data-testid={`link-public-catch-details-${item.id}`}>Open ingevoerde link <ArrowUpRight size={13} /></a>}
      <Link href="/golden-profiel" className="rounded-lg border border-[#d8c9ad] bg-white/70 px-3 py-2 text-xs font-bold text-[#654f31]" data-testid={`link-compare-golden-${item.id}`}>Vergelijk profiel</Link>
    </div>
  </article>;
}

function PublicFact({ label, value }: { label: string; value: string }) {
  return <p className="rounded-lg bg-[#fbf8f1] px-3 py-2 text-xs" data-testid={`public-catch-fact-${label.toLowerCase().replaceAll(" ", "-")}`}><span className="text-[#76674f]">{label}</span><br /><strong>{value}</strong></p>;
}

function HomepageNewsfeed() {
  const query = useQuery({
    queryKey: ["homepage", "newsfeed"],
    retry: false,
    queryFn: () => customFetch<Array<{
      id: string; title: string; summary: string; content: string; sourceLabel?: string | null;
      sourceUrl?: string | null; isPublished: boolean; publishedAt?: string | null;
    }>>("/api/homepage/newsfeed"),
  });
  return (
    <section className={cardClass} aria-labelledby="homepage-news-title" data-testid="section-homepage-newsfeed">
      <div className="flex items-center gap-2 text-[#287b6a]"><Newspaper size={15} /><p className="mono text-[10px] uppercase tracking-[0.16em]">Markt & inzichten</p></div>
      <h2 id="homepage-news-title" className="display mt-3 text-xl font-bold">Nieuwsfeed</h2>
      {query.isLoading ? <p className="mt-4 text-sm text-muted-foreground" role="status">Berichten laden…</p>
        : query.isError ? <p className="mt-4 text-sm text-muted-foreground" role="alert">De nieuwsfeed is tijdelijk niet beschikbaar.</p>
          : query.data?.length ? (
            <div className="mt-4 divide-y divide-border">
              {query.data.map((post) => (
                <article key={post.id} className="py-3 first:pt-0 last:pb-0">
                  <h3 className="text-sm font-bold">{post.title}</h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">{post.summary}</p>
                  <details className="mt-2 text-xs text-muted-foreground">
                    <summary className="w-fit cursor-pointer font-semibold text-[#287b6a]">Lees meer</summary>
                    <p className="mt-2 whitespace-pre-wrap leading-5">{post.content}</p>
                  </details>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[10px] text-muted-foreground">
                    {post.publishedAt && <span className="inline-flex items-center gap-1"><CalendarDays size={11} />{dateFormatter.format(new Date(post.publishedAt))}</span>}
                    {post.sourceLabel && <span>{post.sourceLabel}</span>}
                    {post.sourceUrl && <a href={post.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#287b6a] underline underline-offset-2">Bron <ArrowUpRight size={11} /></a>}
                  </div>
                </article>
              ))}
            </div>
          ) : <p className="mt-3 text-sm leading-6 text-muted-foreground">Er zijn nog geen marktberichten gepubliceerd.</p>}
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
