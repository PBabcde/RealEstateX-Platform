import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, customFetch, getGetHomepageCatchOfTheDayQueryKey, getGetHomepageNewsfeedQueryKey, getListSalesCampaignDraftsQueryKey, useCreateSalesCampaignDraft, useGenerateSalesPromotionDraft, useListSalesCampaignDrafts, useUpdateSalesCampaignDraft, type CrmContactRecord, type SalesCampaignDraft, type SalesContentOptions, type SalesContentType, type SalesPartnerCategory, type SalesPromotionFocusCircle, type SalesPromotionLanguage, type SalesPromotionTargetType } from "@workspace/api-client-react";
import { ArrowLeft, Check, Copy, Handshake, Pencil, Send, Sparkles, Users } from "lucide-react";
import { Link } from "wouter";
import { AppShell } from "@/components/app-shell";
import { EmptyBlock, ErrorBlock, LoadingBlock, SectionHeading } from "@/components/ui-elements";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

type Lead = {
  id: string;
  name: string;
  email: string | null;
  company: string | null;
  status: string;
  segment: string;
  platform: string;
  notes: string | null;
  leadScore: number;
  createdAt: string;
  metadata: Record<string, unknown>;
};
type DraftResult = {
  contentType: SalesContentType;
  draft: string;
  partnerCategory: SalesPartnerCategory;
  partnerName?: string | null;
  dealTitle?: string | null;
};
type EditablePartner = CrmContactRecord;
type PartnerFormValue = {
  contactId?: string;
  partnerCategory: SalesPartnerCategory;
  name: string;
  company: string;
  email: string;
  phone: string;
  status: "ACTIVE" | "INACTIVE";
};

const CONTENT_TYPES: Array<{ value: SalesContentType; label: string; description: string }> = [
  { value: "homeowner_energy", label: "Huiseigenaar · verduurzaming", description: "Warmtepomp, isolatie en eerste vervolgstap." },
  { value: "vve_collective", label: "VvE of beheerder · collectief", description: "Een voorzichtige eerste inventarisatie." },
  { value: "realtor_linkedin", label: "Makelaar · LinkedIn-concept", description: "Alleen objecten die nu de status GO hebben." },
  { value: "rental_income", label: "Koper of belegger · huurinkomsten", description: "Mogelijkheden voor verbetering, zonder beloftes." },
];
const CAMPAIGN_TARGETS: Record<SalesContentType, { segment: string; channel: string; title: string }> = {
  homeowner_energy: { segment: "huiseigenaren", channel: "email", title: "Verduurzaming voor huiseigenaren" },
  vve_collective: { segment: "vve-beheerders", channel: "email", title: "Collectieve verduurzaming voor VvE's" },
  realtor_linkedin: { segment: "vastgoedprofessionals", channel: "linkedin", title: "Vastgoedconcept voor LinkedIn" },
  rental_income: { segment: "kopers-en-beleggers", channel: "email", title: "Huurinkomsten voor kopers en beleggers" },
};
const PARTNER_CATEGORIES: Array<{ value: SalesPartnerCategory; label: string }> = [
  { value: "warmtepompen", label: "Warmtepompen" },
  { value: "airco", label: "Airco" },
  { value: "buy_to_let", label: "Buy-to-Let" },
  { value: "makelaar", label: "Makelaar" },
  { value: "adviseur", label: "Adviseur" },
  { value: "vve", label: "VvE-beheerder of adviseur" },
  { value: "investeerder", label: "Investeerder" },
  { value: "overig", label: "Overig" },
];
const PARTNER_CRM_TYPES: Record<SalesPartnerCategory, CrmContactRecord["type"]> = {
  warmtepompen: "PARTNER",
  airco: "PARTNER",
  buy_to_let: "PARTNER",
  makelaar: "MAKELAAR",
  adviseur: "PARTNER",
  vve: "PARTNER",
  investeerder: "INVESTOR",
  overig: "PARTNER",
};
const emptyPartner = (): PartnerFormValue => ({
  partnerCategory: "warmtepompen",
  name: "",
  company: "",
  email: "",
  phone: "",
  status: "ACTIVE",
});
const inferredPartnerCategory = (contact: CrmContactRecord): SalesPartnerCategory =>
  contact.partnerCategory ?? (contact.type === "INVESTOR" ? "investeerder" : contact.type === "MAKELAAR" ? "makelaar" : "overig");
