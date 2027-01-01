import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ApiError,
  type HomepageCatch,
  type HomepageCatchInput,
  type HomepageCatchUpdate,
  type RetrievalResponse,
  getListAdminHomepageCatchItemsQueryKey,
  getListHomepageCatchArchiveQueryKey,
  getListHomepageCatchesQueryKey,
  useCreateHomepageCatchOfTheDay,
  useDeleteHomepageCatchOfTheDay,
  useListAdminHomepageCatchItems,
  useRetrieveAssistantContext,
  useUpdateHomepageCatchOfTheDay,
} from "@workspace/api-client-react";
import { AppShell } from "@/components/app-shell";
import { Form } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { Link } from "wouter";
import { ArrowLeft, ArrowUpRight, Check, FileSearch, Plus, ScanSearch, ShieldCheck, Trash2 } from "lucide-react";
import { isValidCatchSourceInput } from "@/lib/catch-creation";
import { CatchScannerWorkspace } from "@/components/catch-scanner-workspace";
import { CatchGenerationAction, NewsfeedPublishWorkflow } from "@/components/one-touch-publish-workflow";
import { HiddenOpportunityFilterChips } from "@/components/hidden-opportunity-filter-chips";
import { HiddenOpportunityPanel } from "@/components/hidden-opportunity-panel";
import {
  matchesHiddenOpportunityFilter,
  scoreHiddenOpportunity,
  sortByHiddenOpportunity,
  type HiddenOpportunityFilterId,
} from "@/lib/hidden-opportunity-score";

const inputClass = "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm";
const panelClass = "rounded-2xl border border-border bg-card p-5 sm:p-7";
type CatchFormValues = {
  title: string; address: string; summary: string; location: string; searchRing: string; ring3Region: string;
  propertyType: string; askingPrice: string; grossYieldPercent: string; energyLabel: string;
  offeringType: string; floorAreaSqm: string; unitCount: string; ownerUseAreaSqm: string;
  monthlyRent: string; wwsPoints: string; permitStatus: string; renovationCost: string;
  monumentStatus: string; vacancyStatus: string; availabilityTiming: string;
  sourceLabel: string; sourceUrl: string; detailUrl: string;
  transformationPotential: string; observedAt: string; remainderUse: string;
};
type PublishFeedback = {
  state: "pending" | "success" | "error";
  message: string;
};
const emptyValues: CatchFormValues = {
  title: "", address: "", summary: "", location: "", searchRing: "", ring3Region: "", propertyType: "",
  askingPrice: "", grossYieldPercent: "", energyLabel: "", offeringType: "", floorAreaSqm: "",
  unitCount: "", ownerUseAreaSqm: "", monthlyRent: "", wwsPoints: "", permitStatus: "",
  renovationCost: "", monumentStatus: "", vacancyStatus: "", availabilityTiming: "",
  sourceLabel: "", sourceUrl: "", detailUrl: "", transformationPotential: "", observedAt: "", remainderUse: "",
};
const toNumber = (value: string): number | null => value.trim() ? Number(value) : null;
const euro = (value: number | null | undefined) => value == null ? "Onbekend" : new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(value);

function valuesFrom(item: HomepageCatch): CatchFormValues {
  return {
    title: item.title, address: item.address ?? "", summary: item.summary, location: item.location, searchRing: item.searchRing ?? "",
    ring3Region: item.ring3Region ?? "", propertyType: item.propertyType ?? "",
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
    availabilityTiming: item.availabilityTiming ?? "", sourceLabel: item.sourceLabel ?? "",
    sourceUrl: item.sourceUrl ?? "", detailUrl: item.detailUrl ?? "",
    transformationPotential: item.transformationPotential ?? "", observedAt: item.observedAt?.slice(0, 10) ?? "",
    remainderUse: item.remainderUse ?? "",
  };
}

