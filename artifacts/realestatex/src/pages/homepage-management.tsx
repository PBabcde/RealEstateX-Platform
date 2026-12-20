import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ApiError,
  type HomepageCatch,
  type HomepageCatchInput,
  type HomepageCatchUpdate,
  type RetrievalResponse,
  getGetBusinessSettingsQueryKey,
  getGetHomepageCatchOfTheDayQueryKey,
  getGetHomepageNewsfeedQueryKey,
  getListHomepageCatchesQueryKey,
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
  useRetrieveAssistantContext,
  useUpdateBusinessSettings,
  useUpdateHomepageCatchOfTheDay,
  useUpdateHomepageNewsfeedPost,
} from "@workspace/api-client-react";
import { AppShell } from "@/components/app-shell";
import { CatchListFilterControls } from "@/components/homepage-modules";
import { Form } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { Link } from "wouter";
import {
  createEmptyCatchListFilters,
  createDefaultGoldenProfile,
  filterCatchRecords,
  getTransformSplitSignal,
  mapRagDisplayState,
  scoreGoldenMatch,
  type CatchListFilters,
} from "@/lib/catch-golden";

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
  if (error instanceof ApiError && error.status === 409) {
    return "Maximaal drie catches kunnen tegelijk gepubliceerd zijn. Unpublish een item voordat je een andere publiceert.";
  }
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

type CatchFormValues = {
  title: string; summary: string; location: string; propertyType: string;
  askingPrice: string; grossYieldPercent: string; energyLabel: string; offeringType: string;
  floorAreaSqm: string; unitCount: string; ownerUseAreaSqm: string; monthlyRent: string;
  wwsPoints: string; permitStatus: string; renovationCost: string; monumentStatus: string;
  vacancyStatus: string; availabilityTiming: string; sourceLabel: string; detailUrl: string;
};

const emptyCatchValues: CatchFormValues = {
  title: "", summary: "", location: "", propertyType: "", askingPrice: "", grossYieldPercent: "",
  energyLabel: "", offeringType: "", floorAreaSqm: "", unitCount: "", ownerUseAreaSqm: "",
  monthlyRent: "", wwsPoints: "", permitStatus: "", renovationCost: "", monumentStatus: "",
  vacancyStatus: "", availabilityTiming: "", sourceLabel: "", detailUrl: "",
};

const catchFieldClass = "mt-1 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm";
const optionalNumber = (value: string): number | null => value.trim() ? Number(value) : null;

function catchValues(item: HomepageCatch): CatchFormValues {
  return {
    title: item.title, summary: item.summary, location: item.location, propertyType: item.propertyType ?? "",
    askingPrice: item.askingPrice == null ? "" : String(item.askingPrice),
    grossYieldPercent: item.grossYieldPercent == null ? "" : String(item.grossYieldPercent),
    energyLabel: item.energyLabel ?? "", offeringType: item.offeringType ?? "",
    floorAreaSqm: item.floorAreaSqm == null ? "" : String(item.floorAreaSqm),
    unitCount: item.unitCount == null ? "" : String(item.unitCount),
    ownerUseAreaSqm: item.ownerUseAreaSqm == null ? "" : String(item.ownerUseAreaSqm),
    monthlyRent: item.monthlyRent == null ? "" : String(item.monthlyRent),
    wwsPoints: item.wwsPoints == null ? "" : String(item.wwsPoints),
    permitStatus: item.permitStatus ?? "", renovationCost: item.renovationCost == null ? "" : String(item.renovationCost),
    monumentStatus: item.monumentStatus ?? "", vacancyStatus: item.vacancyStatus ?? "",
    availabilityTiming: item.availabilityTiming ?? "", sourceLabel: item.sourceLabel ?? "", detailUrl: item.detailUrl ?? "",
  };
}

