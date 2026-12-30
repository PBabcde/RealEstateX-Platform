import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetAdminCatchScannerQueryKey,
  getGetHomepageNewsfeedQueryKey,
  getListAdminHomepageCatchItemsQueryKey,
  getListAdminHomepageNewsfeedQueryKey,
  useCreateCatchDraftFromScannerCandidate,
  useGetAdminCatchScanner,
  useListAdminHomepageNewsfeed,
  useRunCatchConnectorEngine,
  useUpdateHomepageNewsfeedPost,
  type NewsfeedPost,
} from "@workspace/api-client-react";
import { Check, LoaderCircle, Sparkles } from "lucide-react";

const card = "rounded-2xl border border-border bg-card p-5 sm:p-7";
const action = "inline-flex min-h-14 w-full touch-manipulation items-center justify-center gap-2 rounded-xl bg-[#315b40] px-5 py-4 text-base font-bold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-55 sm:w-auto";

function errorMessage(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "data" in error) {
    const data = (error as { data?: unknown }).data;
    if (data && typeof data === "object" && "error" in data && typeof data.error === "string") {
      return data.error;
    }
  }
  return fallback;
}

export function CatchGenerationAction() {
  const queryClient = useQueryClient();
  const dashboard = useGetAdminCatchScanner({ query: { queryKey: getGetAdminCatchScannerQueryKey(), retry: false } });
  const runConnector = useRunCatchConnectorEngine();
  const convertCandidate = useCreateCatchDraftFromScannerCandidate();
  const [feedback, setFeedback] = useState<{ state: "success" | "error"; message: string } | null>(null);
  const pending = runConnector.isPending || convertCandidate.isPending;

  async function generate() {
    setFeedback(null);
    try {
      const run = await runConnector.mutateAsync();
      const refreshedDashboard = await dashboard.refetch();
      if (refreshedDashboard.isError || !refreshedDashboard.data) {
        throw new Error("De nieuwe kandidaten konden niet worden geladen; er is niets gepubliceerd.");
      }
      const candidates = [
        ...refreshedDashboard.data.dailyCandidates,
        ...refreshedDashboard.data.archiveCandidates,
      ];
      const unconverted = [...new Map(candidates
        .filter((candidate) => candidate.status === "concept" && !candidate.catchId)
        .map((candidate) => [candidate.id, candidate])).values()];
      let converted = 0;
      let failed = 0;
      for (const candidate of unconverted) {
        try {
          await convertCandidate.mutateAsync({ id: candidate.id });
          converted += 1;
        } catch {
          failed += 1;
        }
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListAdminHomepageCatchItemsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetAdminCatchScannerQueryKey() }),
      ]);
      const runNote = run.status === "empty"
        ? "Er zijn geen actieve, toegestane bronresultaten; bestaande concepten blijven beschikbaar."
        : run.safeSummary;
      setFeedback({
        state: failed ? "error" : "success",
        message: failed
          ? `${converted} concept(en) klaargezet; ${failed} kandidaat/kandidaten konden niet worden omgezet. Niets is gepubliceerd. ${runNote}`
          : `${converted} nieuw(e) concept(en) klaargezet; bestaande concepten zijn vernieuwd in de lijst. Niets is gepubliceerd. ${runNote}`,
      });
    } catch (error) {
      setFeedback({
        state: "error",
        message: errorMessage(error, "Genereren is mislukt. De bestaande concepten zijn niet gewijzigd."),
      });
    }
  }

  return <section className={`${card} border-[#b8cfba] bg-[#edf5ed]`} aria-labelledby="one-touch-catch-title" data-testid="section-one-touch-catch">
    <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-center">
      <div>
        <p className="mono text-[10px] uppercase tracking-[.16em] text-[#647a68]">PIN-beheer · stap 1 van 3</p>
        <h2 id="one-touch-catch-title" className="display mt-1 text-xl font-bold text-[#263b2b]">Catch-concepten klaarmaken</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#52675a]">Verwerk alleen geregistreerde bronnen waarvoor gebruik is toegestaan en zet bestaande kandidaten klaar als privéconcept. Er worden geen links gescrapet en niets wordt gepubliceerd.</p>
      </div>
      <button type="button" onClick={() => void generate()} disabled={pending || dashboard.isLoading} className={action} aria-busy={pending} data-testid="button-generate-catch-concepts">
        {pending ? <LoaderCircle size={20} className="animate-spin" /> : <Sparkles size={20} />}
        {pending ? "Concepten worden klaargezet…" : "Genereren"}
      </button>
    </div>
    {feedback && <p className={`mt-3 rounded-xl border p-3 text-sm leading-6 ${feedback.state === "error" ? "border-destructive/30 bg-destructive/5 text-destructive" : "border-[#c9dccb] bg-white text-[#315b40]"}`} role={feedback.state === "error" ? "alert" : "status"} data-state={feedback.state} data-testid="feedback-generate-catch">{feedback.message}</p>}
  </section>;
}

function hasHttpsSource(post: NewsfeedPost) {
  if (!post.sourceLabel?.trim() || !post.sourceUrl) return false;
  try {
    return new URL(post.sourceUrl).protocol === "https:";
  } catch {
    return false;
  }
}

