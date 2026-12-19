import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ApiError,
  getGetBusinessSettingsQueryKey,
  getGetHomepageCatchOfTheDayQueryKey,
  getGetHomepageNewsfeedQueryKey,
  getListAdminCommunityPostsQueryKey,
  getListAdminHomepageCatchItemsQueryKey,
  getListAdminHomepageNewsfeedQueryKey,
  useArchiveHomepageNewsfeedPost,
  useCreateHomepageCatchOfTheDay,
  useCreateHomepageNewsfeedPost,
  useDeleteCommunityPost,
  useDeleteHomepageCatchOfTheDay,
  useDeleteHomepageNewsfeedPost,
  useGetBusinessSettings,
  useListAdminCommunityPosts,
  useListAdminHomepageCatchItems,
  useListAdminHomepageNewsfeed,
  useModerateCommunityPost,
  useRestoreHomepageNewsfeedPost,
  useUpdateBusinessSettings,
  useUpdateHomepageCatchOfTheDay,
  useUpdateHomepageNewsfeedPost,
} from "@workspace/api-client-react";
import { AppShell } from "@/components/app-shell";

const inputClass = "mt-1 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm";
const panelClass = "rounded-2xl border border-border bg-card p-5 sm:p-6";

type NewsDraft = {
  title: string;
  summary: string;
  content: string;
  sourceLabel?: string;
  sourceUrl?: string;
  isPublished: boolean;
};

const emptyNewsDraft: NewsDraft = {
  title: "",
  summary: "",
  content: "",
  sourceLabel: "",
  sourceUrl: "",
  isPublished: false,
};

function errorText(error: unknown): string {
  if (error instanceof ApiError && error.data && typeof error.data === "object") {
    const message = (error.data as { error?: unknown }).error;
    if (typeof message === "string") return message;
  }
  return "Opslaan is niet gelukt. Probeer het opnieuw.";
}

function euro(value: number | null | undefined): string {
  if (value == null) return "—";
  return new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(value);
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat("nl-NL", { dateStyle: "short", timeStyle: "short" }).format(parsed);
}