function catchPayload(values: CatchFormValues): HomepageCatchInput {
  const number = (value: string) => optionalNumber(value);
  return {
    title: values.title.trim(), summary: values.summary.trim(), location: values.location.trim(),
    ...(values.propertyType.trim() ? { propertyType: values.propertyType.trim() } : {}),
    askingPrice: number(values.askingPrice), grossYieldPercent: number(values.grossYieldPercent),
    ...(values.energyLabel.trim() ? { energyLabel: values.energyLabel.trim() } : {}),
    ...(values.offeringType ? { offeringType: values.offeringType as HomepageCatchInput["offeringType"] } : {}),
    floorAreaSqm: number(values.floorAreaSqm), unitCount: number(values.unitCount),
    ownerUseAreaSqm: number(values.ownerUseAreaSqm), monthlyRent: number(values.monthlyRent),
    wwsPoints: number(values.wwsPoints),
    ...(values.permitStatus ? { permitStatus: values.permitStatus as HomepageCatchInput["permitStatus"] } : {}),
    renovationCost: number(values.renovationCost),
    ...(values.monumentStatus ? { monumentStatus: values.monumentStatus as HomepageCatchInput["monumentStatus"] } : {}),
    ...(values.vacancyStatus ? { vacancyStatus: values.vacancyStatus as HomepageCatchInput["vacancyStatus"] } : {}),
    ...(values.availabilityTiming ? { availabilityTiming: values.availabilityTiming as HomepageCatchInput["availabilityTiming"] } : {}),
    ...(values.sourceLabel.trim() ? { sourceLabel: values.sourceLabel.trim() } : {}),
    ...(values.detailUrl.trim() ? { detailUrl: values.detailUrl.trim() } : {}),
  };
}

function catchUpdatePayload(values: CatchFormValues): HomepageCatchUpdate {
  return {
    ...catchPayload(values),
    propertyType: values.propertyType.trim() || null,
    energyLabel: values.energyLabel.trim() || null,
    offeringType: values.offeringType ? values.offeringType as HomepageCatchUpdate["offeringType"] : null,
    permitStatus: values.permitStatus ? values.permitStatus as HomepageCatchUpdate["permitStatus"] : null,
    monumentStatus: values.monumentStatus ? values.monumentStatus as HomepageCatchUpdate["monumentStatus"] : null,
    vacancyStatus: values.vacancyStatus ? values.vacancyStatus as HomepageCatchUpdate["vacancyStatus"] : null,
    availabilityTiming: values.availabilityTiming ? values.availabilityTiming as HomepageCatchUpdate["availabilityTiming"] : null,
    sourceLabel: values.sourceLabel.trim() || null,
    detailUrl: values.detailUrl.trim() || null,
  };
}

function CatchScorecard({ values }: { values: CatchFormValues }) {
  const score = scoreGoldenMatch(createDefaultGoldenProfile(), {
    location: values.location, askingPrice: optionalNumber(values.askingPrice), propertyType: values.propertyType,
    summary: values.summary, offeringType: values.offeringType === "koop" || values.offeringType === "huur" ? values.offeringType : null,
    floorAreaSqm: optionalNumber(values.floorAreaSqm), unitCount: optionalNumber(values.unitCount),
    ownerUseAreaSqm: optionalNumber(values.ownerUseAreaSqm), monthlyRent: optionalNumber(values.monthlyRent),
    grossYieldPercent: optionalNumber(values.grossYieldPercent), wwsPoints: optionalNumber(values.wwsPoints),
    permitStatus: values.permitStatus, renovationCost: optionalNumber(values.renovationCost),
    monumentStatus: values.monumentStatus === "yes" || values.monumentStatus === "no" ? values.monumentStatus : null,
    vacancyStatus: values.vacancyStatus === "yes" || values.vacancyStatus === "no" ? values.vacancyStatus : null,
    energyLabel: values.energyLabel, availabilityTiming: values.availabilityTiming || null,
  });
  return <aside className="rounded-xl border border-[#d8e3dc] bg-[#f2f6f1] p-4" data-testid="catch-live-scorecard">
    <div className="flex items-baseline justify-between gap-3"><h3 className="text-sm font-bold">Live matchscore · Golden-profiel</h3><p className="mono text-lg font-bold text-[#287b6a]">{score.score ?? "—"}<span className="text-xs text-muted-foreground"> / 100</span></p></div>
    <p className="mt-1 text-[10px] leading-4 text-muted-foreground">{score.earnedPoints}/{score.possiblePoints} punten. Onbekend telt niet positief mee; dit is geen objectbeoordeling.</p>
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      {score.criteria.filter((criterion) => criterion.status !== "not_configured").map((criterion) => <div key={criterion.key} className="flex justify-between gap-2 rounded-lg border border-[#dce6de] bg-white/70 px-3 py-2 text-[10px]" data-testid={`admin-score-${criterion.key}`}><span>{criterion.label}</span><strong>{criterion.status === "match" ? "Past" : criterion.status === "mismatch" ? "Afwijking" : criterion.status === "data_available" ? "Invoer" : "Onbekend"}</strong></div>)}
    </div>
  </aside>;
}