function payload(values: CatchFormValues): HomepageCatchInput {
  const number = (value: string) => toNumber(value);
  return {
    title: values.title.trim(), address: values.address.trim(), summary: values.summary.trim(), location: values.location.trim(),
    sourceLabel: values.sourceLabel.trim(), sourceUrl: values.sourceUrl.trim(),
    ...(values.transformationPotential.trim() ? { transformationPotential: values.transformationPotential.trim() } : {}),
    observedAt: values.observedAt || null,
    remainderUse: values.remainderUse ? values.remainderUse as HomepageCatchInput["remainderUse"] : null,
    searchRing: values.searchRing ? values.searchRing as HomepageCatchInput["searchRing"] : null,
    ring3Region: values.searchRing === "ring3" && values.ring3Region ? values.ring3Region as HomepageCatchInput["ring3Region"] : null,
    ...(values.propertyType.trim() ? { propertyType: values.propertyType.trim() } : {}),
    askingPrice: number(values.askingPrice), grossYieldPercent: number(values.grossYieldPercent),
    ...(values.energyLabel.trim() ? { energyLabel: values.energyLabel.trim() } : {}),
    ...(values.offeringType ? { offeringType: values.offeringType as HomepageCatchInput["offeringType"] } : {}),
    floorAreaSqm: number(values.floorAreaSqm), unitCount: number(values.unitCount),
    ownerUseAreaSqm: number(values.ownerUseAreaSqm), monthlyRent: number(values.monthlyRent), wwsPoints: number(values.wwsPoints),
    ...(values.permitStatus ? { permitStatus: values.permitStatus as HomepageCatchInput["permitStatus"] } : {}),
    renovationCost: number(values.renovationCost),
    ...(values.monumentStatus ? { monumentStatus: values.monumentStatus as HomepageCatchInput["monumentStatus"] } : {}),
    ...(values.vacancyStatus ? { vacancyStatus: values.vacancyStatus as HomepageCatchInput["vacancyStatus"] } : {}),
    ...(values.availabilityTiming ? { availabilityTiming: values.availabilityTiming as HomepageCatchInput["availabilityTiming"] } : {}),
    ...(values.detailUrl.trim() ? { detailUrl: values.detailUrl.trim() } : {}),
  };
}

function updatePayload(values: CatchFormValues): HomepageCatchUpdate {
  return {
    ...payload(values),
    propertyType: values.propertyType.trim() || null, energyLabel: values.energyLabel.trim() || null,
    offeringType: values.offeringType ? values.offeringType as HomepageCatchUpdate["offeringType"] : null,
    permitStatus: values.permitStatus ? values.permitStatus as HomepageCatchUpdate["permitStatus"] : null,
    monumentStatus: values.monumentStatus ? values.monumentStatus as HomepageCatchUpdate["monumentStatus"] : null,
    vacancyStatus: values.vacancyStatus ? values.vacancyStatus as HomepageCatchUpdate["vacancyStatus"] : null,
    availabilityTiming: values.availabilityTiming ? values.availabilityTiming as HomepageCatchUpdate["availabilityTiming"] : null,
    sourceLabel: values.sourceLabel.trim() || null, sourceUrl: values.sourceUrl.trim() || null,
    detailUrl: values.detailUrl.trim() || null,
    transformationPotential: values.transformationPotential.trim() || null,
    observedAt: values.observedAt || null,
    remainderUse: values.remainderUse ? values.remainderUse as HomepageCatchUpdate["remainderUse"] : null,
  };
}

function errorText(error: unknown) {
  if (error instanceof ApiError && error.status === 409) return "Maximaal drie Catch-items kunnen tegelijk gepubliceerd zijn. Unpublish eerst een item.";
  if (error instanceof ApiError && error.data && typeof error.data === "object") {
    const message = (error.data as { error?: unknown }).error;
    if (typeof message === "string") return message;
  }
  return "De wijziging is niet opgeslagen. Probeer het opnieuw.";
}

