import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { customFetch, getGetHomepageCatchOfTheDayQueryKey, useGetHomepageCatchOfTheDay } from "@workspace/api-client-react";
import { ArrowUpRight, CalendarDays, MessageCircle, Newspaper, Sparkles } from "lucide-react";
import { Link } from "wouter";
import { createDefaultGoldenProfile, scoreGoldenMatch } from "@/lib/catch-golden";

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
  const query = useGetHomepageCatchOfTheDay({ query: { retry: false, queryKey: getGetHomepageCatchOfTheDayQueryKey() } });
  const item = query.data;
  const match = item ? scoreGoldenMatch(createDefaultGoldenProfile(), {
    location: item.location, askingPrice: item.askingPrice, propertyType: item.propertyType,
    summary: item.summary, offeringType: item.offeringType, floorAreaSqm: item.floorAreaSqm,
    unitCount: item.unitCount, ownerUseAreaSqm: item.ownerUseAreaSqm, monthlyRent: item.monthlyRent,
    grossYieldPercent: item.grossYieldPercent, wwsPoints: item.wwsPoints, permitStatus: item.permitStatus,
    renovationCost: item.renovationCost, monumentStatus: item.monumentStatus, vacancyStatus: item.vacancyStatus,
    energyLabel: item.energyLabel, availabilityTiming: item.availabilityTiming ?? null,
  }) : null;
  return (
    <article className={`${cardClass} border-[#e4d8c2] bg-[#f7f1e6]`} data-testid="section-catch-of-the-day">
      <div className="flex items-center gap-2 text-[#8b704b]"><Sparkles size={15} /><p className="mono text-[10px] uppercase tracking-[0.16em]">Catch of the Day</p></div>
      {query.isLoading ? (
        <p className="mt-4 text-sm text-[#76674f]" role="status">Aanbod laden…</p>
      ) : query.isError ? (
        <div className="mt-4 text-sm text-[#76674f]" role="alert"><p>De gepubliceerde kandidaat kan nu niet worden geladen.</p><button onClick={() => query.refetch()} className="mt-2 font-semibold underline" data-testid="button-retry-public-catch">Opnieuw proberen</button></div>
      ) : item ? (
        <>
          <h2 className="display mt-3 text-xl font-bold text-[#332c22]">{item.title}</h2>
          <p className="mt-1 text-xs font-semibold text-[#76674f]">{item.location}{item.propertyType ? ` · ${item.propertyType}` : ""}</p>
          <p className="mt-3 text-sm leading-6 text-[#5d5344]">{item.summary}</p>
          <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-semibold text-[#76674f]">
            <span className="rounded-full bg-white/70 px-2.5 py-1">Handmatig samengesteld</span>
            <span className="rounded-full bg-white/70 px-2.5 py-1">Gepubliceerd {item.publishedAt ? dateFormatter.format(new Date(item.publishedAt)) : "—"}</span>
            <span className="rounded-full bg-white/70 px-2.5 py-1">{item.sourceLabel ? `Ingevoerde bron: ${item.sourceLabel} · niet onafhankelijk gecontroleerd` : "Bronlabel niet opgegeven"}</span>
            <span className="rounded-full bg-white/70 px-2.5 py-1">{item.permitStatus === "checked" ? "Vergunningstatus: door beheer gemeld als gecontroleerd" : item.permitStatus === "not_required" ? "Vergunningstatus: door beheer gemeld als niet vereist" : item.permitStatus === "blocked" ? "Vergunningstatus: door beheer gemeld als geblokkeerd" : "Vergunningstatus onbekend / niet gecontroleerd"}</span>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <p className="rounded-lg bg-white/70 px-3 py-2 text-xs"><span className="text-[#76674f]">Vraagprijs</span><br /><strong>{item.askingPrice == null ? "Onbekend" : euroFormatter.format(item.askingPrice)}</strong></p>
            <p className="rounded-lg bg-white/70 px-3 py-2 text-xs"><span className="text-[#76674f]">Aanbodtype</span><br /><strong>{item.offeringType ?? "Onbekend"}</strong></p>
            <p className="rounded-lg bg-white/70 px-3 py-2 text-xs"><span className="text-[#76674f]">Bruto BAR</span><br /><strong>{item.grossYieldPercent == null ? "Onbekend" : `${item.grossYieldPercent.toLocaleString("nl-NL")}%`}</strong></p>
            <p className="rounded-lg bg-white/70 px-3 py-2 text-xs"><span className="text-[#76674f]">Oppervlakte / eenheden</span><br /><strong>{item.floorAreaSqm == null ? "Onbekend" : `${item.floorAreaSqm} m²`} · {item.unitCount == null ? "eenheden onbekend" : `${item.unitCount} eenheden`}</strong></p>
            <p className="rounded-lg bg-white/70 px-3 py-2 text-xs"><span className="text-[#76674f]">Energielabel</span><br /><strong>{item.energyLabel || "Onbekend"}</strong></p>
            <p className="rounded-lg bg-white/70 px-3 py-2 text-xs"><span className="text-[#76674f]">Maandhuur</span><br /><strong>{item.monthlyRent == null ? "Onbekend" : euroFormatter.format(item.monthlyRent)}</strong></p>
            <p className="rounded-lg bg-white/70 px-3 py-2 text-xs"><span className="text-[#76674f]">WWS-punten</span><br /><strong>{item.wwsPoints == null ? "Onbekend" : `${item.wwsPoints} · handmatig ingevoerd, niet officieel gevalideerd`}</strong></p>
            <p className="rounded-lg bg-white/70 px-3 py-2 text-xs"><span className="text-[#76674f]">Verbouwkosten</span><br /><strong>{item.renovationCost == null ? "Onbekend" : euroFormatter.format(item.renovationCost)}</strong></p>
            <p className="rounded-lg bg-white/70 px-3 py-2 text-xs"><span className="text-[#76674f]">Monument</span><br /><strong>{item.monumentStatus == null ? "Onbekend" : item.monumentStatus === "yes" ? "Ja · ingevoerd" : "Nee · ingevoerd"}</strong></p>
            <p className="rounded-lg bg-white/70 px-3 py-2 text-xs"><span className="text-[#76674f]">Leegstand</span><br /><strong>{item.vacancyStatus == null ? "Onbekend" : item.vacancyStatus === "yes" ? "Ja · ingevoerd" : "Nee · ingevoerd"}</strong></p>
            <p className="rounded-lg bg-white/70 px-3 py-2 text-xs"><span className="text-[#76674f]">Beschikbaarheid</span><br /><strong>{item.availabilityTiming ?? "Onbekend"}</strong></p>
          </div>
          <p className="mt-3 text-[10px] leading-4 text-[#76674f]">Alle gegevens zijn handmatig ingevoerd of aangeleverd en niet onafhankelijk geverifieerd. Dit is geen live aanbodfeed of vergunning- en WWS-oordeel.</p>
          {match && <details className="mt-4 rounded-xl border border-[#e4d8c2] bg-white/50 p-3" data-testid="details-public-catch-score">
            <summary className="cursor-pointer text-xs font-bold text-[#654f31]">Matchscore {match.score ?? "—"} / 100 · {match.earnedPoints}/{match.possiblePoints} punten</summary>
            <ul className="mt-3 space-y-2">{match.criteria.map((criterion) => <li key={criterion.key} className="flex justify-between gap-3 border-t border-[#e8dfd1] pt-2 text-[10px]" data-testid={`public-criterion-${criterion.key}`}><span><strong>{criterion.label}</strong><span className="block mt-0.5 text-[#76674f]">{criterion.detail}</span></span><span className="shrink-0 font-bold">{criterion.status === "match" ? "Past" : criterion.status === "mismatch" ? "Wijkt af" : criterion.status === "data_available" ? "Invoer" : criterion.status === "unknown" ? "Onbekend" : "Niet ingesteld"}</span></li>)}</ul>
            <p className="mt-2 text-[10px] leading-4 text-[#76674f]">Score is een indicatieve vergelijking met het vaste Golden-profiel. Onbekende gegevens leveren geen punten op. Geen live Funda- of marktfeed.</p>
          </details>}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {item.detailUrl && <a href={item.detailUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-[#654f31] underline underline-offset-4">Open ingevoerde link <ArrowUpRight size={13} /></a>}
            <Link href="/golden-profiel" className="rounded-xl border border-[#d8c9ad] bg-white/70 px-4 py-2.5 text-xs font-bold text-[#654f31] hover:bg-white" data-testid="link-compare-golden-profile">Vergelijk met mijn profiel</Link>
          </div>
        </>
      ) : (
        <>
          <h2 className="display mt-3 text-xl font-bold text-[#332c22]">Nog geen openbare kans actief</h2>
          <p className="mt-2 text-sm leading-6 text-[#76674f]">Wanneer het team een item handmatig of semi-automatisch samenstelt en expliciet publiceert, verschijnt het hier. Geen live Funda- of marktfeed.</p>
          <Link href="/golden-profiel" className="mt-4 inline-flex rounded-xl border border-[#d8c9ad] bg-white/70 px-4 py-2.5 text-xs font-bold text-[#654f31]" data-testid="link-compare-golden-profile-empty">Bekijk het Golden-profiel</Link>
        </>
      )}
    </article>
  );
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