const dateLabel = (value: string) => new Date(value).toLocaleDateString("nl-NL", { dateStyle: "medium" });
const get = <T,>(url: string) => customFetch<T>(url, { method: "GET" });
const friendlyError = (error: unknown) =>
  error instanceof ApiError && typeof error.data === "object" && error.data !== null && "error" in error.data
    ? String(error.data.error)
    : "De aanvraag is niet gelukt. Probeer het opnieuw.";

function PartnerAdministration() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<PartnerFormValue>(emptyPartner);
  const partners = useQuery({
    queryKey: ["crm", "contacts"],
    queryFn: () => get<CrmContactRecord[]>("/api/crm/contacts"),
  });
  const save = useMutation({
    mutationFn: async (value: PartnerFormValue) => {
      const { contactId, ...fields } = value;
      const input = {
        ...fields,
        type: PARTNER_CRM_TYPES[value.partnerCategory],
        company: fields.company.trim(),
        email: fields.email.trim(),
        phone: fields.phone.trim(),
        name: fields.name.trim(),
      };
      return customFetch<CrmContactRecord>(
        contactId ? `/api/crm/contacts/${encodeURIComponent(contactId)}` : "/api/crm/contacts",
        { method: contactId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) },
      );
    },
    onSuccess: () => {
      setForm(emptyPartner());
      void queryClient.invalidateQueries({ queryKey: ["crm", "contacts"] });
      void queryClient.invalidateQueries({ queryKey: ["sales", "content-options"] });
    },
  });
  const contacts = partners.data ?? [];
  const roster = contacts
    .filter((contact) => Boolean(contact.partnerCategory) || ["PARTNER", "MAKELAAR", "INVESTOR"].includes(contact.type))
    .sort((a, b) => a.name.localeCompare(b.name, "nl"));

  function edit(contact: EditablePartner) {
    setForm({
      contactId: contact.contactId,
      partnerCategory: inferredPartnerCategory(contact),
      name: contact.name,
      company: contact.company ?? "",
      email: contact.email ?? "",
      phone: contact.phone ?? "",
      status: contact.status,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return <div className="grid gap-5 xl:grid-cols-[0.82fr_1.18fr]">
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex items-start gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#e9eee6] text-[#607765]"><Handshake size={17} /></span><div><p className="mono text-[9px] uppercase tracking-[0.15em] text-[#68816f]">Partnerregister</p><h2 className="mt-1 text-base font-bold">{form.contactId ? "Partnergegevens bewerken" : "Partner toevoegen"}</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">Opgeslagen als losstaand CRM-contact. Geen leadkoppeling.</p></div></div>
      {partners.isPending ? <div className="mt-5"><LoadingBlock /></div> : partners.isError ? <div className="mt-5"><ErrorBlock message={friendlyError(partners.error)} onRetry={() => void partners.refetch()} /></div> :
        <form className="mt-5 space-y-3" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); save.mutate(form); }}>
          <label className="block text-[10px] font-semibold">Expertisegebied
            <select value={form.partnerCategory} onChange={(event) => setForm({ ...form, partnerCategory: event.target.value as SalesPartnerCategory })} className="mt-1 min-h-10 w-full rounded-lg border border-border bg-background px-3 text-xs" data-testid="select-content-partner-category">{PARTNER_CATEGORIES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
          </label>
          <label className="block text-[10px] font-semibold">Naam *
            <input required maxLength={200} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="mt-1 min-h-10 w-full rounded-lg border border-border bg-background px-3 text-xs" data-testid="input-content-partner-name" />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-[10px] font-semibold">Organisatie
              <input maxLength={200} value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} className="mt-1 min-h-10 w-full rounded-lg border border-border bg-background px-3 text-xs" data-testid="input-content-partner-company" />
            </label>
            <label className="block text-[10px] font-semibold">Telefoon
              <input maxLength={40} autoComplete="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} className="mt-1 min-h-10 w-full rounded-lg border border-border bg-background px-3 text-xs" data-testid="input-content-partner-phone" />
            </label>
          </div>
          <label className="block text-[10px] font-semibold">E-mailadres
            <input type="email" maxLength={254} autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className="mt-1 min-h-10 w-full rounded-lg border border-border bg-background px-3 text-xs" data-testid="input-content-partner-email" />
          </label>
          <label className="block text-[10px] font-semibold">Status
          <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as PartnerFormValue["status"] })} className="mt-1 min-h-10 w-full rounded-lg border border-border bg-background px-3 text-xs" data-testid="select-content-partner-status"><option value="ACTIVE">Actief</option><option value="INACTIVE">Inactief</option></select>
          </label>
          {save.isError && <p className="text-xs text-destructive" role="alert">{friendlyError(save.error)}</p>}
          {save.isSuccess && <p className="text-xs text-[#287b6a]" role="status">Partnergegevens opgeslagen.</p>}
          <button type="submit" disabled={save.isPending} className="min-h-10 w-full rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-60" data-testid="button-save-content-partner">{save.isPending ? "Opslaan…" : form.contactId ? "Wijzigingen opslaan" : "Partner opslaan"}</button>
          {form.contactId && <button type="button" onClick={() => { setForm(emptyPartner()); save.reset(); }} className="min-h-9 w-full rounded-xl border border-border px-4 text-xs font-semibold hover:bg-secondary/50">Bewerken annuleren</button>}
        </form>}
    </section>
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="mono text-[9px] uppercase tracking-[0.15em] text-[#68816f]">Los van leads</p><h2 className="mt-1 text-base font-bold">Netwerkpartners</h2></div><span className="rounded-full bg-secondary px-2.5 py-1 text-[10px] font-semibold">{roster.length} partners</span></div>
      {roster.length ? <div className="mt-4 space-y-2">{roster.map((contact) => <article key={contact.contactId} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3" data-testid={`content-partner-${contact.contactId}`}>
        <div className="min-w-0"><p className="truncate text-xs font-bold">{contact.name}</p><p className="mt-1 truncate text-[10px] text-muted-foreground">{contact.partnerCategory ? PARTNER_CATEGORIES.find((category) => category.value === contact.partnerCategory)?.label : "Nog niet ingedeeld"} · {contact.company || contact.email || "Geen organisatiegegevens"}</p><span className={`mt-2 inline-flex rounded-full px-2 py-1 text-[9px] font-semibold ${contact.status === "ACTIVE" ? "bg-[#e3f3ee] text-[#207464]" : "bg-secondary text-muted-foreground"}`}>{contact.status === "ACTIVE" && contact.partnerCategory ? "Actief voor aanbevelingen" : contact.status === "ACTIVE" ? "Nog niet ingedeeld" : "Inactief"}</span></div>
        <button type="button" onClick={() => edit(contact)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-[10px] font-semibold hover:bg-secondary/50" data-testid={`button-edit-content-partner-${contact.contactId}`}><Pencil size={12} /> Bewerken</button>
      </article>)}</div> : <EmptyBlock title="Nog geen partners geregistreerd" description="Voeg een partner toe en wijs een expertisegebied toe om deze voor passende concepten te kunnen selecteren." />}
    </section>
  </div>;
}