function CatchAdminSection() {
  const queryClient = useQueryClient();
  const catchItems = useListAdminHomepageCatchItems({
    query: { retry: false, queryKey: getListAdminHomepageCatchItemsQueryKey() },
  });
  const form = useForm<CatchFormValues>({ defaultValues: emptyCatchValues });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [catchError, setCatchError] = useState("");
  const [catchSaved, setCatchSaved] = useState("");
  const [catchFilters, setCatchFilters] = useState<CatchListFilters>(createEmptyCatchListFilters());
  const refresh = async () => Promise.all([
    queryClient.invalidateQueries({ queryKey: getGetHomepageCatchOfTheDayQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListAdminHomepageCatchItemsQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListHomepageCatchesQueryKey() }),
  ]);
  const createCatch = useCreateHomepageCatchOfTheDay({ mutation: { onSuccess: refresh } });
  const updateCatch = useUpdateHomepageCatchOfTheDay({ mutation: { onSuccess: refresh } });
  const deleteCatch = useDeleteHomepageCatchOfTheDay({ mutation: { onSuccess: refresh } });
  const values = form.watch();
  const visibleCatchItems = filterCatchRecords(catchItems.data ?? [], catchFilters);
  const isPending = createCatch.isPending || updateCatch.isPending;

  async function submit(values: CatchFormValues) {
    setCatchError(""); setCatchSaved("");
    const data = catchPayload(values);
    if (Object.values(data).some((value) => typeof value === "number" && !Number.isFinite(value))) {
      setCatchError("Een numeriek veld bevat geen geldig getal."); return;
    }
    try {
      if (editingId) {
        await updateCatch.mutateAsync({ id: editingId, data: catchUpdatePayload(values) });
      } else {
        await createCatch.mutateAsync({ data });
      }
      setEditingId(null);
      form.reset(emptyCatchValues);
      setCatchSaved(editingId ? "Wijzigingen opgeslagen." : "Concept opgeslagen. Publiceren is een aparte handeling.");
    } catch (error) {
      setCatchError(errorText(error));
    }
  }

  async function togglePublication(item: HomepageCatch) {
    setCatchError("");
    try {
      await updateCatch.mutateAsync({ id: item.id, data: { isActive: !item.isActive } });
    } catch (error) {
      setCatchError(errorText(error));
    }
  }

  async function deleteItem(item: HomepageCatch) {
    if (!window.confirm(`Verwijder "${item.title}" definitief?`)) return;
    setCatchError("");
    try {
      await deleteCatch.mutateAsync({ id: item.id });
    } catch (error) {
      setCatchError(errorText(error));
    }
  }

  function edit(item: HomepageCatch) {
    setEditingId(item.id); form.reset(catchValues(item)); setCatchError(""); setCatchSaved("");
  }

  return <section className={panelClass} aria-labelledby="catch-admin-title" data-testid="admin-catch-section">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="mono text-[10px] uppercase tracking-[.16em] text-[#708493]">Handmatig / semi-automatisch</p><h2 id="catch-admin-title" className="display mt-1 text-xl font-bold">Catch of the Day</h2><p className="mt-1 text-xs text-muted-foreground">Kandidaten voer je handmatig in; de scorekaart rekent alleen op ingevulde gegevens. Er is geen live Funda-feed.</p><p className="mt-1 text-xs text-muted-foreground">Aanmaken slaat altijd een concept op. Publiceren vereist een aparte expliciete actie; er is geen auto-publicatie.</p><p className="mt-1 text-[11px] text-muted-foreground">Laat een veld leeg of kies ‘Onbekend’ als het gegeven niet is bevestigd. Een lege waarde wordt niet als matchfeit gepresenteerd.</p></div>
      <Link href="/golden-profiel" className="rounded-lg border border-border px-3 py-2 text-[11px] font-bold text-[#287b6a]" data-testid="link-admin-golden-profile">Golden-profiel</Link>
    </div>
    <Form {...form}>
      <form onSubmit={form.handleSubmit(submit)} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="form-create-homepage-catch">
        <label className="text-xs font-semibold">Titel *<input required minLength={3} maxLength={180} className={catchFieldClass} {...form.register("title")} data-testid="input-catch-title" /></label>
        <label className="text-xs font-semibold">Locatie *<input required minLength={2} maxLength={160} className={catchFieldClass} {...form.register("location")} data-testid="input-catch-location" /></label>
        <label className="text-xs font-semibold">Type vastgoed<input maxLength={100} className={catchFieldClass} {...form.register("propertyType")} data-testid="input-catch-property-type" /></label>
        <label className="text-xs font-semibold">Vraagprijs (€)<input type="number" min="0" step="0.01" className={catchFieldClass} {...form.register("askingPrice")} data-testid="input-catch-asking-price" /></label>
        <label className="text-xs font-semibold">Bruto BAR (%)<input type="number" min="0" max="100" step="0.01" className={catchFieldClass} {...form.register("grossYieldPercent")} data-testid="input-catch-yield" /></label>
        <label className="text-xs font-semibold">Energielabel<input maxLength={10} className={catchFieldClass} {...form.register("energyLabel")} data-testid="input-catch-energy-label" /></label>
        <label className="text-xs font-semibold">Aanbodtype<select className={catchFieldClass} {...form.register("offeringType")} data-testid="select-catch-offering"><option value="">Onbekend</option><option value="koop">Koop</option><option value="huur">Huur</option></select></label>
        <label className="text-xs font-semibold">Oppervlakte (m²)<input type="number" min="0" className={catchFieldClass} {...form.register("floorAreaSqm")} data-testid="input-catch-area" /></label>
        <label className="text-xs font-semibold">Aantal eenheden<input type="number" min="0" className={catchFieldClass} {...form.register("unitCount")} data-testid="input-catch-units" /></label>
        <label className="text-xs font-semibold">Eigen gebruik (m²)<input type="number" min="0" className={catchFieldClass} {...form.register("ownerUseAreaSqm")} data-testid="input-catch-owner-area" /></label>
        <label className="text-xs font-semibold">Maandhuur (€)<input type="number" min="0" className={catchFieldClass} {...form.register("monthlyRent")} data-testid="input-catch-monthly-rent" /></label>
        <label className="text-xs font-semibold">WWS-punten<input type="number" min="0" className={catchFieldClass} {...form.register("wwsPoints")} data-testid="input-catch-wws" /></label>
        <label className="text-xs font-semibold">Vergunningstatus<select className={catchFieldClass} {...form.register("permitStatus")} data-testid="select-catch-permit"><option value="">Onbekend</option><option value="not_checked">Niet gecontroleerd</option><option value="checked">Gecontroleerd</option><option value="not_required">Niet vereist</option><option value="blocked">Geblokkeerd</option></select></label>
        <label className="text-xs font-semibold">Renovatiekosten (€)<input type="number" min="0" className={catchFieldClass} {...form.register("renovationCost")} data-testid="input-catch-renovation" /></label>
        <label className="text-xs font-semibold">Monument<select className={catchFieldClass} {...form.register("monumentStatus")} data-testid="select-catch-monument"><option value="">Onbekend</option><option value="yes">Ja</option><option value="no">Nee</option></select></label>
        <label className="text-xs font-semibold">Leegstand<select className={catchFieldClass} {...form.register("vacancyStatus")} data-testid="select-catch-vacancy"><option value="">Onbekend</option><option value="yes">Ja</option><option value="no">Nee</option></select></label>
        <label className="text-xs font-semibold">Beschikbaarheid<select className={catchFieldClass} {...form.register("availabilityTiming")} data-testid="select-catch-timing"><option value="">Onbekend</option><option value="0-3 maanden">0–3 maanden</option><option value="3-6 maanden">3–6 maanden</option><option value="6-12 maanden">6–12 maanden</option><option value="flexibel">Flexibel</option></select></label>
        <label className="text-xs font-semibold">Bronlabel<input maxLength={120} className={catchFieldClass} {...form.register("sourceLabel")} data-testid="input-catch-source" /></label>
        <label className="text-xs font-semibold">Detailpagina (HTTPS)<input type="url" className={catchFieldClass} placeholder="https://" {...form.register("detailUrl")} data-testid="input-catch-detail-url" /></label>
        <label className="text-xs font-semibold sm:col-span-2 lg:col-span-3">Korte omschrijving *<textarea required minLength={10} maxLength={1200} rows={3} className={catchFieldClass} {...form.register("summary")} data-testid="textarea-catch-summary" /></label>
        <div className="sm:col-span-2 lg:col-span-3"><CatchScorecard values={values} /></div>
        {catchError && <p className="text-xs font-semibold text-destructive sm:col-span-2 lg:col-span-3" role="alert" data-testid="error-catch-admin">{catchError}</p>}
        {catchSaved && <p className="text-xs font-semibold text-[#287b6a] sm:col-span-2 lg:col-span-3" role="status" data-testid="status-catch-saved">{catchSaved}</p>}
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
          <button disabled={isPending} className="rounded-xl bg-primary px-4 py-3 text-xs font-bold text-primary-foreground disabled:opacity-60" data-testid="button-save-catch">{isPending ? "Opslaan…" : editingId ? "Wijzigingen opslaan" : "Concept opslaan"}</button>
          {editingId && <button type="button" onClick={() => { setEditingId(null); form.reset(emptyCatchValues); setCatchError(""); }} className="rounded-xl border border-border px-4 py-3 text-xs font-bold" data-testid="button-cancel-catch-edit">Bewerken annuleren</button>}
        </div>
      </form>
    </Form>
    <div className="mt-6"><p className="mb-2 text-xs font-semibold">Zoek en filter concepten en gepubliceerde items</p><CatchListFilterControls filters={catchFilters} onChange={setCatchFilters} testIdPrefix="admin-catch" /></div>
    <div className="mt-3 space-y-2">
      {catchItems.isLoading ? <div className="skeleton h-16 rounded-xl" role="status" aria-label="Catch-items laden" />
        : catchItems.isError ? <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-xs text-destructive" role="alert">Kansen konden niet worden geladen. <button onClick={() => catchItems.refetch()} className="font-bold underline" data-testid="button-retry-catch-list">Opnieuw proberen</button></div>
          : visibleCatchItems.length ? visibleCatchItems.map((item) => <article key={item.id} className="flex flex-col gap-3 rounded-xl border border-border bg-background p-3 sm:flex-row sm:items-center sm:justify-between" data-testid={`admin-catch-item-${item.id}`}>
            <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-bold">{item.title || "Titel onbekend"}</p><span className={`rounded-full px-2 py-1 text-[9px] font-bold ${item.isActive ? "bg-[#e1eee3] text-[#287b6a]" : "bg-muted text-muted-foreground"}`} data-testid={`status-catch-${item.id}`}>{item.isActive ? "Gepubliceerd" : "Concept"}</span></div><p className="mt-1 text-[11px] text-muted-foreground">{item.location || "Locatie onbekend"} · {item.propertyType || "Type onbekend"} · {item.askingPrice == null ? "Prijs onbekend" : euro(item.askingPrice)} · {item.grossYieldPercent == null ? "BAR onbekend" : `${item.grossYieldPercent}% BAR`} · Golden-matchscore {scoreGoldenMatch(createDefaultGoldenProfile(), item).score ?? "—"}/100 · Transformatie/splitsing: {getTransformSplitSignal(item) === "signal" ? "omschrijving noemt dit" : getTransformSplitSignal(item) === "no_signal" ? "expliciet uitgesloten" : "onbekend"} · {item.publishedAt ? `Gepubliceerd ${formatDateTime(item.publishedAt)}` : "Nog niet gepubliceerd"}</p></div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <button type="button" onClick={() => edit(item)} className="rounded-lg border border-border px-3 py-2 text-[11px] font-bold" data-testid={`button-edit-catch-${item.id}`}>Bewerken</button>
              <button type="button" disabled={updateCatch.isPending} onClick={() => void togglePublication(item)} className={`rounded-lg border px-3 py-2 text-[11px] font-bold disabled:opacity-60 ${item.isActive ? "border-[#d9bdb4] text-[#8c5146]" : "border-[#b9d2c2] text-[#287b6a]"}`} data-testid={`button-toggle-catch-${item.id}`}>{item.isActive ? "Unpublish" : "Publiceren"}</button>
              <button type="button" disabled={deleteCatch.isPending} onClick={() => void deleteItem(item)} className="rounded-lg border border-destructive/30 px-3 py-2 text-[11px] font-bold text-destructive disabled:opacity-60" data-testid={`button-delete-catch-${item.id}`}>Verwijderen</button>
            </div>
          </article>) : catchItems.data?.length ? <p className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground">Geen catch gevonden voor deze zoekopdracht.</p> : <p className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground">Nog geen Catch-kandidaten. Een nieuw item wordt als concept bewaard.</p>}
    </div>
  </section>;
}

function RagSourceScan() {
  const form = useForm<{ query: string }>({ defaultValues: { query: "" } });
  const retrieval = useRetrieveAssistantContext();
  const [result, setResult] = useState<RetrievalResponse | null>(null);
  const [error, setError] = useState(false);

  async function scan(values: { query: string }) {
    setError(false);
    setResult(null);
    try {
      const response = await retrieval.mutateAsync({ data: { query: values.query.trim(), topK: 6 } });
      setResult(response);
    } catch {
      setError(true);
    }
  }

  const displayState = mapRagDisplayState({ loading: retrieval.isPending, error, result });
  return <section className={panelClass} aria-labelledby="rag-source-scan-title" data-testid="section-rag-source-scan">
    <div className="max-w-3xl">
      <p className="mono text-[10px] uppercase tracking-[.16em] text-[#708493]">Bronnen · tenant-scoped</p>
      <h2 id="rag-source-scan-title" className="display mt-1 text-xl font-bold">Bronnen scannen</h2>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">Zoek in de bestaande, aan deze werkruimte gekoppelde documentbronnen. Hieronder tonen we uitsluitend citaties die de retrieval-API teruggeeft; dit is geen live web- of Funda-scan.</p>
    </div>
    <Form {...form}>
      <form onSubmit={form.handleSubmit(scan)} className="mt-4 flex flex-col gap-3 sm:flex-row" data-testid="form-rag-source-scan">
        <label className="flex-1 text-xs font-semibold">Zoekvraag
          <input required minLength={1} maxLength={1000} className={inputClass} placeholder="Bijvoorbeeld: welke bron behandelt de splitsingsvoorwaarden?" {...form.register("query")} data-testid="input-rag-query" />
        </label>
        <button type="submit" disabled={retrieval.isPending} className="min-h-10 self-end rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-60" data-testid="button-rag-scan">{retrieval.isPending ? "Bronnen scannen…" : "Bronnen scannen"}</button>
      </form>
    </Form>
    {displayState === "loading" && <div className="mt-4 space-y-2" role="status" aria-label="Bronnen laden"><div className="skeleton h-14 rounded-xl" /><div className="skeleton h-14 rounded-xl" /></div>}
    {displayState === "error" && <p className="mt-4 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-xs text-destructive" role="alert" data-testid="status-rag-unavailable">De bronnenservice is niet beschikbaar. Er zijn geen citaties om te tonen; probeer het later opnieuw.</p>}
    {displayState === "empty" && <p className="mt-4 rounded-xl border border-dashed border-border p-4 text-xs leading-5 text-muted-foreground" role="status" data-testid="status-rag-empty">Deze zoekactie heeft geen citaties teruggegeven. Er zijn geen bronnen om voor deze vraag te tonen.</p>}
    {displayState === "found" && result && <div className="mt-4 space-y-2" data-testid="list-rag-citations">
      {result.citations.map((citation) => <article key={citation.citationId} className="rounded-xl border border-border bg-background p-4" data-testid={`rag-citation-${citation.citationId}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-xs font-bold">{citation.filename}</h3><span className="mono text-[10px] text-muted-foreground">Relevantie {citation.score.toLocaleString("nl-NL", { maximumFractionDigits: 3 })}</span></div>
        <blockquote className="mt-2 border-l-2 border-[#287b6a]/40 pl-3 text-xs leading-5 text-muted-foreground">“{citation.quote}”</blockquote>
      </article>)}
    </div>}
  </section>;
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
  const newsPosts = useListAdminHomepageNewsfeed();
  const communityPosts = useListAdminCommunityPosts();
  const settings = useGetBusinessSettings();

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

        <CatchAdminSection />
        <RagSourceScan />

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