export function CatchAdminSection() {
  const queryClient = useQueryClient();
  const items = useListAdminHomepageCatchItems({ query: { retry: false, queryKey: getListAdminHomepageCatchItemsQueryKey() } });
  const [hiddenFilter, setHiddenFilter] = useState<HiddenOpportunityFilterId>("all");
  const [sortByPotential, setSortByPotential] = useState(false);
  const visibleCatchItems = useMemo(() => {
    const filtered = (items.data ?? []).filter((item) => matchesHiddenOpportunityFilter(item, hiddenFilter));
    return sortByPotential ? sortByHiddenOpportunity(filtered) : filtered;
  }, [items.data, hiddenFilter, sortByPotential]);
  const form = useForm<CatchFormValues>({ defaultValues: emptyValues });
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [publishFeedback, setPublishFeedback] = useState<Record<string, PublishFeedback>>({});
  const [sourceUrlDrafts, setSourceUrlDrafts] = useState<Record<string, string>>({});
  const [approvedCatchSources, setApprovedCatchSources] = useState<Record<string, string>>({});
  const refresh = async () => Promise.all([
    queryClient.invalidateQueries({ queryKey: getListAdminHomepageCatchItemsQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListHomepageCatchesQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListHomepageCatchArchiveQueryKey() }),
  ]);
  const create = useCreateHomepageCatchOfTheDay({ mutation: { onSuccess: refresh } });
  const update = useUpdateHomepageCatchOfTheDay({ mutation: { onSuccess: refresh } });
  const remove = useDeleteHomepageCatchOfTheDay({ mutation: { onSuccess: refresh } });
  const saving = create.isPending || update.isPending;

  async function submit(values: CatchFormValues) {
    setError(""); setNotice("");
    const data = payload(values);
    if (!isValidCatchSourceInput(values.sourceLabel, values.sourceUrl)) {
      setError("Vul een bronnaam en een geldige HTTPS-bronlink in voordat je de Catch opslaat."); return;
    }
    if (Object.values(data).some((value) => typeof value === "number" && !Number.isFinite(value))) {
      setError("Controleer de numerieke velden; er staat een ongeldige waarde in."); return;
    }
    try {
      if (editing) await update.mutateAsync({ id: editing, data: updatePayload(values) });
      else await create.mutateAsync({ data });
      setEditing(null); form.reset(emptyValues);
      setNotice(editing ? "Wijzigingen opgeslagen. De huidige publicatiestatus is niet gewijzigd." : "Concept opgeslagen. Publiceren is een aparte actie.");
    } catch (caught) { setError(errorText(caught)); }
  }

  async function toggle(item: HomepageCatch) {
    if (item.isActive && !window.confirm(`Publicatie van “${item.title}” stoppen?`)) return;
    const hasApprovedSource = approvedCatchSources[item.id] === (item.sourceUrl ?? "");
    if (!item.isActive && !hasApprovedSource) {
      setPublishFeedback((current) => ({ ...current, [item.id]: { state: "error", message: "Keur dit concept eerst goed na controle van de samenvatting en bron." } }));
      return;
    }
    if (!item.isActive && !isValidCatchSourceInput(item.sourceLabel ?? "", item.sourceUrl ?? "")) {
      setPublishFeedback((current) => ({ ...current, [item.id]: { state: "error", message: "Publiceren geblokkeerd: een bronnaam en geldige HTTPS-bronlink ontbreken." } }));
      return;
    }
    setError(""); setNotice("");
    const pendingMessage = item.isActive ? "Publicatie stoppen…" : "Publiceren…";
    setPublishFeedback((current) => ({
      ...current,
      [item.id]: { state: "pending", message: pendingMessage },
    }));
    try {
      await update.mutateAsync({ id: item.id, data: { isActive: !item.isActive } });
      const message = item.isActive ? "Catch niet langer gepubliceerd." : "Catch expliciet gepubliceerd.";
      setNotice(message);
      setApprovedCatchSources((current) => {
        const next = { ...current };
        delete next[item.id];
        return next;
      });
      setPublishFeedback((current) => ({
        ...current,
        [item.id]: { state: "success", message },
      }));
    } catch (caught) {
      setPublishFeedback((current) => ({
        ...current,
        [item.id]: { state: "error", message: errorText(caught) },
      }));
    }
  }
  async function deleteItem(item: HomepageCatch) {
    if (!window.confirm(`“${item.title}” definitief verwijderen?`)) return;
    setError(""); setNotice("");
    try { await remove.mutateAsync({ id: item.id }); setNotice("Catch verwijderd."); }
    catch (caught) { setError(errorText(caught)); }
  }
  async function saveCatchSourceUrl(item: HomepageCatch) {
    const sourceUrl = (sourceUrlDrafts[item.id] ?? item.sourceUrl ?? "").trim();
    setPublishFeedback((current) => ({ ...current, [item.id]: { state: "pending", message: "Bronlink opslaan…" } }));
    if (!isValidCatchSourceInput(item.sourceLabel ?? "", sourceUrl)) {
      setPublishFeedback((current) => ({ ...current, [item.id]: { state: "error", message: "Vul een geldige HTTPS-bronlink in; de bestaande bronnaam blijft behouden." } }));
      return;
    }
    try {
      await update.mutateAsync({ id: item.id, data: { sourceUrl } });
      setSourceUrlDrafts((current) => { const next = { ...current }; delete next[item.id]; return next; });
      setApprovedCatchSources((current) => { const next = { ...current }; delete next[item.id]; return next; });
      setPublishFeedback((current) => ({ ...current, [item.id]: { state: "success", message: "Bronlink opgeslagen. Controleer de bron en keur het concept opnieuw goed." } }));
    } catch (caught) {
      setPublishFeedback((current) => ({ ...current, [item.id]: { state: "error", message: errorText(caught) } }));
    }
  }
  function edit(item: HomepageCatch) { setEditing(item.id); form.reset(valuesFrom(item)); setError(""); setNotice(""); }

  const watch = form.watch();
  return <section className={panelClass} aria-labelledby="catch-admin-title" data-testid="admin-catch-section">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><p className="mono text-[10px] uppercase tracking-[.17em] text-[#758679]">Handmatig beheren · expliciete publicatie</p><h2 id="catch-admin-title" className="display mt-2 text-2xl font-bold tracking-[-.04em]">Catch-kandidaten</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Vul alleen bevestigde feiten in. Lege velden blijven onbekend. Opslaan maakt of wijzigt een concept; alleen de aparte publicatieknop maakt het publiek zichtbaar.</p></div>
       <div className="flex flex-wrap gap-2"><Link href="/control-room/catch-creatie" className="inline-flex items-center gap-2 rounded-xl bg-primary px-3 py-2.5 text-xs font-bold text-primary-foreground" data-testid="link-open-catch-creation"><Plus size={13} /> Scenario openen</Link><Link href="/" className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2.5 text-xs font-bold" data-testid="link-preview-public-catch"><ArrowLeft size={13} /> Publieke Catch</Link></div>
    </div>
    <div className="mt-5 flex gap-3 rounded-xl border border-[#d7e2d8] bg-[#f0f5ef] p-4 text-xs leading-5 text-[#59705d]"><ShieldCheck size={17} className="mt-0.5 shrink-0" /><p><strong>Herkomst zorgvuldig vastleggen.</strong> Een bronverwijzing wordt alleen publiek getoond wanneer zowel bronlabel als URL zijn ingevuld. Bronmateriaal is niet automatisch onafhankelijk gecontroleerd.</p></div>
    <Form {...form}>
      <form onSubmit={form.handleSubmit(submit)} className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="form-create-homepage-catch">
        <label className="text-xs font-semibold">Titel *<input required minLength={3} maxLength={180} className={inputClass} {...form.register("title")} data-testid="input-catch-title" /></label>
        <label className="text-xs font-semibold">Adres *<input required minLength={3} maxLength={240} className={inputClass} {...form.register("address")} data-testid="input-catch-address" /></label>
        <label className="text-xs font-semibold">Locatie *<input required minLength={2} maxLength={160} className={inputClass} {...form.register("location")} data-testid="input-catch-location" /></label>
        <label className="text-xs font-semibold">Zoekring<select className={inputClass} {...form.register("searchRing")} data-testid="select-catch-ring"><option value="">Onbekend / niet ingedeeld</option><option value="ring1">Ring 1 · Gorinchem e.o.</option><option value="ring2">Ring 2 · Het Gooi</option><option value="ring3">Ring 3 · internationaal</option></select></label>
        <label className="text-xs font-semibold">Regio Ring 3<select disabled={watch.searchRing !== "ring3"} className={`${inputClass} disabled:opacity-50`} {...form.register("ring3Region")} data-testid="select-catch-ring3-region"><option value="">Onbekend</option><option value="vlaanderen">Vlaanderen</option><option value="spain">Spanje</option><option value="portugal">Portugal</option><option value="panama">Panama</option></select></label>
        <label className="text-xs font-semibold">Type vastgoed<input maxLength={100} className={inputClass} {...form.register("propertyType")} data-testid="input-catch-property-type" /></label>
        <label className="text-xs font-semibold">Waargenomen op<input type="date" className={inputClass} {...form.register("observedAt")} data-testid="input-catch-observed-at" /><span className="mt-1 block text-[10px] font-normal text-muted-foreground">Leeg betekent: datum onbekend.</span></label>
        <label className="text-xs font-semibold">Vraagprijs (€)<input type="number" min="0" step="0.01" className={inputClass} {...form.register("askingPrice")} data-testid="input-catch-asking-price" /></label>
        <label className="text-xs font-semibold">Bruto BAR (%)<input type="number" min="0" max="100" step="0.01" className={inputClass} {...form.register("grossYieldPercent")} data-testid="input-catch-yield" /></label>
        <label className="text-xs font-semibold">Energielabel<input maxLength={10} placeholder="Onbekend" className={inputClass} {...form.register("energyLabel")} data-testid="input-catch-energy-label" /></label>
        <label className="text-xs font-semibold">Aanbodtype<select className={inputClass} {...form.register("offeringType")} data-testid="select-catch-offering"><option value="">Onbekend</option><option value="koop">Koop</option><option value="huur">Huur</option></select></label>
        <label className="text-xs font-semibold">Oppervlakte (m²)<input type="number" min="0" className={inputClass} {...form.register("floorAreaSqm")} data-testid="input-catch-area" /></label>
        <label className="text-xs font-semibold">Aantal eenheden<input type="number" min="0" className={inputClass} {...form.register("unitCount")} data-testid="input-catch-units" /></label>
        <label className="text-xs font-semibold">Eigen gebruik (m²)<input type="number" min="0" className={inputClass} {...form.register("ownerUseAreaSqm")} data-testid="input-catch-owner-area" /></label>
        <label className="text-xs font-semibold">Gebruik resterende ruimte<select className={inputClass} {...form.register("remainderUse")} data-testid="select-catch-remainder-use"><option value="">Onbekend / niet gekozen</option><option value="rent">Verhuren</option><option value="sell">Verkopen</option><option value="rent_or_sell">Verhuren of verkopen</option></select></label>
        <label className="text-xs font-semibold">Maandhuur (€)<input type="number" min="0" placeholder="Onbekend" className={inputClass} {...form.register("monthlyRent")} data-testid="input-catch-monthly-rent" /></label>
        <label className="text-xs font-semibold">WWS-punten · ingevoerd<input type="number" min="0" className={inputClass} {...form.register("wwsPoints")} data-testid="input-catch-wws" /></label>
        <label className="text-xs font-semibold">Vergunningstatus<select className={inputClass} {...form.register("permitStatus")} data-testid="select-catch-permit"><option value="">Onbekend / niet gecontroleerd</option><option value="not_checked">Niet gecontroleerd</option><option value="checked">Gecontroleerd</option><option value="not_required">Niet vereist</option><option value="blocked">Geblokkeerd</option></select></label>
        <label className="text-xs font-semibold">Renovatiekosten (€)<input type="number" min="0" className={inputClass} {...form.register("renovationCost")} data-testid="input-catch-renovation" /></label>
        <label className="text-xs font-semibold">Monument<select className={inputClass} {...form.register("monumentStatus")} data-testid="select-catch-monument"><option value="">Onbekend</option><option value="yes">Ja</option><option value="no">Nee</option></select></label>
        <label className="text-xs font-semibold">Leegstand<select className={inputClass} {...form.register("vacancyStatus")} data-testid="select-catch-vacancy"><option value="">Onbekend</option><option value="yes">Ja</option><option value="no">Nee</option></select></label>
        <label className="text-xs font-semibold">Beschikbaarheid<select className={inputClass} {...form.register("availabilityTiming")} data-testid="select-catch-timing"><option value="">Onbekend</option><option value="0-3 maanden">0–3 maanden</option><option value="3-6 maanden">3–6 maanden</option><option value="6-12 maanden">6–12 maanden</option><option value="flexibel">Flexibel</option></select></label>
        <label className="text-xs font-semibold">Bronnaam *<input required minLength={1} maxLength={120} className={inputClass} {...form.register("sourceLabel")} data-testid="input-catch-source-label" /></label>
        <label className="text-xs font-semibold">Bron-URL *<input required type="url" className={inputClass} placeholder="https://" {...form.register("sourceUrl")} data-testid="input-catch-source-url" /><span className="mt-1 block text-[10px] font-normal text-muted-foreground">Een geldige HTTPS-link is verplicht; publicatie blijft een aparte actie.</span></label>
        <label className="text-xs font-semibold">Objectdetail-URL<input type="url" className={inputClass} placeholder="https://" {...form.register("detailUrl")} data-testid="input-catch-detail-url" /></label>
        <label className="text-xs font-semibold sm:col-span-2 lg:col-span-3">Transformatiepotentieel<textarea maxLength={500} rows={2} className={inputClass} {...form.register("transformationPotential")} data-testid="textarea-catch-transformation-potential" placeholder="Alleen concrete, handmatig onderbouwde observaties." /><span className="mt-1 block text-[10px] font-normal text-muted-foreground">Niet ingevuld betekent onbekend; dit is geen vergunningsoordeel.</span></label>
        <label className="text-xs font-semibold sm:col-span-2 lg:col-span-3">Korte redennotitie *<textarea required minLength={10} maxLength={1200} rows={3} className={inputClass} {...form.register("summary")} data-testid="textarea-catch-summary" /></label>
        <p className="text-[10px] leading-4 text-muted-foreground sm:col-span-2 lg:col-span-3">Eigenaar-invoer wordt door de API als zodanig vastgelegd. Leeg laten is beter dan een waarde raden; lege bedragen en labels blijven onbekend.</p>
        {error && <p className="text-xs font-semibold text-destructive sm:col-span-2 lg:col-span-3" role="alert" data-testid="error-catch-admin">{error}</p>}
        {notice && <p className="text-xs font-semibold text-[#387153] sm:col-span-2 lg:col-span-3" role="status" data-testid="status-catch-admin">{notice}</p>}
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
          <button disabled={saving} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-60" data-testid="button-save-catch"><Check size={14} />{saving ? "Opslaan…" : editing ? "Wijzigingen opslaan" : "Concept opslaan"}</button>
          {editing && <button type="button" onClick={() => { setEditing(null); form.reset(emptyValues); setError(""); }} className="rounded-xl border border-border px-4 text-xs font-bold" data-testid="button-cancel-catch-edit">Bewerken annuleren</button>}
          {!editing && <span className="inline-flex items-center gap-1.5 px-2 text-[10px] text-muted-foreground"><Plus size={12} /> Nieuw item blijft concept tot apart gepubliceerd</span>}
        </div>
      </form>
    </Form>
    <div id="catch-concept-list" className="mt-8 scroll-mt-6 border-t border-border pt-6" data-testid="catch-concept-list">
      <div className="flex items-end justify-between gap-3"><div><p className="mono text-[9px] uppercase tracking-[.15em] text-[#7c8a7d]">Werkvoorraad</p><h3 className="display mt-1 text-xl font-bold">Concepten en publicaties</h3></div><span className="text-[10px] text-muted-foreground">Maximaal drie tegelijk gepubliceerd</span></div>
      <HiddenOpportunityFilterChips
        selected={hiddenFilter}
        onSelect={setHiddenFilter}
        sortByPotential={sortByPotential}
        onSortByPotentialChange={setSortByPotential}
      />
      <div className="mt-4 space-y-2">
        {items.isLoading ? <div className="skeleton h-20 rounded-xl" role="status" aria-label="Catch-items laden" />
          : items.isError ? <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-xs text-destructive" role="alert" data-testid="error-catch-list">Catch-items konden niet worden geladen. <button onClick={() => items.refetch()} className="ml-1 font-bold underline" data-testid="button-retry-catch-list">Opnieuw proberen</button></div>
            : visibleCatchItems.length ? visibleCatchItems.map((item) => <article key={item.id} className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4 sm:flex-row sm:items-center sm:justify-between" data-testid={`admin-catch-item-${item.id}`}>
              <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h4 className="text-sm font-bold">{item.title || "Titel onbekend"}</h4><span className={`rounded-full px-2 py-1 text-[9px] font-bold ${item.isActive ? "bg-[#e5efe6] text-[#36704c]" : "bg-muted text-muted-foreground"}`} data-testid={`status-catch-${item.id}`}>{item.isActive ? "Gepubliceerd" : "Concept"}</span><span className="rounded-full bg-secondary px-2 py-1 text-[9px] font-bold">{item.ownerEntered ? "Eigenaar ingevoerd" : "Eigenaar-invoer onbekend"}</span></div>
                  <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{item.address || "Adres onbekend"} · {item.location || "Locatie onbekend"} · {item.searchRing === "ring1" ? "Ring 1 · Gorinchem e.o." : item.searchRing === "ring2" ? "Ring 2 · Het Gooi" : item.searchRing === "ring3" ? `Ring 3 · ${item.ring3Region ?? "regio onbekend"}` : "Zoekring onbekend"} · {item.propertyType || "Type onbekend"} · {euro(item.askingPrice)} · {item.sourceLabel && item.sourceUrl ? <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline" data-testid={`admin-source-link-${item.id}`}>{item.sourceLabel}<ArrowUpRight size={10} /></a> : item.sourceLabel ? `${item.sourceLabel} · bron-URL ontbreekt` : "Bronverwijzing onbekend"} · {item.publishedAt ? `Gepubliceerd ${new Intl.DateTimeFormat("nl-NL", { dateStyle: "short", timeStyle: "short" }).format(new Date(item.publishedAt))}` : "Nog niet gepubliceerd"}</p>
                  <p className="mt-2 text-sm leading-6 text-foreground" data-testid={`summary-catch-${item.id}`}>{item.summary || "Samenvatting onbekend."}</p>
                   <HiddenOpportunityPanel candidate={item} assessment={scoreHiddenOpportunity(item)} compact />
              </div>
              <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-start">
                <Link href={`/control-room/catch-creatie?catchId=${encodeURIComponent(item.id)}`} className="rounded-lg border border-[#b9d2c2] px-3 py-2 text-[11px] font-bold text-[#287b6a]" data-testid={`link-catch-scenario-${item.id}`}>Scenario</Link>
                <Link href={`/ai-architect?${new URLSearchParams({ address: item.address ?? "", area: item.floorAreaSqm == null ? "" : String(item.floorAreaSqm) }).toString()}`} className="inline-flex min-h-12 items-center justify-center rounded-lg border border-[#9ab99f] bg-[#edf5ed] px-4 py-3 text-sm font-bold text-[#315b40]" data-testid={`link-ai-architect-catch-${item.id}`}>AI-architect concept</Link>
                <button type="button" onClick={() => edit(item)} className="rounded-lg border border-border px-3 py-2 text-[11px] font-bold" data-testid={`button-edit-catch-${item.id}`}>Bewerken</button>
                {!item.isActive && !isValidCatchSourceInput(item.sourceLabel ?? "", item.sourceUrl ?? "") && <div className="flex w-full flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 sm:min-w-72 sm:max-w-md">
                  <p className="text-sm font-bold text-amber-950">Stap 3 geblokkeerd: bron-URL ontbreekt</p>
                  <p className="text-xs leading-5 text-amber-900">Plak alleen de oorspronkelijke HTTPS-bronlink. Er wordt geen objectpagina opgehaald.</p>
                  <label className="text-xs font-semibold text-amber-950">Bron-URL<input type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" value={sourceUrlDrafts[item.id] ?? item.sourceUrl ?? ""} onChange={(event) => setSourceUrlDrafts((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="https://" className="mt-1 min-h-12 w-full rounded-lg border border-amber-400 bg-white px-3 text-base" data-testid={`input-catch-source-url-inline-${item.id}`} /></label>
                  <button type="button" onClick={() => void saveCatchSourceUrl(item)} disabled={update.isPending} className="min-h-12 touch-manipulation rounded-lg border border-amber-500 bg-white px-4 text-sm font-bold text-amber-950 disabled:opacity-55" data-testid={`button-save-catch-source-url-${item.id}`}>{publishFeedback[item.id]?.state === "pending" ? "Bronlink opslaan…" : "Bronlink opslaan"}</button>
                </div>}
                <div className="flex w-full min-w-56 flex-col gap-2 sm:w-64">
                  {!item.isActive && <div className="rounded-lg border border-[#dce8dc] bg-[#f5f8f3] p-3">
                    <p className="text-xs font-bold text-[#315b40]">Stap 2 · controle en goedkeuring</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">{approvedCatchSources[item.id] === (item.sourceUrl ?? "") ? "Goedgekeurd in deze beheersessie." : "Controleer de samenvatting en bron voordat je goedkeurt."}</p>
                    <button type="button" disabled={approvedCatchSources[item.id] === (item.sourceUrl ?? "")} onClick={() => { setApprovedCatchSources((current) => ({ ...current, [item.id]: item.sourceUrl ?? "" })); setPublishFeedback((current) => ({ ...current, [item.id]: { state: "success", message: "Concept goedgekeurd voor deze beheersessie. Publiceren is nog een aparte stap." } })); }} className="mt-2 min-h-12 w-full touch-manipulation rounded-lg border border-[#9ab99f] bg-white px-4 text-sm font-bold text-[#315b40] disabled:opacity-55" data-testid={`button-approve-catch-${item.id}`}>Goedkeuren</button>
                  </div>}
                  <button
                    type="button"
                    disabled={update.isPending || (!item.isActive && (approvedCatchSources[item.id] !== (item.sourceUrl ?? "") || !isValidCatchSourceInput(item.sourceLabel ?? "", item.sourceUrl ?? "")))}
                    onClick={() => void toggle(item)}
                    aria-busy={publishFeedback[item.id]?.state === "pending"}
                    aria-describedby={!item.isActive && !isValidCatchSourceInput(item.sourceLabel ?? "", item.sourceUrl ?? "") ? `publish-source-required-${item.id}` : undefined}
                    data-state={publishFeedback[item.id]?.state ?? "idle"}
                    className={`inline-flex min-h-12 w-full items-center justify-center rounded-xl border px-4 py-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-60 ${item.isActive ? "border-[#d9bdb4] bg-[#fff7f4] text-[#8c5146]" : "border-[#9ab99f] bg-[#e9f3e9] text-[#245a36]"}`}
                    data-testid={`button-toggle-catch-${item.id}`}
                  >
                    {publishFeedback[item.id]?.state === "pending"
                      ? item.isActive ? "Intrekken…" : "Publiceren…"
                      : item.isActive ? "Publicatie stoppen" : "Publiceren"}
                  </button>
                  {!item.isActive && approvedCatchSources[item.id] !== (item.sourceUrl ?? "") && <p className="text-xs text-muted-foreground">Publiceren wordt actief na goedkeuring.</p>}
                  {!item.isActive && !isValidCatchSourceInput(item.sourceLabel ?? "", item.sourceUrl ?? "") && <p id={`publish-source-required-${item.id}`} className="text-xs font-semibold text-[#755a38]" role="status" data-testid={`status-source-required-${item.id}`}>Een bronnaam en geldige HTTPS-bronlink zijn verplicht. De bron moet ook in het bronregister toegestaan zijn.</p>}
                  {publishFeedback[item.id] && <p className={`text-xs font-semibold ${publishFeedback[item.id].state === "error" ? "text-destructive" : "text-[#387153]"}`} role={publishFeedback[item.id].state === "error" ? "alert" : "status"} data-state={publishFeedback[item.id].state} data-testid={`feedback-catch-action-${item.id}`}>{publishFeedback[item.id].message}</p>}
                </div>
                <button type="button" disabled={remove.isPending} onClick={() => void deleteItem(item)} className="inline-flex items-center gap-1 rounded-lg border border-destructive/30 px-3 py-2 text-[11px] font-bold text-destructive disabled:opacity-60" data-testid={`button-delete-catch-${item.id}`}><Trash2 size={12} /> Verwijderen</button>
              </div>
            </article>) : items.data?.length ? <div className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground" data-testid="empty-hidden-opportunity-filter">Geen Catch voldoet aan dit filter. Kies ‘Alle objecten’ om de volledige lijst te zien.</div> : <div className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground" data-testid="empty-admin-catches"><p className="font-semibold text-foreground">Nog geen Catch-kandidaten.</p><p className="mt-1 text-xs">Voeg een item toe als concept; het wordt niet publiek voordat je expliciet publiceert.</p></div>}
      </div>
    </div>
  </section>;
}

function RagSourceScan() {
  const retrieval = useRetrieveAssistantContext();
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<RetrievalResponse | null>(null);
  const [error, setError] = useState(false);
  async function scan(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(false); setResult(null);
    try { setResult(await retrieval.mutateAsync({ data: { query: search.trim(), topK: 6 } })); }
    catch { setError(true); }
  }
  return <section className={panelClass} aria-labelledby="source-scan-title" data-testid="section-rag-source-scan">
    <div className="flex gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#edf2eb] text-[#55765d]"><FileSearch size={18} /></span><div><p className="mono text-[9px] uppercase tracking-[.16em] text-[#7c8a7d]">Bestaande documenten · geen live web</p><h2 id="source-scan-title" className="display mt-1 text-xl font-bold">Bronnen scannen</h2><p className="mt-1 max-w-2xl text-xs leading-5 text-muted-foreground">Doorzoek de bestaande, aan deze werkruimte gekoppelde documentbronnen. Dit is geen live web- of woningportalscan. De resultaten zijn broncitaten, geen Catch-kandidaat; voer relevante feiten handmatig in en controleer ze.</p></div></div>
    <form onSubmit={scan} className="mt-5 flex flex-col gap-3 sm:flex-row" data-testid="form-rag-source-scan"><label className="flex-1 text-xs font-semibold">Zoekvraag<input required minLength={1} maxLength={1000} value={search} onChange={(event) => setSearch(event.target.value)} className={inputClass} placeholder="Bijvoorbeeld: welke bron behandelt splitsingsvoorwaarden?" data-testid="input-rag-query" /></label><button type="submit" disabled={retrieval.isPending} className="inline-flex min-h-11 items-center justify-center gap-2 self-end rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-60" data-testid="button-rag-scan"><ScanSearch size={14} />{retrieval.isPending ? "Scannen…" : "Scan documenten"}</button></form>
    {retrieval.isPending && <div className="mt-4 space-y-2" role="status" aria-label="Bronnen zoeken"><div className="skeleton h-16 rounded-xl" /><div className="skeleton h-16 rounded-xl" /></div>}
    {error && <p className="mt-4 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-xs text-destructive" role="alert" data-testid="status-rag-error">De bronnenservice kon niet antwoorden. Probeer het later opnieuw.</p>}
    {result && result.citations.length === 0 && <p className="mt-4 rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground" role="status" data-testid="status-rag-empty">Deze zoekvraag leverde geen citaten op. Er zijn geen bronnen om te tonen.</p>}
    {result && result.citations.length > 0 && <div className="mt-4 space-y-2" data-testid="list-rag-citations">{result.citations.map((citation) => <article key={citation.citationId} className="rounded-xl border border-border bg-background p-4" data-testid={`rag-citation-${citation.citationId}`}><div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-xs font-bold">{citation.filename}</h3><span className="mono text-[10px] text-muted-foreground">Relevantie {citation.score.toLocaleString("nl-NL", { maximumFractionDigits: 3 })}</span></div><blockquote className="mt-2 border-l-2 border-[#64816a]/40 pl-3 text-xs leading-5 text-muted-foreground">{citation.quote}</blockquote></article>)}</div>}
  </section>;
}

export function HomepageManagement() {
  return <AppShell><main className="mx-auto min-h-[100dvh] max-w-6xl space-y-5 px-4 py-6 sm:px-6 sm:py-9" data-testid="page-homepage-management">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="mono text-[10px] uppercase tracking-[.17em] text-[#758679]">Control room · Catch</p><h1 className="display mt-2 text-3xl font-bold tracking-[-.05em]">Homepage beheren</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Beheer handmatig ingevoerde kandidaten en brononderzoek. Deze werkruimte blijft achter de bestaande admin/PIN-beveiliging.</p></div><a href="#catch-concept-list" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[#315b40] px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-[#254a33]" data-testid="link-admin-publish-entry">Catch publiceren</a></header>
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#b8cfba] bg-[#edf5ed] p-4 sm:p-5" aria-label="Publicatie via eigenaar-PIN" data-testid="admin-publish-entry">
      <div><p className="text-sm font-bold text-[#315b40]">Publiceren blijft een bewuste actie</p><p className="mt-1 text-xs leading-5 text-[#52675a]">Controleer het concept en de bron. Alleen de eigenaar kan met de bestaande PIN de Catch publiceren.</p></div>
      <a href="#catch-concept-list" className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#9ab99f] bg-white px-4 py-2.5 text-xs font-bold text-[#315b40]" data-testid="link-admin-publish-list">Naar Catch-concepten</a>
    </section>
    <CatchGenerationAction />
     <CatchScannerWorkspace />
    <details id="catch-concepts" open className={panelClass}>
      <summary className="cursor-pointer text-base font-bold" data-testid="summary-advanced-catch-management">Catch-concepten en publicaties</summary>
      <div className="mt-4"><CatchAdminSection /></div>
    </details>
    <NewsfeedPublishWorkflow />
    <details className={panelClass}>
      <summary className="cursor-pointer text-sm font-bold" data-testid="summary-document-source-search">Bestaande documenten doorzoeken</summary>
      <div className="mt-4"><RagSourceScan /></div>
    </details>
    <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-[10px] text-muted-foreground"><span>Publicatie is altijd een expliciete eigenaar-/beheerderactie.</span><Link href="/" className="font-semibold underline underline-offset-4" data-testid="link-management-public-home">Bekijk publieke homepage</Link></footer>
  </main></AppShell>;
}