function DraftDialog({ lead, onClose }: { lead: Lead | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const options = useQuery({
    queryKey: ["sales", "content-options"],
    queryFn: () => get<SalesContentOptions>("/api/sales/content-options"),
    enabled: Boolean(lead),
  });
  const [contentType, setContentType] = useState<SalesContentType>("homeowner_energy");
  const [partnerContactId, setPartnerContactId] = useState("");
  const [dealId, setDealId] = useState("");
  const [draft, setDraft] = useState("");
  const [title, setTitle] = useState(CAMPAIGN_TARGETS.homeowner_energy.title);
  const generate = useMutation({
    mutationFn: (input: { leadId: string; contentType: SalesContentType; partnerContactId?: string; dealId?: string }) =>
      customFetch<DraftResult>(`/api/sales/leads/${encodeURIComponent(input.leadId)}/content-draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contentType: input.contentType,
          ...(input.partnerContactId ? { partnerContactId: input.partnerContactId } : {}),
          ...(input.dealId ? { dealId: input.dealId } : {}),
        }),
      }),
    onSuccess: (result) => {
      setDraft(result.draft);
      setTitle(CAMPAIGN_TARGETS[result.contentType].title);
      saveDraft.reset();
    },
  });
  const saveDraft = useCreateSalesCampaignDraft({
    mutation: {
      onSuccess: () => { void queryClient.invalidateQueries({ queryKey: getListSalesCampaignDraftsQueryKey() }); },
    },
  });
  const matchingPartners = useMemo(() => {
    const categoryMap: Record<SalesContentType, SalesPartnerCategory[]> = {
      homeowner_energy: ["warmtepompen", "airco", "adviseur"],
      vve_collective: ["vve", "warmtepompen", "adviseur"],
      realtor_linkedin: ["makelaar"],
      rental_income: ["buy_to_let", "investeerder", "adviseur"],
    };
    return (options.data?.partners ?? []).filter((partner) => categoryMap[contentType].includes(partner.category));
  }, [contentType, options.data?.partners]);

  function changeType(value: SalesContentType) {
    setContentType(value);
    setPartnerContactId("");
    setDealId("");
    setDraft("");
    setTitle(CAMPAIGN_TARGETS[value].title);
    generate.reset();
    saveDraft.reset();
  }

  return <Dialog open={Boolean(lead)} onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto p-4 sm:p-6">
      <DialogHeader>
        <DialogTitle>AI-berichtvoorstel maken</DialogTitle>
      <DialogDescription>Genereer op verzoek. Opslaan maakt alleen een concept voor handmatige beoordeling; er wordt niets verzonden of gepubliceerd.</DialogDescription>
      </DialogHeader>
      {lead && <div className="space-y-4">
         <div className="rounded-xl bg-secondary/50 p-3"><p className="text-xs font-bold">{lead.name}</p><p className="mt-1 text-[10px] text-muted-foreground">{lead.company || lead.email || "Contactloze aanvraag"} · aanvraag van {dateLabel(lead.createdAt)}</p></div>
        <label className="block text-xs font-semibold">Doelgroep en berichttype
          <select value={contentType} onChange={(event) => changeType(event.target.value as SalesContentType)} className="mt-1.5 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-xs" data-testid="select-content-type">{CONTENT_TYPES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
          <span className="mt-1 block text-[10px] font-normal text-muted-foreground">{CONTENT_TYPES.find((option) => option.value === contentType)?.description}</span>
        </label>
        {contentType === "realtor_linkedin" && <label className="block text-xs font-semibold">Deal Room-object met status GO *
          <select value={dealId} onChange={(event) => { setDealId(event.target.value); setDraft(""); }} className="mt-1.5 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-xs" data-testid="select-content-deal"><option value="">Selecteer een object</option>{(options.data?.deals ?? []).map((deal) => <option key={deal.dealId} value={deal.dealId}>{deal.title} · {deal.region}</option>)}</select>
        </label>}
        <label className="block text-xs font-semibold">Passende partner
          <select value={partnerContactId} onChange={(event) => setPartnerContactId(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-xs" data-testid="select-content-partner"><option value="">Geen specifieke partner kiezen</option>{matchingPartners.map((partner) => <option key={partner.contactId} value={partner.contactId}>{partner.name}{partner.company ? ` · ${partner.company}` : ""}</option>)}</select>
          {matchingPartners.length === 0 && <span className="mt-1 block text-[10px] font-normal text-muted-foreground">Er is nog geen actieve partner met passende expertise geregistreerd.</span>}
        </label>
        {options.isError && <p className="text-xs text-destructive" role="alert">{friendlyError(options.error)}</p>}
        <button type="button" disabled={generate.isPending || (contentType === "realtor_linkedin" && (!dealId || options.isPending))} onClick={() => generate.mutate({ leadId: lead.id, contentType, ...(partnerContactId ? { partnerContactId } : {}), ...(dealId ? { dealId } : {}) })} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-55" data-testid={`button-generate-content-${lead.id}`}><Sparkles size={14} />{generate.isPending ? "Bericht wordt gemaakt…" : "Genereer voorstel"}</button>
        {generate.isError && <p className="text-xs text-destructive" role="alert" data-testid="text-content-draft-error">{friendlyError(generate.error)}</p>}
        {draft && <section className="space-y-2 rounded-xl border border-border p-3" aria-label="Bewerkbaar berichtvoorstel">
          {generate.data?.partnerName && <p className="inline-flex items-center gap-1.5 rounded-full bg-[#e3f3ee] px-2.5 py-1 text-[10px] font-semibold text-[#207464]"><Handshake size={11} /> Partneradvies: {generate.data.partnerName}</p>}
          {generate.data?.dealTitle && <p className="text-[10px] text-muted-foreground">Deal Room-object: {generate.data.dealTitle}</p>}
          <label className="block text-xs font-semibold">Titel voor handmatige beoordeling
            <input value={title} onChange={(event) => { setTitle(event.target.value); saveDraft.reset(); }} maxLength={180} className="mt-1.5 min-h-10 w-full rounded-lg border border-border bg-background px-3 text-xs" data-testid="input-campaign-draft-title" />
          </label>
          <Textarea value={draft} onChange={(event) => { setDraft(event.target.value); saveDraft.reset(); }} maxLength={6000} rows={8} className="resize-y text-sm leading-6" aria-label="Bewerk het AI-berichtvoorstel" data-testid="textarea-content-draft" />
          <p className="text-[10px] text-muted-foreground">Controleer en bewerk de inhoud, sla het concept op en laat het handmatig goedkeuren voordat je het kopieert of gebruikt.</p>
           <button type="button" disabled={saveDraft.isPending || !draft.trim() || !title.trim()} onClick={() => saveDraft.mutate({ data: {
             targetSegment: CAMPAIGN_TARGETS[contentType].segment,
             channel: CAMPAIGN_TARGETS[contentType].channel,
             title: title.trim(),
             content: draft.trim(),
           } })} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-50" data-testid="button-save-campaign-draft">{saveDraft.isPending ? "Opslaan…" : "Opslaan voor beoordeling"}</button>
          {saveDraft.isError && <p className="text-xs text-destructive" role="alert">{friendlyError(saveDraft.error)}</p>}
          {saveDraft.isSuccess && <p className="text-xs text-[#287b6a]" role="status">Concept opgeslagen voor handmatige beoordeling.</p>}
        </section>}
      </div>}
    </DialogContent>
  </Dialog>;
}

function ContentDrafts() {
  const leadsQuery = useQuery({ queryKey: ["sales", "leads"], queryFn: () => get<Lead[]>("/api/sales/leads") });
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  if (leadsQuery.isPending) return <LoadingBlock />;
  if (leadsQuery.isError) return <ErrorBlock message={friendlyError(leadsQuery.error)} onRetry={() => void leadsQuery.refetch()} />;
  const leads = (leadsQuery.data ?? []).slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return <>
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex items-start gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#e9eee6] text-[#607765]"><Users size={17} /></span><div><h2 className="text-base font-bold">Recente leads</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">Gesorteerd op nieuwste aanvraag. Berichten worden alleen gegenereerd wanneer je ze opvraagt.</p></div></div>
      {leads.length ? <div className="mt-4 divide-y divide-border">{leads.map((lead) => <article key={lead.id} className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center" data-testid={`content-lead-${lead.id}`}>
         <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="truncate text-sm font-bold">{lead.name}</p><span className="rounded-full bg-secondary px-2 py-0.5 text-[9px] font-semibold">{lead.status}</span></div><p className="mt-1 truncate text-xs text-muted-foreground">{lead.company || lead.email || "Contactloze aanvraag"} · {String(lead.metadata?.interest ?? "Interesse niet vastgelegd")}</p><p className="mt-1 text-[10px] text-muted-foreground">Segment {lead.segment} · {lead.platform} · {dateLabel(lead.createdAt)} · Score {lead.leadScore}</p></div>
        <button type="button" onClick={() => setSelectedLead(lead)} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-3.5 text-[11px] font-bold text-primary-foreground" data-testid={`button-open-content-draft-${lead.id}`}><Sparkles size={13} /> Genereer AI-berichtvoorstel</button>
      </article>)}</div> : <EmptyBlock title="Nog geen leads" description="Nieuwe aanvragen verschijnen hier zodra ze via bestaande formulieren zijn ontvangen." />}
    </section>
    <DraftDialog key={selectedLead?.id ?? "none"} lead={selectedLead} onClose={() => setSelectedLead(null)} />
  </>;
}

function SavedCampaignDraftEditor({ draft }: { draft: SalesCampaignDraft }) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(draft.title);
  const [summary, setSummary] = useState(draft.summary ?? "");
  const [content, setContent] = useState(draft.content);
  const [copyMessage, setCopyMessage] = useState("");
  const update = useUpdateSalesCampaignDraft({
    mutation: {
      onSuccess: async (updated) => {
        await queryClient.invalidateQueries({ queryKey: getListSalesCampaignDraftsQueryKey() });
        if (updated.status === "approved" && updated.targetType === "newsfeed") {
          await queryClient.invalidateQueries({ queryKey: getGetHomepageNewsfeedQueryKey() });
        }
        if (updated.status === "approved" && updated.targetType === "catch_of_the_day") {
          await queryClient.invalidateQueries({ queryKey: getGetHomepageCatchOfTheDayQueryKey() });
        }
      },
    },
  });
  const editable = draft.status === "draft";
  const isNetworkDraft = draft.targetType === "network_intro";

  async function copyApproved() {
    try {
      await navigator.clipboard.writeText(draft.content);
      setCopyMessage("Goedgekeurd concept gekopieerd. Er is niets verzonden.");
    } catch {
      setCopyMessage("Kopiëren is geblokkeerd. Selecteer de tekst en kopieer handmatig.");
    }
  }

  return <section className="rounded-2xl border border-border bg-card p-5 sm:p-6" aria-label="Concept beoordelen">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="mono text-[9px] uppercase tracking-[0.15em] text-[#68816f]">Platform · {draft.platform}</p><h2 className="mt-1 text-base font-bold">Handmatige beoordeling</h2><p className="mt-1 text-xs text-muted-foreground">{draft.targetSegment} · {draft.channel} · {dateLabel(draft.createdAt)}</p></div>
      <span className="rounded-full bg-secondary px-2.5 py-1 text-[10px] font-semibold">{draft.status === "draft" ? "Concept" : draft.status === "approved" ? "Goedgekeurd" : "Gearchiveerd"}</span>
    </div>
    <div className="mt-4 space-y-3">
      <label className="block text-xs font-semibold">Titel
        <input value={title} onChange={(event) => setTitle(event.target.value)} disabled={!editable || update.isPending} maxLength={180} className="mt-1.5 min-h-10 w-full rounded-lg border border-border bg-background px-3 text-xs disabled:opacity-70" data-testid="input-saved-campaign-title" />
      </label>
      <label className="block text-xs font-semibold">Samenvatting
        <Textarea value={summary} onChange={(event) => setSummary(event.target.value)} disabled={!editable || update.isPending} maxLength={1200} rows={3} className="mt-1.5 resize-y text-sm leading-6 disabled:opacity-70" data-testid="textarea-saved-campaign-summary" />
      </label>
      <label className="block text-xs font-semibold">Inhoud
        <Textarea value={content} onChange={(event) => setContent(event.target.value)} disabled={!editable || update.isPending} maxLength={6000} rows={8} className="mt-1.5 resize-y text-sm leading-6 disabled:opacity-70" data-testid="textarea-saved-campaign-content" />
      </label>
    </div>
    {update.isError && <p className="mt-3 text-xs text-destructive" role="alert">{friendlyError(update.error)}</p>}
    {update.isSuccess && <p className="mt-3 text-xs text-[#287b6a]" role="status">{draft.status === "draft" ? "Concept bijgewerkt." : "Status bijgewerkt."}</p>}
    {copyMessage && <p className="mt-3 text-xs text-muted-foreground" role="status">{copyMessage}</p>}
    <div className="mt-4 flex flex-wrap gap-2">
      {editable && <>
        <button type="button" disabled={update.isPending || !title.trim() || !content.trim()} onClick={() => update.mutate({ draftId: draft.id, data: { title: title.trim(), summary: summary.trim(), content: content.trim() } })} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-xs font-semibold disabled:opacity-50" data-testid="button-update-campaign-draft">{update.isPending ? "Opslaan…" : "Wijzigingen opslaan"}</button>
        <button type="button" disabled={update.isPending || !title.trim() || !content.trim()} onClick={() => update.mutate({ draftId: draft.id, data: { title: title.trim(), summary: summary.trim(), content: content.trim(), status: "approved" } })} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground disabled:opacity-50" data-testid="button-approve-campaign-draft">{update.isPending ? "Bijwerken…" : isNetworkDraft ? "Goedkeuren voor handmatige kopie" : "Goedkeuren & Live zetten"}</button>
      </>}
      {draft.status === "approved" && <button type="button" disabled={!navigator.clipboard} onClick={() => void copyApproved()} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-xs font-semibold disabled:opacity-50" data-testid="button-copy-approved-campaign-draft"><Copy size={13} /> Gekopieerd gebruiken</button>}
      {draft.status !== "archived" && <button type="button" disabled={update.isPending} onClick={() => update.mutate({ draftId: draft.id, data: { status: "archived" } })} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-xs font-semibold disabled:opacity-50" data-testid="button-archive-campaign-draft">Archiveren</button>}
    </div>
    <p className="mt-3 text-[10px] leading-4 text-muted-foreground">{isNetworkDraft ? "Netwerkconcepten worden alleen goedgekeurd voor later handmatig kopiëren; er wordt geen e-mail of social post verstuurd." : "Nieuwsfeed en Catch worden pas gepubliceerd na handmatige goedkeuring. Er wordt geen e-mail of social post verstuurd."}</p>
  </section>;
}

const PROMOTION_TYPES: Array<{ value: SalesPromotionTargetType; label: string }> = [
  { value: "newsfeed", label: "Nieuwsfeed bericht" },
  { value: "catch_of_the_day", label: "Catch of the Day" },
  { value: "network_intro", label: "Netwerk / LinkedIn / E-mail Intro" },
];
const PROMOTION_CIRCLES: Array<{ value: SalesPromotionFocusCircle; label: string }> = [
  { value: "concept_opportunities", label: "Concept Opportunity" },
  { value: "flitsen", label: "Flitsen (Flippen)" },
  { value: "splitsen", label: "Splitsen" },
  { value: "transformeren", label: "Transformeren" },
  { value: "verhuur_verbouwing", label: "Verhuur & Verbouwing" },
];

function PromotionGenerator({ onSaved }: { onSaved: (draft: SalesCampaignDraft) => void }) {
  const queryClient = useQueryClient();
  const [targetType, setTargetType] = useState<SalesPromotionTargetType>("newsfeed");
  const [focusCircle, setFocusCircle] = useState<SalesPromotionFocusCircle>("concept_opportunities");
  const [language, setLanguage] = useState<SalesPromotionLanguage>("nl");
  const generate = useGenerateSalesPromotionDraft({
    mutation: {
      onSuccess: async (draft) => {
        await queryClient.invalidateQueries({ queryKey: getListSalesCampaignDraftsQueryKey() });
        onSaved(draft);
      },
    },
  });
  return <section className="rounded-2xl border border-border bg-card p-5 sm:p-6" data-testid="section-promotion-generator">
    <div className="flex items-start gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#e9eee6] text-[#607765]"><Sparkles size={17} /></span><div><p className="mono text-[9px] uppercase tracking-[0.15em] text-[#68816f]">Level 1 · promotie</p><h2 className="mt-1 text-base font-bold">Maak een promotieconcept</h2><p className="mt-1 max-w-2xl text-xs leading-5 text-muted-foreground">Kies het kanaal, vastgoedthema en taal. Het concept wordt bewaard als draft voor menselijke beoordeling.</p></div></div>
    <div className="mt-5 grid gap-3 sm:grid-cols-3">
      <label className="block text-[10px] font-semibold">Doeltype<select value={targetType} onChange={(event) => setTargetType(event.target.value as SalesPromotionTargetType)} className="mt-1.5 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-xs" data-testid="select-promotion-target-type">{PROMOTION_TYPES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <label className="block text-[10px] font-semibold">Focus circle<select value={focusCircle} onChange={(event) => setFocusCircle(event.target.value as SalesPromotionFocusCircle)} className="mt-1.5 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-xs" data-testid="select-promotion-focus">{PROMOTION_CIRCLES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <label className="block text-[10px] font-semibold">Taal<select value={language} onChange={(event) => setLanguage(event.target.value as SalesPromotionLanguage)} className="mt-1.5 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-xs" data-testid="select-promotion-language"><option value="nl">NL</option><option value="en">EN</option></select></label>
    </div>
    {generate.isError && <p className="mt-3 text-xs text-destructive" role="alert">{friendlyError(generate.error)}</p>}
    <button type="button" disabled={generate.isPending} onClick={() => generate.mutate({ data: { targetType, focusCircle, language } })} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-55 sm:w-auto" data-testid="button-generate-promotion"><Sparkles size={14} />{generate.isPending ? "Concept wordt gemaakt en opgeslagen…" : "Genereer & bewaar concept"}</button>
    {generate.isSuccess && <p className="mt-3 text-xs font-semibold text-[#287b6a]" role="status">Concept opgeslagen en geselecteerd voor beoordeling.</p>}
    <p className="mt-3 text-[10px] leading-5 text-muted-foreground">Er wordt geen e-mail of social post verstuurd. Nieuwsfeed en Catch vragen expliciete handmatige goedkeuring voor publicatie.</p>
  </section>;
}

function SavedCampaignDrafts() {
  const query = useListSalesCampaignDrafts();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  if (query.isPending) return <LoadingBlock />;
  if (query.isError) return <ErrorBlock message={friendlyError(query.error)} onRetry={() => void query.refetch()} />;
  const drafts = query.data ?? [];
  const selected = drafts.find((draft) => draft.id === selectedId) ?? drafts[0];
  return <div className="space-y-4">
    <PromotionGenerator onSaved={(draft) => setSelectedId(draft.id)} />
    <div className="grid gap-4 lg:grid-cols-[minmax(0,.7fr)_minmax(0,1.3fr)]">
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3"><div><p className="mono text-[9px] uppercase tracking-[0.15em] text-[#68816f]">Level 1 Copilot</p><h2 className="mt-1 text-base font-bold">Opgeslagen concepten</h2></div><span className="rounded-full bg-secondary px-2.5 py-1 text-[10px] font-semibold">{drafts.length}</span></div>
      {drafts.length ? <ul className="mt-4 space-y-2">{drafts.map((draft) => <li key={draft.id}>
        <button type="button" onClick={() => setSelectedId(draft.id)} aria-pressed={selected?.id === draft.id} className={`w-full rounded-xl border p-3 text-left ${selected?.id === draft.id ? "border-primary bg-secondary/50" : "border-border hover:bg-secondary/40"}`} data-testid={`button-select-campaign-draft-${draft.id}`}>
          <span className="flex items-center justify-between gap-2"><span className="truncate text-xs font-bold">{draft.title}</span><span className="shrink-0 rounded-full bg-background px-2 py-0.5 text-[9px]">{draft.status}</span></span>
          <span className="mt-1 block truncate text-[10px] text-muted-foreground">{draft.targetSegment} · {PROMOTION_TYPES.find((item) => item.value === draft.targetType)?.label ?? draft.channel} · {draft.language.toUpperCase()}</span>
        </button>
      </li>)}</ul> : <EmptyBlock title="Nog geen opgeslagen concepten" description="Genereer een voorstel hierboven om het als databaseconcept te bewaren en hier te beoordelen." />}
    </section>
    {selected ? <SavedCampaignDraftEditor key={`${selected.id}:${selected.status}:${selected.title}:${selected.summary}:${selected.content}`} draft={selected} /> : <section className="rounded-2xl border border-dashed border-border p-6 text-xs text-muted-foreground">Sla een concept op om het hier handmatig te beoordelen.</section>}
    </div>
  </div>;
}

export function ContentAutopilot() {
  return <AppShell>
    <div className="mx-auto max-w-6xl space-y-6 px-5 py-8 sm:px-8">
      <Link href="/control-room" className="inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft size={14} /> Terug naar Control Room</Link>
      <SectionHeading eyebrow="Control Room · Sales Engine" title="Contentassistent" description="Maak op verzoek Nederlandse berichtconcepten voor leads en beheer je netwerkpartners." />
      <div className="rounded-xl border border-[#e8dec7] bg-[#fbf6ea] px-4 py-3 text-[11px] leading-5 text-[#705a36]"><span className="inline-flex items-center gap-1.5 font-bold"><Send size={12} /> Jij houdt de regie</span><p className="mt-1">Er wordt geen e-mail of social post verstuurd. Nieuwsfeed- en Catch-concepten worden pas na handmatige goedkeuring live gezet; netwerkconcepten zijn alleen bedoeld om later handmatig te kopiëren.</p></div>
      <Tabs defaultValue="drafts">
        <TabsList className="h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="drafts" data-testid="tab-content-drafts"><Sparkles size={14} className="mr-1.5" />Berichtvoorstellen</TabsTrigger>
          <TabsTrigger value="saved-drafts" data-testid="tab-saved-campaign-drafts"><Check size={14} className="mr-1.5" />Opgeslagen concepten</TabsTrigger>
          <TabsTrigger value="partners" data-testid="tab-content-partners"><Handshake size={14} className="mr-1.5" />Partnerregister</TabsTrigger>
        </TabsList>
        <TabsContent value="drafts" className="mt-5"><ContentDrafts /></TabsContent>
        <TabsContent value="saved-drafts" className="mt-5"><SavedCampaignDrafts /></TabsContent>
        <TabsContent value="partners" className="mt-5"><PartnerAdministration /></TabsContent>
      </Tabs>
    </div>
  </AppShell>;
}