export function HomepageManagement() {
  const queryClient = useQueryClient();
  const refreshContent = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getListAdminHomepageCatchItemsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getGetHomepageCatchOfTheDayQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getListAdminHomepageNewsfeedQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getGetHomepageNewsfeedQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getListAdminCommunityPostsQueryKey() }),
    ]);
  };
  const catchItems = useListAdminHomepageCatchItems();
  const newsPosts = useListAdminHomepageNewsfeed();
  const communityPosts = useListAdminCommunityPosts();
  const settings = useGetBusinessSettings();

  const createCatch = useCreateHomepageCatchOfTheDay({
    mutation: {
      onSuccess: async () => { await refreshContent(); },
    },
  });
  const updateCatch = useUpdateHomepageCatchOfTheDay({ mutation: { onSuccess: refreshContent } });
  const deleteCatch = useDeleteHomepageCatchOfTheDay({ mutation: { onSuccess: refreshContent } });
  const createNews = useCreateHomepageNewsfeedPost({ mutation: { onSuccess: refreshContent } });
  const updateNews = useUpdateHomepageNewsfeedPost({ mutation: { onSuccess: refreshContent } });
  const archiveNews = useArchiveHomepageNewsfeedPost({ mutation: { onSuccess: refreshContent } });
  const restoreNews = useRestoreHomepageNewsfeedPost({ mutation: { onSuccess: refreshContent } });
  const deleteNews = useDeleteHomepageNewsfeedPost({ mutation: { onSuccess: refreshContent } });
  const moderateCommunity = useModerateCommunityPost({ mutation: { onSuccess: refreshContent } });
  const deleteCommunity = useDeleteCommunityPost({ mutation: { onSuccess: refreshContent } });
  const saveSettings = useUpdateBusinessSettings({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: getGetBusinessSettingsQueryKey() });
      },
    },
  });

  const [catchError, setCatchError] = useState("");
  const [newsError, setNewsError] = useState("");
  const [communityError, setCommunityError] = useState("");
  const [settingsError, setSettingsError] = useState("");
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [newsDraft, setNewsDraft] = useState<NewsDraft>(emptyNewsDraft);
  const [editingNewsId, setEditingNewsId] = useState<string | null>(null);
  const [iban, setIban] = useState("");
  const [showIban, setShowIban] = useState(false);

  useEffect(() => {
    if (!settings.data) return;
    setIban(settings.data.iban ?? "");
    setShowIban(settings.data.showIbanOnManualInvoices);
  }, [settings.data]);

  function createCatchItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCatchError("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const amount = (key: string) => {
      const raw = String(form.get(key) ?? "").trim();
      return raw ? Number(raw) : null;
    };
    const askingPrice = amount("askingPrice");
    const grossYieldPercent = amount("grossYieldPercent");
    if ((askingPrice != null && !Number.isFinite(askingPrice)) || (grossYieldPercent != null && !Number.isFinite(grossYieldPercent))) {
      setCatchError("Vul geldige bedragen en percentages in.");
      return;
    }
    createCatch.mutate({
      data: {
        title: String(form.get("title") ?? "").trim(),
        summary: String(form.get("summary") ?? "").trim(),
        location: String(form.get("location") ?? "").trim(),
        propertyType: String(form.get("propertyType") ?? "").trim() || undefined,
        askingPrice,
        grossYieldPercent,
        energyLabel: String(form.get("energyLabel") ?? "").trim() || undefined,
        detailUrl: String(form.get("detailUrl") ?? "").trim() || undefined,
        isActive: form.get("isActive") === "on",
      },
    }, {
      onSuccess: () => {
        formElement.reset();
        setCatchError("");
      },
      onError: (error) => setCatchError(errorText(error)),
    });
  }

  function submitNews(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNewsError("");
    const data = {
      ...newsDraft,
      title: newsDraft.title.trim(),
      summary: newsDraft.summary.trim(),
      content: newsDraft.content.trim(),
      sourceLabel: newsDraft.sourceLabel?.trim() || undefined,
      sourceUrl: newsDraft.sourceUrl?.trim() || undefined,
    };
    const onSuccess = async () => {
      setNewsDraft(emptyNewsDraft);
      setEditingNewsId(null);
      await refreshContent();
    };
    const onError = (error: unknown) => setNewsError(errorText(error));
    if (editingNewsId) updateNews.mutate({ id: editingNewsId, data }, { onSuccess, onError });
    else createNews.mutate({ data }, { onSuccess, onError });
  }

  function editNews(post: NonNullable<typeof newsPosts.data>[number]) {
    setEditingNewsId(post.id);
    setNewsDraft({
      title: post.title,
      summary: post.summary,
      content: post.content,
      sourceLabel: post.sourceLabel ?? "",
      sourceUrl: post.sourceUrl ?? "",
      isPublished: post.isPublished,
    });
    setNewsError("");
  }

  function saveBusinessSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSettingsError("");
    setSettingsSaved(false);
    saveSettings.mutate({
      data: { iban: iban.trim(), showIbanOnManualInvoices: showIban },
    }, {
      onSuccess: () => setSettingsSaved(true),
      onError: (error) => setSettingsError(errorText(error)),
    });
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6 pb-10">
        <header className="rounded-2xl border border-[#cfdae0] bg-[#f8faf9] p-5 sm:p-7">
          <p className="mono text-[10px] uppercase tracking-[0.18em] text-[#708493]">RealEstateX / beheer</p>
          <h1 className="display mt-2 text-3xl font-bold tracking-[-0.055em] text-[#203648]">Homepage & instellingen</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#667b8a]">Beheer openbare kansen, marktberichten, community-inhoud en de optionele bankrekening voor handmatige facturen.</p>
        </header>

        <section className={panelClass} aria-labelledby="catch-admin-title">
          <h2 id="catch-admin-title" className="display text-xl font-bold">Catch of the Day</h2>
          <p className="mt-1 text-xs text-muted-foreground">Er kan één kans tegelijk actief zijn op de publieke homepage.</p>
          <form onSubmit={createCatchItem} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="form-create-homepage-catch">
            <label className="text-xs font-semibold">Titel *<input name="title" required minLength={3} maxLength={180} className={inputClass} /></label>
            <label className="text-xs font-semibold">Locatie *<input name="location" required minLength={2} maxLength={160} className={inputClass} /></label>
            <label className="text-xs font-semibold">Type vastgoed<input name="propertyType" maxLength={100} className={inputClass} /></label>
            <label className="text-xs font-semibold">Vraagprijs (€)<input name="askingPrice" type="number" min="0" step="0.01" className={inputClass} /></label>
            <label className="text-xs font-semibold">Bruto rendement (%)<input name="grossYieldPercent" type="number" min="0" max="100" step="0.01" className={inputClass} /></label>
            <label className="text-xs font-semibold">Energielabel<input name="energyLabel" maxLength={10} className={inputClass} /></label>
            <label className="text-xs font-semibold sm:col-span-2 lg:col-span-3">Korte omschrijving *<textarea name="summary" required minLength={10} maxLength={1200} rows={3} className={inputClass} /></label>
            <label className="text-xs font-semibold sm:col-span-2 lg:col-span-3">Detailpagina (HTTPS)<input name="detailUrl" type="url" className={inputClass} placeholder="https://" /></label>
            <label className="flex items-start gap-2 text-xs sm:col-span-2 lg:col-span-3"><input name="isActive" type="checkbox" className="mt-0.5" /> Meteen op de homepage activeren</label>
            {catchError && <p className="text-xs font-semibold text-destructive sm:col-span-2 lg:col-span-3" role="alert">{catchError}</p>}
            <button disabled={createCatch.isPending} className="rounded-xl bg-primary px-4 py-3 text-xs font-bold text-primary-foreground disabled:opacity-60 sm:col-span-2 lg:col-span-3">{createCatch.isPending ? "Opslaan…" : "Kans toevoegen"}</button>
          </form>
          <div className="mt-5 space-y-2">
            {catchItems.isLoading ? <p className="text-xs text-muted-foreground" role="status">Kansen laden…</p>
              : catchItems.isError ? <p className="text-xs text-destructive" role="alert">Kansen konden niet worden geladen.</p>
                : catchItems.data?.length ? catchItems.data.map((item) => (
                  <article key={item.id} className="flex flex-col gap-3 rounded-xl border border-border bg-background p-3 sm:flex-row sm:items-center sm:justify-between" data-testid="admin-catch-item">
                    <div><p className="text-sm font-bold">{item.title}</p><p className="mt-1 text-[11px] text-muted-foreground">{item.location} · {euro(item.askingPrice)}{item.grossYieldPercent != null ? ` · ${item.grossYieldPercent}% bruto` : ""}</p></div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => updateCatch.mutate({ id: item.id, data: { isActive: !item.isActive } }, { onError: (error) => setCatchError(errorText(error)) })} className="rounded-lg border border-border px-3 py-2 text-[11px] font-bold" aria-label={item.isActive ? `Deactiveer ${item.title}` : `Activeer ${item.title}`}>{item.isActive ? "Actief · deactiveren" : "Activeren"}</button>
                      <button type="button" onClick={() => { if (window.confirm(`Verwijder "${item.title}"?`)) deleteCatch.mutate({ id: item.id }, { onError: (error) => setCatchError(errorText(error)) }); }} className="rounded-lg border border-destructive/30 px-3 py-2 text-[11px] font-bold text-destructive">Verwijderen</button>
                    </div>
                  </article>
                )) : <p className="text-xs text-muted-foreground">Nog geen kansen aangemaakt.</p>}
          </div>
        </section>

        <section className={panelClass} aria-labelledby="news-admin-title">
          <h2 id="news-admin-title" className="display text-xl font-bold">Nieuwsfeed</h2>
          <p className="mt-1 text-xs text-muted-foreground">Maak berichten als concept aan of publiceer ze direct.</p>
          <form onSubmit={submitNews} className="mt-5 grid gap-3 sm:grid-cols-2" data-testid="form-homepage-news">
            <label className="text-xs font-semibold">Titel *<input required minLength={3} maxLength={180} value={newsDraft.title} onChange={(event) => setNewsDraft({ ...newsDraft, title: event.target.value })} className={inputClass} /></label>
            <label className="text-xs font-semibold">Bron<input maxLength={120} value={newsDraft.sourceLabel ?? ""} onChange={(event) => setNewsDraft({ ...newsDraft, sourceLabel: event.target.value })} className={inputClass} /></label>
            <label className="text-xs font-semibold sm:col-span-2">Samenvatting *<textarea required minLength={10} maxLength={1200} rows={2} value={newsDraft.summary} onChange={(event) => setNewsDraft({ ...newsDraft, summary: event.target.value })} className={inputClass} /></label>
            <label className="text-xs font-semibold sm:col-span-2">Bericht *<textarea required minLength={10} maxLength={12000} rows={4} value={newsDraft.content} onChange={(event) => setNewsDraft({ ...newsDraft, content: event.target.value })} className={inputClass} /></label>
            <label className="text-xs font-semibold sm:col-span-2">Bronlink (HTTPS)<input type="url" value={newsDraft.sourceUrl ?? ""} onChange={(event) => setNewsDraft({ ...newsDraft, sourceUrl: event.target.value })} className={inputClass} placeholder="https://" /></label>
            <label className="flex items-start gap-2 text-xs sm:col-span-2"><input type="checkbox" checked={newsDraft.isPublished} onChange={(event) => setNewsDraft({ ...newsDraft, isPublished: event.target.checked })} className="mt-0.5" /> Publiceren op de homepage</label>
            {newsError && <p className="text-xs font-semibold text-destructive sm:col-span-2" role="alert">{newsError}</p>}
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <button disabled={createNews.isPending || updateNews.isPending} className="rounded-xl bg-primary px-4 py-3 text-xs font-bold text-primary-foreground disabled:opacity-60">{editingNewsId ? "Wijzigingen opslaan" : "Bericht opslaan"}</button>
              {editingNewsId && <button type="button" onClick={() => { setEditingNewsId(null); setNewsDraft(emptyNewsDraft); setNewsError(""); }} className="rounded-xl border border-border px-4 py-3 text-xs font-bold">Bewerken annuleren</button>}
            </div>
          </form>
          <div className="mt-5 space-y-2">
            {newsPosts.isLoading ? <p className="text-xs text-muted-foreground" role="status">Berichten laden…</p>
              : newsPosts.isError ? <p className="text-xs text-destructive" role="alert">Berichten konden niet worden geladen.</p>
                : newsPosts.data?.length ? newsPosts.data.map((post) => (
                  <article key={post.id} className="flex flex-col gap-3 rounded-xl border border-border bg-background p-3 sm:flex-row sm:items-center sm:justify-between" data-testid="admin-news-item">
                    <div>
                      <p className="text-sm font-bold">{post.title}</p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {post.archiveStatus === "archived"
                          ? `Gearchiveerd${post.archivedAt ? ` (${formatDateTime(post.archivedAt)})` : ""}`
                          : post.archiveStatus === "restored"
                            ? `${post.isPublished ? "Gepubliceerd" : "Concept"} · Hersteld${post.restoredAt ? ` (${formatDateTime(post.restoredAt)})` : ""}`
                            : (post.isPublished ? "Gepubliceerd" : "Concept")}
                        {" · "}
                        {post.summary}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => editNews(post)} className="rounded-lg border border-border px-3 py-2 text-[11px] font-bold">Bewerken</button>
                      {post.archiveStatus === "archived" ? (
                        <button
                          type="button"
                          disabled={restoreNews.isPending}
                          onClick={() => restoreNews.mutate({ id: post.id }, { onError: (error) => setNewsError(errorText(error)) })}
                          className="rounded-lg border border-[#287b6a]/40 px-3 py-2 text-[11px] font-bold text-[#287b6a] disabled:opacity-60"
                          data-testid="button-restore-news"
                        >
                          Herstellen
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={archiveNews.isPending}
                          onClick={() => archiveNews.mutate({ id: post.id }, { onError: (error) => setNewsError(errorText(error)) })}
                          className="rounded-lg border border-border px-3 py-2 text-[11px] font-bold disabled:opacity-60"
                          data-testid="button-archive-news"
                        >
                          Archiveren
                        </button>
                      )}
                      <button type="button" onClick={() => { if (window.confirm(`Verwijder "${post.title}"?`)) deleteNews.mutate({ id: post.id }, { onError: (error) => setNewsError(errorText(error)) }); }} className="rounded-lg border border-destructive/30 px-3 py-2 text-[11px] font-bold text-destructive">Verwijderen</button>
                    </div>
                  </article>
                )) : <p className="text-xs text-muted-foreground">Nog geen berichten aangemaakt.</p>}
          </div>
        </section>

        <section className={panelClass} aria-labelledby="community-admin-title">
          <h2 id="community-admin-title" className="display text-xl font-bold">Community modereren</h2>
          <p className="mt-1 text-xs text-muted-foreground">Verberg een bericht voor bezoekers of verwijder het definitief.</p>
          {communityError && <p className="mt-3 text-xs font-semibold text-destructive" role="alert">{communityError}</p>}
          <div className="mt-4 space-y-2">
            {communityPosts.isLoading ? <p className="text-xs text-muted-foreground" role="status">Communityberichten laden…</p>
              : communityPosts.isError ? <p className="text-xs text-destructive" role="alert">Communityberichten konden niet worden geladen.</p>
                : communityPosts.data?.length ? communityPosts.data.map((post) => (
                  <article key={post.id} className="flex flex-col gap-3 rounded-xl border border-border bg-background p-3 sm:flex-row sm:items-start sm:justify-between" data-testid="admin-community-item">
                    <div><p className="text-xs font-bold">{post.authorName} <span className="font-normal text-muted-foreground">· {post.status === "published" ? "zichtbaar" : "verborgen"}</span></p><p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-muted-foreground">{post.message}</p></div>
                    <div className="flex shrink-0 gap-2">
                      <button type="button" onClick={() => moderateCommunity.mutate({ id: post.id, data: { status: post.status === "published" ? "hidden" : "published" } }, { onError: (error) => setCommunityError(errorText(error)) })} className="rounded-lg border border-border px-3 py-2 text-[11px] font-bold">{post.status === "published" ? "Verbergen" : "Publiceren"}</button>
                      <button type="button" onClick={() => { if (window.confirm("Dit bericht definitief verwijderen?")) deleteCommunity.mutate({ id: post.id }, { onError: (error) => setCommunityError(errorText(error)) }); }} className="rounded-lg border border-destructive/30 px-3 py-2 text-[11px] font-bold text-destructive">Verwijderen</button>
                    </div>
                  </article>
                )) : <p className="text-xs text-muted-foreground">Er zijn nog geen communityberichten.</p>}
          </div>
        </section>

        <section className={panelClass} aria-labelledby="business-settings-title">
          <h2 id="business-settings-title" className="display text-xl font-bold">Handmatige factuurgegevens</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">Alleen een statische IBAN-weergave voor handmatige facturen of bevestigingen. Dit activeert geen betaling of betaalprovider.</p>
          <form onSubmit={saveBusinessSettings} className="mt-5 max-w-xl space-y-4" data-testid="form-business-settings">
            <label className="block text-xs font-semibold">Zakelijke IBAN
              <input value={iban} onChange={(event) => setIban(event.target.value)} maxLength={42} autoComplete="off" className={inputClass} placeholder="NL…" data-testid="input-business-iban" />
            </label>
            <label className="flex items-start gap-2 text-xs leading-5"><input type="checkbox" checked={showIban} onChange={(event) => setShowIban(event.target.checked)} className="mt-0.5" data-testid="checkbox-show-iban" /> Toon deze IBAN op handmatige factuurbevestigingen</label>
            {settingsError && <p className="text-xs font-semibold text-destructive" role="alert">{settingsError}</p>}
            {settingsSaved && <p className="text-xs font-semibold text-[#287b6a]" role="status">Handmatige factuurinstelling opgeslagen.</p>}
            <button disabled={saveSettings.isPending} className="rounded-xl bg-primary px-4 py-3 text-xs font-bold text-primary-foreground disabled:opacity-60" data-testid="button-save-business-settings">{saveSettings.isPending ? "Opslaan…" : "Instellingen opslaan"}</button>
          </form>
        </section>
      </div>
    </AppShell>
  );
}