export function NewsfeedPublishWorkflow() {
  const queryClient = useQueryClient();
  const posts = useListAdminHomepageNewsfeed({ query: { queryKey: getListAdminHomepageNewsfeedQueryKey(), retry: false } });
  const updatePost = useUpdateHomepageNewsfeedPost();
  const [approved, setApproved] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<Record<string, { state: "pending" | "success" | "error"; message: string }>>({});
  const drafts = (posts.data ?? []).filter((post) =>
    post.archiveStatus !== "archived" && (!post.isPublished || feedback[post.id]?.state === "success"));

  async function publish(post: NewsfeedPost) {
    if (!approved[post.id] || !hasHttpsSource(post)) return;
    setFeedback((current) => ({ ...current, [post.id]: { state: "pending", message: "Nieuwsbericht wordt gepubliceerd…" } }));
    try {
      await updatePost.mutateAsync({ id: post.id, data: { isPublished: true } });
      setApproved((current) => ({ ...current, [post.id]: false }));
      setFeedback((current) => ({ ...current, [post.id]: { state: "success", message: "Nieuwsbericht gepubliceerd." } }));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListAdminHomepageNewsfeedQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetHomepageNewsfeedQueryKey() }),
      ]);
    } catch (error) {
      setFeedback((current) => ({ ...current, [post.id]: { state: "error", message: errorMessage(error, "Publiceren is mislukt. De status is ongewijzigd; probeer opnieuw.") } }));
    }
  }

  return <section className={card} aria-labelledby="newsfeed-publish-title" data-testid="section-newsfeed-publish-workflow">
    <div>
      <p className="mono text-[10px] uppercase tracking-[.16em] text-[#758679]">Nieuwsfeed · eigen beoordeling</p>
      <h2 id="newsfeed-publish-title" className="display mt-1 text-xl font-bold">Nieuws eerst als concept</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">De knop Genereren verwerkt ook nieuws uit toegestane bronnen. Nieuwe berichten blijven privé totdat je ze hier controleert, goedkeurt en apart publiceert.</p>
    </div>
    {posts.isLoading ? <p className="mt-4 text-sm text-muted-foreground" role="status">Nieuwsconcepten laden…</p>
      : posts.isError ? <p className="mt-4 text-sm text-destructive" role="alert" data-testid="error-newsfeed-drafts">Nieuwsconcepten konden niet worden geladen. Probeer het later opnieuw.</p>
        : drafts.length ? <div className="mt-4 space-y-3">{drafts.map((post) => {
          const ready = hasHttpsSource(post);
          const approvedForSession = Boolean(approved[post.id]);
          const state = feedback[post.id];
          return <article key={post.id} className="rounded-xl border border-border bg-background p-4" data-testid={`newsfeed-draft-${post.id}`}>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold">{post.title}</h3>
              <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-bold">{post.isPublished ? "Gepubliceerd" : "Concept"}</span>
            </div>
            <p className="mt-2 text-sm leading-6">{post.summary}</p>
            <p className="mt-2 text-xs text-muted-foreground">{post.sourceLabel || "Bronnaam ontbreekt"}{post.sourceUrl ? <> · <a className="underline" href={post.sourceUrl} target="_blank" rel="noreferrer">bron openen</a></> : " · bron-URL ontbreekt"} · {post.whyRelevant || "Waarom relevant: niet ingevuld"}</p>
            {!post.isPublished && <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <button type="button" disabled={approvedForSession || !ready} onClick={() => { setApproved((current) => ({ ...current, [post.id]: true })); setFeedback((current) => ({ ...current, [post.id]: { state: "success", message: "Goedgekeurd voor deze beheersessie. Publiceren is nog een aparte stap." } })); }} className="inline-flex min-h-14 touch-manipulation items-center justify-center gap-2 rounded-xl border border-[#9ab99f] bg-[#edf5ed] px-4 py-3 text-base font-bold text-[#315b40] disabled:opacity-55" data-testid={`button-approve-news-${post.id}`}>
                <Check size={19} />{approvedForSession ? "Goedgekeurd" : "Goedkeuren"}
              </button>
              <button type="button" disabled={!approvedForSession || !ready || updatePost.isPending} onClick={() => void publish(post)} className="inline-flex min-h-14 touch-manipulation items-center justify-center gap-2 rounded-xl bg-[#315b40] px-4 py-3 text-base font-bold text-white disabled:cursor-not-allowed disabled:opacity-55" data-testid={`button-publish-news-${post.id}`} aria-busy={state?.state === "pending"}>
                {state?.state === "pending" ? <LoaderCircle size={19} className="animate-spin" /> : null}
                {state?.state === "pending" ? "Publiceren…" : "Publiceren"}
              </button>
            </div>}
            {!post.isPublished && !ready && <p className="mt-2 text-sm font-semibold text-amber-800" role="status">Publiceren geblokkeerd: vul eerst een bronnaam en geldige HTTPS-bronlink in bij het nieuwsconcept.</p>}
            {state && <p className={`mt-2 text-sm font-semibold ${state.state === "error" ? "text-destructive" : "text-[#315b40]"}`} role={state.state === "error" ? "alert" : "status"} data-state={state.state} data-testid={`feedback-news-${post.id}`}>{state.message}</p>}
          </article>;
        })}</div>
          : <p className="mt-4 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground" data-testid="empty-newsfeed-drafts">Geen ongepubliceerde nieuwsconcepten. Er wordt niets automatisch gepubliceerd.</p>}
  </section>;
}

