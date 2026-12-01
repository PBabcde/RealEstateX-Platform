import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { ArrowUpRight, CalendarDays, MessageCircle, Newspaper, Sparkles } from "lucide-react";
import type { MouseEvent } from "react";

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

export function HomepageCatchOfTheDay({ onInterest }: { onInterest: (event: MouseEvent<HTMLButtonElement>, title: string) => void }) {
  const query = useQuery({
    queryKey: ["homepage", "catch-of-the-day"],
    retry: false,
    queryFn: () => customFetch<{
      id: string; title: string; summary: string; location: string; propertyType?: string | null;
      askingPrice?: number | null; grossYieldPercent?: number | null; energyLabel?: string | null;
      detailUrl?: string | null; isActive: boolean; createdAt: string; updatedAt: string;
    } | null>("/api/homepage/catch-of-the-day"),
  });
  const item = query.data;
  return (
    <article className={`${cardClass} border-[#e4d8c2] bg-[#f7f1e6]`} data-testid="section-catch-of-the-day">
      <div className="flex items-center gap-2 text-[#8b704b]"><Sparkles size={15} /><p className="mono text-[10px] uppercase tracking-[0.16em]">Catch of the Day</p></div>
      {query.isLoading ? (
        <p className="mt-4 text-sm text-[#76674f]" role="status">Aanbod laden…</p>
      ) : query.isError ? (
        <p className="mt-4 text-sm text-[#76674f]" role="alert">Het aanbod kan nu niet worden geladen. Probeer het later opnieuw.</p>
      ) : item ? (
        <>
          <h2 className="display mt-3 text-xl font-bold text-[#332c22]">{item.title}</h2>
          <p className="mt-1 text-xs font-semibold text-[#76674f]">{item.location}{item.propertyType ? ` · ${item.propertyType}` : ""}</p>
          <p className="mt-3 text-sm leading-6 text-[#5d5344]">{item.summary}</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {item.askingPrice != null && <p className="rounded-lg bg-white/70 px-3 py-2 text-xs"><span className="text-[#76674f]">Indicatieve prijs</span><br /><strong>{euroFormatter.format(item.askingPrice)}</strong></p>}
            {item.grossYieldPercent != null && <p className="rounded-lg bg-white/70 px-3 py-2 text-xs"><span className="text-[#76674f]">Bruto rendement</span><br /><strong>{item.grossYieldPercent.toLocaleString("nl-NL")}%</strong></p>}
            {item.energyLabel && <p className="rounded-lg bg-white/70 px-3 py-2 text-xs"><span className="text-[#76674f]">Energielabel</span><br /><strong>{item.energyLabel}</strong></p>}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {item.detailUrl && <a href={item.detailUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-[#654f31] underline underline-offset-4">Bekijk details <ArrowUpRight size={13} /></a>}
            <button onClick={(event) => onInterest(event, item.title)} className="rounded-xl border border-[#d8c9ad] bg-white/70 px-4 py-2.5 text-xs font-bold text-[#654f31] hover:bg-white">Vraag informatie aan</button>
          </div>
        </>
      ) : (
        <>
          <h2 className="display mt-3 text-xl font-bold text-[#332c22]">Nog geen openbare kans actief</h2>
          <p className="mt-2 text-sm leading-6 text-[#76674f]">Wanneer het team een item publiceert, verschijnt het hier. Er worden geen objecten automatisch geselecteerd.</p>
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
