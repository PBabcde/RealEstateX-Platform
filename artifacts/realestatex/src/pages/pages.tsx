import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, calculateRentalOverview, useDownloadPropertyReportPdf, useGetPropertyReport, getDownloadPropertyReportPdfQueryKey, getGetPropertyReportQueryKey } from '@workspace/api-client-react';
import { Link } from 'wouter';
import { useCalculateMortgage, useCalculateRentalOverview, useCalculateValuation, useCreateProperty, useDeleteProperty, useGetDailyMarketPulse, useGetDashboardSummary, useGetMarketTrends, useGetProperty, useGetPublicContributionLinks, useGetSuiteOverview, useListProperties, useUpdateProperty, getGetDailyMarketPulseQueryKey, getGetDashboardSummaryQueryKey, getGetMarketTrendsQueryKey, getGetPropertyQueryKey, getGetPublicContributionLinksQueryKey, getGetSuiteOverviewQueryKey, getListPropertiesQueryKey } from '@workspace/api-client-react';
import type { DailyMarketPulse } from '@workspace/api-client-react';
import { ArrowLeftRight, ArrowRight, BarChart3, Building2, Boxes, Calculator, ChevronDown, Check, CircleDollarSign, Download, Edit3, FileText, Filter, Home, MapPin, Percent, Plus, Search, Sparkles, Trash2, TrendingUp, X, Radar, Zap } from 'lucide-react';
import { EnergyXModule } from '@/components/energyx-module';
import { AppShell } from '@/components/app-shell';
import { CheckRow, EmptyBlock, ErrorBlock, formatDate, formatEuro, formatNumber, LoadingBlock, SectionHeading, StatusPill, SubmitButton, TrendValue } from '@/components/ui-elements';
import { trackEvent } from '@/lib/measurement';

type PropertyForm = { adres: string; type: string; bouwjaar: string; woonoppervlak: string; perceel: string; energielabel: string; kenmerken: string };
const emptyForm: PropertyForm = { adres: '', type: 'Appartement', bouwjaar: '', woonoppervlak: '', perceel: '', energielabel: 'A', kenmerken: '' };
const toPayload = (form: PropertyForm) => ({ adres: form.adres.trim(), type: form.type, bouwjaar: Number(form.bouwjaar), woonoppervlak: Number(form.woonoppervlak), ...(form.perceel ? { perceel: Number(form.perceel) } : {}), energielabel: form.energielabel, kenmerken: form.kenmerken ? Object.fromEntries(form.kenmerken.split(',').map((item) => [item.trim(), 'true']).filter(([key]) => key)) : {} });

function MetricCard({ label, value, detail, accent = 'gold', icon: Icon }: { label: string; value: string; detail: string; accent?: 'gold' | 'teal' | 'ink'; icon: typeof Building2 }) {
  return <div className="group relative overflow-hidden rounded-2xl border border-border bg-card p-5 shadow-xs transition-transform hover:-translate-y-1"><div className={`absolute right-0 top-0 h-24 w-24 translate-x-7 -translate-y-7 rounded-full blur-2xl ${accent === 'gold' ? 'bg-[#e9b45e]/20' : accent === 'teal' ? 'bg-[#63cbb7]/15' : 'bg-[#24324b]/10'}`} /><div className="relative flex items-start justify-between"><div><p className="text-xs font-semibold text-muted-foreground">{label}</p><p className="display mt-3 text-3xl font-bold tracking-[-0.06em]">{value}</p><p className="mt-2 text-[11px] text-muted-foreground">{detail}</p></div><div className={`grid h-9 w-9 place-items-center rounded-xl ${accent === 'gold' ? 'bg-[#fff1d7] text-[#bc741c]' : accent === 'teal' ? 'bg-[#e1f4ef] text-[#257d6c]' : 'bg-secondary text-primary'}`}><Icon size={17} /></div></div></div>;
}

function Dashboard() {
  const summary = useGetDashboardSummary({ query: { queryKey: getGetDashboardSummaryQueryKey(), staleTime: 60000 } });
  const properties = useListProperties({ query: { queryKey: getListPropertiesQueryKey(), staleTime: 60000 } });
  const market = useGetMarketTrends({ query: { queryKey: getGetMarketTrendsQueryKey(), staleTime: 60000 } });
  const pulse = useGetDailyMarketPulse({ query: { queryKey: getGetDailyMarketPulseQueryKey(), staleTime: 60000 } });
  const [addOpen, setAddOpen] = useState(false);
  const data = summary.data;
  const recent = properties.data?.slice(0, 3) ?? [];

  return <AppShell onAddProperty={() => setAddOpen(true)}>
    <div className="animate-rise">
      <div className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end"><div><p className="mono mb-2 text-[10px] uppercase tracking-[0.2em] text-[#c17b21]">Maandag · 09:42</p><h2 className="display text-4xl font-bold tracking-[-0.07em] sm:text-5xl">Goedemorgen, Alex.</h2><p className="mt-2 text-sm text-muted-foreground">Dit is de stand van je portefeuille. Tijd om scherp te kijken.</p></div><div className="rounded-xl border border-border bg-card px-4 py-3 text-right"><p className="mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">Laatste sync</p><p className="mt-1 text-xs font-semibold">{formatDate(data?.lastUpdated)} <span className="ml-1 text-[#298a76]">● live</span></p></div></div>
      {summary.isLoading ? <LoadingBlock lines={2} /> : summary.isError ? <ErrorBlock onRetry={() => summary.refetch()} /> : <><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Objecten in portefeuille" value={formatNumber(data?.propertyCount)} detail="Actief gevolgd" accent="ink" icon={Building2} />
        <MetricCard label="Totaal woonoppervlak" value={`${formatNumber(data?.totalArea)} m²`} detail="Over alle objecten" accent="teal" icon={Home} />
        <MetricCard label="Gemiddelde waarde" value={formatEuro(data?.averageValuation)} detail="Indicatieve portefeuillewaarde" accent="gold" icon={CircleDollarSign} />
        <MetricCard label="Gem. huurrendement" value={`${data?.averageRentalYield?.toFixed(1) ?? '—'}%`} detail="Bruto op jaarbasis" accent="teal" icon={Percent} />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1.45fr_0.8fr]">
        <div className="relative overflow-hidden rounded-2xl bg-primary p-6 text-primary-foreground shadow-md sm:p-8"><div className="absolute -right-20 -top-28 h-72 w-72 rounded-full border-[38px] border-[#f0b956]/15" /><div className="absolute -bottom-24 right-20 h-52 w-52 rounded-full border-[24px] border-[#63cbb7]/10" /><div className="relative"><div className="flex items-start justify-between gap-4"><div><p className="mono text-[10px] uppercase tracking-[0.2em] text-[#f0b956]">Portefeuille-signaal</p><h3 className="display mt-4 max-w-lg text-3xl font-bold leading-tight tracking-[-0.06em] sm:text-4xl">De markt geeft ruimte. <span className="text-[#f0b956]">Gebruik haar.</span></h3><p className="mt-4 max-w-md text-sm leading-6 text-primary-foreground/65">De actuele trend staat op {data?.marketTrend || market.data?.trend || 'stabiel'}. Bekijk de nuance per scenario voordat je bijstuurt.</p></div><div className="hidden h-11 w-11 place-items-center rounded-2xl bg-white/10 sm:grid"><Sparkles size={19} className="text-[#f0b956]" /></div></div><Link href="/market" className="mt-8 inline-flex items-center gap-2 rounded-xl bg-[#f0b956] px-4 py-3 text-xs font-bold text-primary transition-transform hover:-translate-y-0.5" data-testid="link-dashboard-market">Bekijk marktbeeld <ArrowRight size={15} /></Link></div></div>
        <div className="rounded-2xl border border-border bg-card p-6 shadow-xs"><div className="flex items-center justify-between"><div><p className="mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Marktrichting</p><p className="display mt-2 text-3xl font-bold">{market.data?.trend || data?.marketTrend || '—'}</p></div><div className="grid h-10 w-10 place-items-center rounded-xl bg-[#e1f4ef] text-[#257d6c]"><TrendingUp size={18} /></div></div>{market.isLoading ? <div className="skeleton mt-8 h-8 w-1/2 rounded" /> : market.isError ? <p className="mt-8 text-xs text-muted-foreground">Trend tijdelijk niet beschikbaar.</p> : <><div className="mt-8 flex items-end justify-between"><p className="mono text-4xl font-medium tracking-[-0.08em] text-[#298a76]">{market.data?.change != null ? `${market.data.change > 0 ? '+' : ''}${market.data.change.toFixed(1)}%` : '—'}</p><span className="mb-1 text-xs text-muted-foreground">{market.data?.period || 'lopende periode'}</span></div><div className="mt-5 flex h-12 items-end gap-1.5">{[30, 38, 34, 50, 44, 65, 59, 82, 77, 90].map((h, i) => <span key={i} className="flex-1 rounded-t-sm bg-[#b5ded4]" style={{ height: `${h}%` }} />)}</div></>}</div>
      </div></>}
      <DailyMarketPulse pulse={pulse} />
      <div className="mt-10"><SectionHeading eyebrow="In context" title="Recente objecten" description="De laatste objecten die je aandacht verdienen." action={<Link href="/properties" className="inline-flex items-center gap-2 text-xs font-bold text-[#b56d19] hover:text-primary" data-testid="link-dashboard-properties">Alle objecten <ArrowRight size={14} /></Link>} />{properties.isLoading ? <LoadingBlock lines={4} /> : properties.isError ? <ErrorBlock onRetry={() => properties.refetch()} /> : recent.length === 0 ? <EmptyBlock title="Je portefeuille is nog leeg" description="Voeg je eerste object toe om je rendement en waarde centraal te volgen." action={<button className="rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground" onClick={() => setAddOpen(true)} data-testid="button-dashboard-add-empty">Eerste object toevoegen</button>} /> : <div className="grid gap-4 md:grid-cols-3">{recent.map((property, i) => <PropertyMiniCard key={property.propertyId} property={property} index={i} />)}</div>}</div>
    </div>
    {addOpen && <PropertyDialog onClose={() => setAddOpen(false)} />}
  </AppShell>;
}

function DealConceptIllustration({ after, accent }: { after: boolean; accent: string }) {
  return <svg viewBox="0 0 520 240" className="h-full w-full" aria-hidden="true">
    <rect width="520" height="240" fill={after ? '#d8eee8' : '#e8e1d7'} />
    <rect y="174" width="520" height="66" fill={after ? '#b7d6cd' : '#c8beb0'} />
    <path d={after ? 'M40 174V77l90-45 104 45v97' : 'M38 174V92l88-56 102 56v82'} fill={after ? '#f3f8f5' : '#d9d1c5'} stroke={accent} strokeWidth="5" />
    <path d={after ? 'M119 174v-48h58v48M75 104h49v42H75zM186 104h29v42h-29z' : 'M111 174v-48h49v48M75 111h27v31H75zM172 111h32v31h-32z'} fill={after ? '#86b8aa' : '#a89d90'} opacity={after ? 0.9 : 0.8} />
    <path d={after ? 'M38 174h205M26 174h232' : 'M38 174h190M23 174h218'} stroke={accent} strokeWidth="7" strokeLinecap="round" />
    {after ? <><circle cx="405" cy="56" r="22" fill="#f0b956" opacity="0.9" /><path d="M345 172c15-34 36-44 55 0m-8 0c16-25 35-27 49 0m-9 0c13-19 27-18 40 0" fill="none" stroke="#287b6a" strokeWidth="7" strokeLinecap="round" /></> : <><path d="M350 171h85M370 171v-51h52v51" stroke="#897e72" strokeWidth="7" /><path d="M348 120h96" stroke="#897e72" strokeWidth="5" /></>}
  </svg>;
}

function DealComparison({ dealId }: { dealId: string }) {
  const [position, setPosition] = useState(52);
  const clip = `inset(0 ${100 - position}% 0 0)`;
  const accent = '#287b6a';
  const descriptionId = `market-pulse-slider-help-${dealId}`;
  return <div className="mt-5 overflow-hidden rounded-xl border border-[#cfe1da] bg-[#e8f3ee]" onClick={(event) => event.stopPropagation()} data-testid={`comparison-market-pulse-${dealId}`}>
    <div className="relative aspect-[2.15/1] overflow-hidden">
      <DealConceptIllustration after={false} accent="#8a7c6a" />
      <div className="absolute inset-0" style={{ clipPath: clip }} aria-hidden="true"><DealConceptIllustration after accent={accent} /></div>
      <span className="absolute left-3 top-3 rounded-md bg-[#172c2a]/80 px-2 py-1 text-[9px] font-bold uppercase tracking-[0.12em] text-white">Before</span>
      <span className="absolute right-3 top-3 rounded-md bg-[#287b6a]/90 px-2 py-1 text-[9px] font-bold uppercase tracking-[0.12em] text-white">After · concept</span>
      <div className="pointer-events-none absolute inset-y-0" style={{ left: `${position}%` }}><div className="h-full w-px bg-white shadow-[0_0_0_1px_rgba(23,44,42,0.22)]" /><div className="absolute left-1/2 top-1/2 grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-[#287b6a] text-white shadow-md"><ArrowLeftRight size={13} /></div></div>
    </div>
    <div className="border-t border-[#cfe1da] px-3 py-2.5">
      <label htmlFor={`market-pulse-slider-${dealId}`} className="flex items-center justify-between gap-3 text-[10px] font-bold text-[#287b6a]"><span>Renovatiebeeld vergelijken</span><span className="mono">{position}% after</span></label>
      <input id={`market-pulse-slider-${dealId}`} type="range" min="0" max="100" value={position} onChange={(event) => setPosition(Number(event.target.value))} aria-label={`Voor en na vergelijking voor deal ${dealId}`} aria-describedby={descriptionId} className="mt-1.5 h-5 w-full cursor-ew-resize accent-[#287b6a]" data-testid={`slider-market-pulse-${dealId}`} />
      <p id={descriptionId} className="text-[9px] leading-4 text-muted-foreground">Conceptillustratie, geen vastgoedfoto of render. Gebruik de schuif met toetsenbord of aanwijzer.</p>
    </div>
  </div>;
}

function DailyMarketPulse({ pulse }: { pulse: { data?: DailyMarketPulse; isLoading: boolean; isError: boolean; refetch: () => unknown } }) {
  const items = pulse.data?.items?.slice(0, 3) ?? [];
  return <section className="mt-8 overflow-hidden rounded-2xl border border-[#d7e6e0] bg-[#f5faf7] shadow-xs" data-testid="section-daily-market-pulse">
    <div className="flex flex-col justify-between gap-3 border-b border-[#d7e6e0] px-5 py-5 sm:flex-row sm:items-center sm:px-6">
      <div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-[#dcefe8] text-[#287b6a]"><Radar size={18} /></div><div><p className="mono text-[10px] uppercase tracking-[0.18em] text-[#287b6a]">Daily Market Pulse</p><h3 className="display mt-1 text-xl font-bold tracking-[-0.04em]">De drie cases met de meeste ruimte</h3></div></div>
      <p className="text-xs text-muted-foreground">{pulse.data ? `Bijgewerkt ${formatDate(pulse.data.generatedAt)}` : 'Rangschikking laden'}</p>
    </div>
    {pulse.isLoading ? <LoadingBlock lines={3} /> : pulse.isError ? <div className="p-5"><ErrorBlock onRetry={() => pulse.refetch()} /></div> : items.length === 0 ? <div className="px-6 py-8 text-sm text-muted-foreground" data-testid="status-market-pulse-empty">Nog geen tenant-deals beschikbaar voor deze rangschikking.</div> : <div className="grid divide-y divide-[#d7e6e0] md:grid-cols-3 md:divide-x md:divide-y-0">{items.map((item) => <article key={item.dealId} className="group p-5 transition-colors hover:bg-[#eaf5f0]" data-testid={`card-market-pulse-${item.dealId}`}><div className="flex items-start justify-between gap-3"><span className="mono text-2xl text-[#86b8aa]">0{item.rank}</span><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${item.decision === 'GO' ? 'bg-[#dcefe8] text-[#287b6a]' : item.decision === 'HOLD' ? 'bg-[#faeedc] text-[#a4671c]' : 'bg-[#fae7e3] text-[#a4443b]'}`}>{item.decision}</span></div><p className="mt-5 truncate text-sm font-bold" data-testid={`text-market-pulse-title-${item.dealId}`}>{item.title}</p><p className="mt-1 text-xs text-muted-foreground">{item.region}</p><DealComparison dealId={item.dealId} /><div className="mt-5 flex items-end justify-between"><div><p className="mono text-lg font-medium text-[#287b6a]" data-testid={`text-market-pulse-roi-${item.dealId}`}>{item.netRoi.toFixed(1)}% ROI</p><p className="mt-1 text-[10px] text-muted-foreground">Score {item.totalScore}/100</p></div><Link href={`/dealing-room?deal=${item.dealId}`} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold text-[#287b6a] hover:bg-[#dcefe8]" data-testid={`link-market-pulse-deal-${item.dealId}`}>Bekijk deal <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" /></Link></div><p className="mt-4 line-clamp-2 text-xs leading-5 text-muted-foreground">{item.explanation}</p></article>)}</div>}
  </section>;
}

function PropertyMiniCard({ property, index }: { property: any; index: number }) {
  const colors = ['from-[#dce9e5] to-[#b4cfc9]', 'from-[#f0e3cd] to-[#dcc6a4]', 'from-[#d9e0ec] to-[#b6c3da]'];
  return <Link href="/properties" className={`group animate-rise delay-${index + 1} overflow-hidden rounded-2xl border border-border bg-card shadow-xs transition-transform hover:-translate-y-1`} data-testid={`card-property-${property.propertyId}`}><div className={`relative h-28 bg-gradient-to-br ${colors[index % colors.length]}`}><div className="absolute inset-x-5 bottom-0 h-12 border-x-2 border-t-2 border-primary/20 bg-white/20" /><span className="absolute right-3 top-3 rounded-lg bg-white/70 px-2 py-1 text-[10px] font-bold text-primary backdrop-blur">{property.energielabel}</span></div><div className="p-4"><div className="flex items-start justify-between gap-2"><div><p className="truncate text-sm font-bold">{property.adres}</p><p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground"><MapPin size={11} />{property.type} · {formatNumber(property.woonoppervlak)} m²</p></div><ArrowRight size={15} className="mt-1 text-muted-foreground transition-transform group-hover:translate-x-1" /></div></div></Link>;
}

function Field({ label, value, onChange, type = 'text', placeholder, required = false }: { label: string; value: string; onChange: (value: string) => void; type?: string; placeholder?: string; required?: boolean }) {
  return <label className="block"><span className="mb-1.5 block text-[11px] font-bold text-muted-foreground">{label}{required && <span className="ml-1 text-[#b56d19]">*</span>}</span><input required={required} type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm outline-none transition-shadow placeholder:text-muted-foreground/55 focus:border-[#d39a45] focus:ring-4 focus:ring-[#f0b956]/15" data-testid={`input-${label.toLowerCase().replaceAll(' ', '-')}`} /></label>;
}

function PropertyDialog({ propertyId, onClose }: { propertyId?: string; onClose: () => void }) {
  const client = useQueryClient();
  const [form, setForm] = useState<PropertyForm>(emptyForm);
  const [notice, setNotice] = useState('');
  const detail = useGetProperty(propertyId ?? '', { query: { enabled: !!propertyId, queryKey: getGetPropertyQueryKey(propertyId ?? '') } });
  const create = useCreateProperty();
  const update = useUpdateProperty();
  useEffect(() => { if (detail.data) setForm({ adres: detail.data.adres, type: detail.data.type, bouwjaar: String(detail.data.bouwjaar), woonoppervlak: String(detail.data.woonoppervlak), perceel: detail.data.perceel ? String(detail.data.perceel) : '', energielabel: detail.data.energielabel, kenmerken: Object.keys(detail.data.kenmerken ?? {}).join(', ') }); }, [detail.data]);
  const set = (key: keyof PropertyForm) => (value: string) => setForm((prev) => ({ ...prev, [key]: value }));
  const submit = (event: FormEvent) => { event.preventDefault(); setNotice(''); const data = toPayload(form); const onSuccess = () => { client.invalidateQueries({ predicate: ({queryKey}) => /^\/api\/(properties|deals|training|enterprise|opportunities)(\/|$)/.test(String(queryKey[0])) }); client.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() }); setNotice(propertyId ? 'Object bijgewerkt.' : 'Object toegevoegd.'); setTimeout(onClose, 700); }; propertyId ? update.mutate({ propertyId, data }, { onSuccess }) : create.mutate({ data }, { onSuccess }); };
  const pending = create.isPending || update.isPending;
  return <div className="fixed inset-0 z-50 grid place-items-center bg-[#101a2b]/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" data-testid="dialog-property"><div className="max-h-[92dvh] w-full max-w-xl overflow-auto rounded-2xl border border-border bg-card p-6 shadow-xl sm:p-8"><div className="mb-6 flex items-start justify-between"><div><p className="mono text-[10px] uppercase tracking-[0.2em] text-[#c17b21]">{propertyId ? 'Object bewerken' : 'Nieuw object'}</p><h2 className="display mt-2 text-2xl font-bold tracking-[-0.05em]">{propertyId ? 'Werk de gegevens bij' : 'Breng een object in beeld'}</h2></div><button onClick={onClose} className="rounded-lg p-2 text-muted-foreground hover:bg-secondary" aria-label="Sluit dialoog" data-testid="button-close-property-dialog"><X size={18} /></button></div>{detail.isLoading && propertyId ? <LoadingBlock lines={6} /> : <form onSubmit={submit} className="space-y-4"><Field label="Adres (inclusief postcode en plaats voor de regiotoets)" value={form.adres} onChange={set('adres')} placeholder="Grote Markt 1, 4201 EA Gorinchem" required /><div className="grid gap-4 sm:grid-cols-2"><Field label="Type" value={form.type} onChange={set('type')} placeholder="Appartement" required /><Field label="Energielabel" value={form.energielabel} onChange={set('energielabel')} placeholder="A" required /></div><div className="grid gap-4 sm:grid-cols-3"><Field label="Bouwjaar" type="number" value={form.bouwjaar} onChange={set('bouwjaar')} placeholder="2018" required /><Field label="Woonoppervlak (m²)" type="number" value={form.woonoppervlak} onChange={set('woonoppervlak')} placeholder="82" required /><Field label="Perceel (m²)" type="number" value={form.perceel} onChange={set('perceel')} placeholder="—" /></div><Field label="Kenmerken" value={form.kenmerken} onChange={set('kenmerken')} placeholder="balkon, parkeerplaats, monument" />{(create.isError || update.isError) && <p className="text-xs font-semibold text-[#a4443b]" data-testid="status-form-error">Controleer de gegevens en probeer het opnieuw.</p>}{notice && <p className="flex items-center gap-2 text-xs font-semibold text-[#25806e]" data-testid="status-form-success"><Check size={14} />{notice}</p>}<div className="pt-2"><SubmitButton pending={pending}>{propertyId ? 'Wijzigingen opslaan' : 'Object toevoegen'}</SubmitButton></div></form>}</div></div>;
}

function reportErrorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Je sessie is verlopen. Meld je opnieuw aan en probeer het rapport opnieuw te openen.';
    if (error.status === 403) return 'Je hebt geen toegang tot dit objectrapport.';
    if (error.status === 404) return 'Dit object is niet meer beschikbaar. Het is mogelijk verwijderd of verlopen.';
    if (error.status === 400) return 'Het rapport kan niet worden gemaakt met de huidige objectgegevens. Werk het dossier bij en probeer het opnieuw.';
  }
  return 'Het rapport kon niet worden opgehaald. Controleer je verbinding en probeer het opnieuw.';
}

function PropertyReportDialog({ propertyId, onClose }: { propertyId: string; onClose: () => void }) {
  const report = useGetPropertyReport(propertyId, {
    query: { queryKey: getGetPropertyReportQueryKey(propertyId), retry: false, staleTime: 0 },
  });
  const pdf = useDownloadPropertyReportPdf(propertyId, {
    query: { queryKey: getDownloadPropertyReportPdfQueryKey(propertyId), enabled: false, retry: false },
  });
  const [downloadError, setDownloadError] = useState('');
  const [downloadNotice, setDownloadNotice] = useState('');

  const downloadPdf = async () => {
    setDownloadError('');
    setDownloadNotice('');
    const result = await pdf.refetch();
    if (result.isError || !result.data) {
      setDownloadError(reportErrorMessage(result.error));
      return;
    }

    const url = URL.createObjectURL(result.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = `realestatex-rapport-${propertyId.replace(/[^a-zA-Z0-9_-]/g, '-')}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDownloadNotice('De PDF is gedownload.');
  };

  const data = report.data;
  return <div className="fixed inset-0 z-50 grid place-items-center bg-[#101a2b]/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="property-report-title" data-testid="dialog-property-report">
    <div className="max-h-[92dvh] w-full max-w-2xl overflow-auto rounded-2xl border border-border bg-card shadow-xl">
      <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-5 sm:px-8">
        <div><p className="mono text-[10px] uppercase tracking-[0.2em] text-[#c17b21]">Objectrapport</p><h2 id="property-report-title" className="display mt-2 text-2xl font-bold tracking-[-0.05em]">Actueel rapport</h2><p className="mt-1 text-xs text-muted-foreground">Opgehaald voor dit object · {data ? formatDate(String(data.generated_at)) : 'datum volgt'}</p></div>
        <button onClick={onClose} className="rounded-lg p-2 text-muted-foreground hover:bg-secondary" aria-label="Sluit rapport" data-testid="button-close-property-report"><X size={18} /></button>
      </div>

      <div className="space-y-5 p-6 sm:p-8">
        {report.isLoading ? <LoadingBlock lines={5} /> : report.isError ? <ErrorBlock message={reportErrorMessage(report.error)} onRetry={() => void report.refetch()} /> : data ? <>
          <section className="rounded-2xl bg-primary p-5 text-primary-foreground sm:p-6" data-testid="panel-property-report-summary">
            <p className="mono text-[10px] uppercase tracking-[0.16em] text-[#f0b956]">{data.property.address}{data.property.city ? ` · ${data.property.city}` : ''}</p>
            <h3 className="display mt-3 text-xl font-bold">{data.recommendation}</h3>
            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <div><p className="text-[10px] text-primary-foreground/65">Energy Brain-score</p><p className="mono mt-1 text-2xl font-semibold">{data.energy_brain.score}<span className="text-sm text-primary-foreground/65">/100</span></p></div>
              <div><p className="text-[10px] text-primary-foreground/65">Bruto huurrendement</p><p className="mono mt-1 text-2xl font-semibold">{data.profitability.gross_yield_percent == null ? '—' : `${data.profitability.gross_yield_percent.toFixed(1)}%`}</p></div>
              <div><p className="text-[10px] text-primary-foreground/65">Energielabel</p><p className="mono mt-1 text-2xl font-semibold">{data.property.energy_label}</p></div>
            </div>
          </section>

          <div className="grid gap-4 sm:grid-cols-2">
            <section className="rounded-xl border border-border p-4" data-testid="panel-property-report-energy">
              <h3 className="text-sm font-bold">Energieadvies</h3>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">{data.energy_brain.recommended_measure}</p>
              <dl className="mt-4 space-y-3 text-xs">
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Geschatte investering</dt><dd className="font-semibold">{formatEuro(data.energy_brain.estimated_investment_eur)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Jaarlijkse besparing</dt><dd className="font-semibold">{formatEuro(data.energy_brain.estimated_annual_saving_eur)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Terugverdientijd</dt><dd className="font-semibold">{data.energy_brain.payback_years.toFixed(1)} jaar</dd></div>
              </dl>
            </section>
            <section className="rounded-xl border border-border p-4" data-testid="panel-property-report-profitability">
              <h3 className="text-sm font-bold">Rendementsbeeld</h3>
              <p className="mt-2 text-xs font-semibold text-[#287b6a]">{data.profitability.classification}</p>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">{data.profitability.note}</p>
              <p className="mt-4 text-[10px] leading-4 text-muted-foreground">{data.profitability.basis}</p>
            </section>
            <section className="rounded-xl border border-border p-4" data-testid="panel-property-report-investment-policy">
              <h3 className="text-sm font-bold">RealEstateX-beleidstoets</h3>
              <p className={`mt-2 text-xs font-semibold ${data.investment_policy.eligible ? 'text-[#287b6a]' : 'text-[#a4443b]'}`} data-testid="status-property-report-investment-policy">
                {data.investment_policy.status}
              </p>
              <dl className="mt-4 space-y-2 text-xs">
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Bruto BAR / grens</dt><dd className="font-semibold">{data.investment_policy.gross_bar_percent == null ? 'Niet toetsbaar' : `${data.investment_policy.gross_bar_percent.toFixed(2)}%`} / {data.investment_policy.minimum_gross_bar_percent}%</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">BAR na huurtoets</dt><dd className="font-semibold">{data.investment_policy.post_rent_review_gross_bar_percent == null ? 'Niet toetsbaar' : `${data.investment_policy.post_rent_review_gross_bar_percent.toFixed(2)}%`}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Totale investering</dt><dd className="font-semibold">{data.investment_policy.total_investment_eur == null ? 'Niet opgegeven' : formatEuro(data.investment_policy.total_investment_eur)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Regio</dt><dd className="font-semibold">{data.investment_policy.circle == null ? 'Geen geldige cirkel' : `Cirkel ${data.investment_policy.circle}`}</dd></div>
              </dl>
              <p className="mt-4 text-[10px] leading-4 text-muted-foreground">{data.investment_policy.basis}</p>
              {data.investment_policy.region_verification && <p className="mt-2 text-[10px] leading-4 text-muted-foreground">{data.investment_policy.region_verification}</p>}
              {data.investment_policy.reasons.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-4 text-[10px] leading-4 text-muted-foreground">
                {data.investment_policy.reasons.map((reason, index) => <li key={`${index}-${reason}`}>{reason}</li>)}
              </ul>}
            </section>
          </div>
          <p className="rounded-xl bg-secondary/70 p-4 text-[11px] leading-5 text-muted-foreground" data-testid="text-property-report-disclaimer">{data.disclaimer}</p>
        </> : <EmptyBlock title="Geen rapport beschikbaar" description="Er kwam geen rapportinformatie terug voor dit object." />}

        {downloadError && <p className="text-xs font-semibold text-[#a4443b]" role="alert" data-testid="status-property-report-download-error">{downloadError}</p>}
        {downloadNotice && <p className="text-xs font-semibold text-[#25806e]" role="status" data-testid="status-property-report-download-success">{downloadNotice}</p>}
        <div className="flex flex-col-reverse gap-2 border-t border-border pt-5 sm:flex-row sm:justify-end">
          <button onClick={onClose} className="rounded-xl border border-border px-4 py-3 text-xs font-bold hover:bg-secondary" data-testid="button-close-property-report-footer">Sluiten</button>
          <button onClick={() => void downloadPdf()} disabled={!data || pdf.isFetching} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-xs font-bold text-primary-foreground disabled:cursor-wait disabled:opacity-60" data-testid="button-download-property-report-pdf">
            <Download size={15} /> {pdf.isFetching ? 'PDF ophalen…' : 'Download rapport als PDF'}
          </button>
        </div>
      </div>
    </div>
  </div>;
}

function Properties() {
  const client = useQueryClient();
  const query = useListProperties({ query: { queryKey: getListPropertiesQueryKey() } });
  const remove = useDeleteProperty();
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<'add' | string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [energyx, setEnergyx] = useState<string | null>(null);
  const [reportProperty, setReportProperty] = useState<string | null>(null);
  const filtered = useMemo(() => (query.data ?? []).filter((item) => `${item.adres} ${item.type} ${item.energielabel}`.toLowerCase().includes(search.toLowerCase())), [query.data, search]);
  const deleteItem = (id: string) => { remove.mutate({ propertyId: id }, { onSuccess: () => { client.invalidateQueries({ predicate: ({queryKey}) => /^\/api\/(properties|deals|training|enterprise|opportunities)(\/|$)/.test(String(queryKey[0])) }); client.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() }); setConfirm(null); } }); };

  return <AppShell onAddProperty={() => setDialog('add')}>
    <div className="animate-rise">
      <SectionHeading eyebrow="Portefeuille" title="Objecten" description="Een heldere lijst van alles wat je volgt — met de kerninformatie direct in beeld." action={<button onClick={() => setDialog('add')} className="flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-xs font-bold text-primary-foreground shadow-sm hover:-translate-y-0.5" data-testid="button-add-property"><Plus size={16} /> Object toevoegen</button>} />
      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-border bg-card p-3 shadow-xs sm:flex-row">
        <div className="flex flex-1 items-center gap-3 rounded-xl bg-background px-3.5 py-2.5"><Search size={17} className="text-muted-foreground" /><input value={search} onChange={(event) => setSearch(event.target.value)} className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground/60" placeholder="Zoek op adres, type of energielabel…" aria-label="Zoek objecten" data-testid="input-search-properties" /></div>
        <button className="flex items-center justify-center gap-2 rounded-xl border border-border px-4 py-2.5 text-xs font-bold text-muted-foreground hover:bg-secondary" data-testid="button-filter-properties"><Filter size={15} /> Filter <ChevronDown size={13} /></button>
        <div className="hidden items-center px-2 text-xs text-muted-foreground sm:flex"><span className="mono mr-1 text-foreground">{filtered.length}</span> resultaten</div>
      </div>
      {query.isLoading ? <LoadingBlock lines={6} /> : query.isError ? <ErrorBlock onRetry={() => void query.refetch()} /> : filtered.length === 0 ? <EmptyBlock title={search ? 'Geen match gevonden' : 'Nog geen objecten'} description={search ? 'Probeer een ander adres, type of label.' : 'Voeg je eerste object toe en bouw je eigen vastgoedbeeld op.'} action={!search && <button onClick={() => setDialog('add')} className="rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground" data-testid="button-add-empty-property">Eerste object toevoegen</button>} /> : <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <div className="hidden grid-cols-[1.4fr_0.8fr_0.6fr_0.65fr_auto] gap-4 border-b border-border bg-background/70 px-5 py-3 md:grid"><p className="mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">Object</p><p className="mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">Type</p><p className="mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">Oppervlak</p><p className="mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">Label</p><span /></div>
        {filtered.map((item, index) => <div key={item.propertyId} className="grid gap-3 border-b border-border/70 px-4 py-4 last:border-0 sm:px-5 md:grid-cols-[1.4fr_0.8fr_0.6fr_0.65fr_auto] md:items-center md:gap-4">
          <div className="flex items-center gap-3"><div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${index % 3 === 0 ? 'bg-[#e1f0ec] text-[#287b6a]' : index % 3 === 1 ? 'bg-[#faeedc] text-[#b56d19]' : 'bg-[#e4e9f2] text-[#435a7b]'}`}><Building2 size={17} /></div><div><p className="text-sm font-bold">{item.adres}</p><p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground"><MapPin size={10} /> {item.bouwjaar} · perceel {formatNumber(item.perceel)} m²</p></div></div>
          <p className="text-xs text-muted-foreground md:text-foreground">{item.type}</p><p className="mono text-xs">{formatNumber(item.woonoppervlak)} m²</p><div><span className="rounded-lg bg-[#e3f3ee] px-2.5 py-1 text-[10px] font-bold text-[#207464]">{item.energielabel}</span></div>
          <div className="flex flex-wrap justify-end gap-1">
            <button onClick={() => setReportProperty(item.propertyId)} className="inline-flex items-center gap-1 rounded-lg px-2 py-2 text-xs font-bold text-[#287b6a] hover:bg-[#e1f0ec]" aria-label={`Open rapport voor ${item.adres}`} data-testid={`button-property-report-${item.propertyId}`}><FileText size={15} /><span>Rapport</span></button>
            <button onClick={() => setEnergyx(item.propertyId)} title="EnergyX Verduurzamingsmodule" className="rounded-lg p-2 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label={`EnergyX voor ${item.adres}`} data-testid={`button-energyx-${item.propertyId}`}><Zap size={15} /></button>
            <button onClick={() => setDialog(item.propertyId)} className="rounded-lg p-2 text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label={`Bewerk ${item.adres}`} data-testid={`button-edit-property-${item.propertyId}`}><Edit3 size={15} /></button>
            <button onClick={() => setConfirm(item.propertyId)} className="rounded-lg p-2 text-muted-foreground hover:bg-[#fae7e3] hover:text-[#a4443b]" aria-label={`Verwijder ${item.adres}`} data-testid={`button-delete-property-${item.propertyId}`}><Trash2 size={15} /></button>
          </div>
        </div>)}
      </div>}
    </div>
    {energyx && <EnergyXModule propertyId={energyx} adres={filtered.find((property) => property.propertyId === energyx)?.adres ?? ''} onClose={() => setEnergyx(null)} />}
    {reportProperty && <PropertyReportDialog propertyId={reportProperty} onClose={() => setReportProperty(null)} />}
    {dialog && <PropertyDialog propertyId={dialog === 'add' ? undefined : dialog} onClose={() => setDialog(null)} />}
    {confirm && <div className="fixed inset-0 z-50 grid place-items-center bg-[#101a2b]/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" data-testid="dialog-delete-property"><div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-xl"><div className="mb-5 grid h-11 w-11 place-items-center rounded-xl bg-[#fae7e3] text-[#a4443b]"><Trash2 size={19} /></div><h2 className="display text-xl font-bold">Object verwijderen?</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Dit object verdwijnt uit je portefeuille. Deze actie kan niet ongedaan worden gemaakt.</p><div className="mt-6 flex gap-3"><button onClick={() => setConfirm(null)} className="flex-1 rounded-xl border border-border px-4 py-3 text-xs font-bold hover:bg-secondary" data-testid="button-cancel-delete">Annuleren</button><button disabled={remove.isPending} onClick={() => deleteItem(confirm)} className="flex-1 rounded-xl bg-[#b34d43] px-4 py-3 text-xs font-bold text-white disabled:opacity-60" data-testid="button-confirm-delete">{remove.isPending ? 'Verwijderen…' : 'Verwijderen'}</button></div></div></div>}
  </AppShell>;
}

function Calculators() {
  const [active, setActive] = useState<'value' | 'rental' | 'mortgage'>('value');
  const valuation = useCalculateValuation({ mutation: { onSuccess: () => trackEvent('calculator_completed') } });
  // The form collects monthly costs; the shared API contract uses annual costs.
  const rental = useCalculateRentalOverview({ mutation: {
    mutationFn: ({ data }) => calculateRentalOverview({ ...data, kosten: data.kosten * 12 }),
    onSuccess: () => trackEvent('calculator_completed'),
  } });
  const mortgage = useCalculateMortgage({ mutation: { onSuccess: () => trackEvent('calculator_completed') } });
  const [valueForm, setValueForm] = useState({ woonoppervlak: '82', energielabel: 'A', locatieFactor: '1' });
  const [rentalForm, setRentalForm] = useState({ huurprijs: '1850', kosten: '340', investering: '425000' });
  const [mortgageForm, setMortgageForm] = useState({ principal: '350000', interest: '3.8', years: '30' });
  const fieldUpdater = (setter: (v: any) => void, form: any) => (key: string) => (value: string) => setter({ ...form, [key]: value });
  const currentResult = active === 'value' ? valuation.data : active === 'rental' ? rental.data : mortgage.data;
  const currentError = active === 'value' ? valuation.isError : active === 'rental' ? rental.isError : mortgage.isError;
  return <AppShell><div className="animate-rise"><SectionHeading eyebrow="Besluitvorming" title="Rekentools" description="Maak een snelle inschatting, vergelijk aannames en kies je volgende zet." /><div className="mb-6 grid gap-2 rounded-2xl border border-border bg-card p-2 sm:grid-cols-3">{([['value', 'Waardering', CircleDollarSign], ['rental', 'Huurreturn', Percent], ['mortgage', 'Hypotheek', Calculator]] as const).map(([id, label, Icon]) => <button key={id} onClick={() => setActive(id)} className={`flex items-center gap-3 rounded-xl px-4 py-3 text-left transition-colors ${active === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary hover:text-foreground'}`} data-testid={`button-calculator-${id}`}><Icon size={18} /><span><span className="block text-sm font-bold">{label}</span><span className={`block text-[10px] ${active === id ? 'text-primary-foreground/65' : 'text-muted-foreground/65'}`}>{id === 'value' ? 'Waarde per m²' : id === 'rental' ? 'Jaarlijks rendement' : 'Maandlast & totaal'}</span></span></button>)}</div><div className="grid gap-6 xl:grid-cols-[0.85fr_1.15fr]">{active === 'value' && <CalculatorPanel title="Indicatieve waardering" intro="Schat de bandbreedte op basis van oppervlak, energieprestatie en locatie." fields={<><Field label="Woonoppervlak (m²)" type="number" value={valueForm.woonoppervlak} onChange={fieldUpdater(setValueForm, valueForm)('woonoppervlak')} required /><div className="grid gap-4 sm:grid-cols-2"><Field label="Energielabel" value={valueForm.energielabel} onChange={fieldUpdater(setValueForm, valueForm)('energielabel')} required /><Field label="Locatiefactor" type="number" value={valueForm.locatieFactor} onChange={fieldUpdater(setValueForm, valueForm)('locatieFactor')} /></div></>} onSubmit={(e) => { e.preventDefault(); valuation.mutate({ data: { woonoppervlak: Number(valueForm.woonoppervlak), energielabel: valueForm.energielabel, locatieFactor: Number(valueForm.locatieFactor) } }); }} pending={valuation.isPending} />}{active === 'rental' && <CalculatorPanel title="Huurreturn" intro="Zie wat er overblijft na vaste kosten, afgezet tegen je investering." fields={<><Field label="Huurprijs per maand" type="number" value={rentalForm.huurprijs} onChange={fieldUpdater(setRentalForm, rentalForm)('huurprijs')} required /><Field label="Kosten per maand" type="number" value={rentalForm.kosten} onChange={fieldUpdater(setRentalForm, rentalForm)('kosten')} required /><Field label="Totale investering" type="number" value={rentalForm.investering} onChange={fieldUpdater(setRentalForm, rentalForm)('investering')} /></>} onSubmit={(e) => { e.preventDefault(); rental.mutate({ data: { huurprijs: Number(rentalForm.huurprijs), kosten: Number(rentalForm.kosten), investering: Number(rentalForm.investering) } }); }} pending={rental.isPending} />}{active === 'mortgage' && <CalculatorPanel title="Hypotheekscenario" intro="Zet rente, looptijd en hoofdsom naast elkaar voor een rustige eerste scan." fields={<><Field label="Lening" type="number" value={mortgageForm.principal} onChange={fieldUpdater(setMortgageForm, mortgageForm)('principal')} required /><div className="grid gap-4 sm:grid-cols-2"><Field label="Rente (%)" type="number" value={mortgageForm.interest} onChange={fieldUpdater(setMortgageForm, mortgageForm)('interest')} required /><Field label="Looptijd (jaar)" type="number" value={mortgageForm.years} onChange={fieldUpdater(setMortgageForm, mortgageForm)('years')} required /></div></>} onSubmit={(e) => { e.preventDefault(); mortgage.mutate({ data: { principal: Number(mortgageForm.principal), interest: Number(mortgageForm.interest), years: Number(mortgageForm.years) } }); }} pending={mortgage.isPending} />}<div className="space-y-4"><ResultPanel type={active} result={currentResult} error={currentError} />{currentResult && !currentError && <ContributionPrompt />}</div></div></div></AppShell>;
}

function ContributionPrompt() {
  const links = useGetPublicContributionLinks({ query: { queryKey: getGetPublicContributionLinksQueryKey(), retry: false, staleTime: 30_000 } });
  if (!links.data?.length) return null;
  return <section className="rounded-2xl border border-[#d7e2dc] bg-[#f2f7f3] p-5" data-testid="section-voluntary-contribution">
    <p className="mono text-[9px] uppercase tracking-[0.15em] text-[#287b6a]">Vrijwillig · na je resultaat</p>
    <h3 className="display mt-1 text-lg font-bold">Help RealEstateX verder te verbeteren</h3>
    <p className="mt-2 text-xs leading-5 text-muted-foreground">Bijdragen is vrijblijvend. De rekentools blijven gratis en je resultaat staat los van deze keuze.</p>
    <div className="mt-4 flex flex-wrap gap-2">
      {links.data.map((link) => <a key={link.amountEur} href={link.href} target="_blank" rel="noreferrer" onClick={() => trackEvent('contribution_click', 'realestatex')} className="inline-flex min-h-10 items-center rounded-xl border border-[#c9d9d0] bg-white px-3 text-xs font-bold text-[#315c4c] hover:bg-[#e7f1ec]" data-testid={`link-contribution-${link.amountEur}`}>€{link.amountEur} via Tikkie</a>)}
    </div>
  </section>;
}

function CalculatorPanel({ title, intro, fields, onSubmit, pending }: { title: string; intro: string; fields: ReactNode; onSubmit: (event: FormEvent) => void; pending: boolean }) {
  return <form onSubmit={onSubmit} className="rounded-2xl border border-border bg-card p-6 shadow-xs sm:p-8"><div className="mb-7"><p className="mono text-[10px] uppercase tracking-[0.18em] text-[#c17b21]">Input</p><h2 className="display mt-2 text-2xl font-bold tracking-[-0.05em]">{title}</h2><p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">{intro}</p></div><div className="space-y-4">{fields}</div><div className="mt-7"><SubmitButton pending={pending}>Bereken scenario</SubmitButton></div></form>;
}

function ResultPanel({ type, result, error }: { type: string; result?: any; error: boolean }) {
  const title = type === 'value' ? 'Waardebeeld' : type === 'rental' ? 'Rendementsbeeld' : 'Maandlastbeeld';
  if (type === 'rental' && result && !error) return <section className="rounded-2xl border border-border bg-card p-6">
    <h2 className="display text-2xl font-bold">Bruto BAR en netto huurrendement</h2>
    <p className="mt-3 text-xs text-muted-foreground">Vul als investering het totaal in van aankoop, aankoopkosten, renovatie exclusief kit, 5 kW-warmtepomp en glas-op-glas-PV. Subsidies en toekomstige waardestijging trek je niet af.</p>
    <dl className="mt-6 grid grid-cols-2 gap-5">
      <div><dt className="text-xs">Bruto BAR</dt><dd className="mono mt-2 text-3xl">{result.barEligible == null ? 'Onbekend' : `${result.grossYield.toFixed(2)}%`}</dd></div>
      <div><dt className="text-xs">Netto na opgegeven jaarlijkse kosten</dt><dd className="mono mt-2 text-3xl">{result.netYield == null ? 'Onbekend' : `${result.netYield.toFixed(2)}%`}</dd></div>
      <div><dt className="text-xs">Netto jaarinkomen</dt><dd className="mt-2 font-bold">{formatEuro(result.annualRendement)}</dd></div>
      <div><dt className="text-xs">Bruto ondergrens 7,5%</dt><dd className="mt-2 font-bold">{result.barEligible == null ? 'Vul totale investering in' : result.barEligible ? 'Gehaald' : 'Niet gehaald'}</dd></div>
    </dl>
    <p className="mt-6 text-xs text-muted-foreground">Dit is alleen een rendementsberekening. Leegstand wordt hier niet apart ingevoerd: neem huurderving mee in de jaarlijkse kosten. Regio en installatiekosten worden hier niet afzonderlijk gecontroleerd.</p>
    <Link href="/cirkel-1" className="mt-4 inline-block text-sm font-bold underline">Naar de volledige investeringstoets</Link>
  </section>;
  return <div className="grid-paper relative overflow-hidden rounded-2xl border border-primary/20 bg-[#f7f8f5] p-6 sm:p-8"><div className="absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[#f0b956]/20 blur-3xl" /><div className="relative"><div className="flex items-start justify-between"><div><p className="mono text-[10px] uppercase tracking-[0.18em] text-[#c17b21]">Resultaat</p><h2 className="display mt-2 text-2xl font-bold tracking-[-0.05em]">{title}</h2></div>{result && <StatusPill status={result.status} />}</div>{error ? <div className="mt-16 text-center"><p className="text-sm font-bold text-[#a4443b]">Berekening mislukt</p><p className="mt-1 text-xs text-muted-foreground">Controleer je invoer en probeer het nogmaals.</p></div> : !result ? <div className="mt-16 text-center"><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-dashed border-[#c9cfc9] text-[#a7b0aa]"><Sparkles size={19} /></div><p className="mt-4 text-sm font-semibold">Je resultaat verschijnt hier</p><p className="mt-1 text-xs text-muted-foreground">Pas de aannames aan en bereken een scenario.</p></div> : <div className="mt-10">{type === 'value' && <><p className="mono text-5xl font-medium tracking-[-0.08em] text-primary">{formatEuro(result.valuation)}</p><div className="mt-8 grid gap-3 sm:grid-cols-2"><div className="rounded-xl border border-border bg-white/65 p-4"><p className="text-[11px] text-muted-foreground">Prijs per m²</p><p className="mono mt-2 text-lg font-medium">{formatEuro(result.pricePerSquareMeter)}</p></div><div className="rounded-xl border border-border bg-white/65 p-4"><p className="text-[11px] text-muted-foreground">Gebruik</p><p className="mt-2 text-xs font-bold">Oriënterend</p></div></div></>}{type === 'rental' && <><p className="mono text-5xl font-medium tracking-[-0.08em] text-[#26836f]">{result.grossYield?.toFixed(1)}%</p><div className="mt-8 grid gap-3 sm:grid-cols-2"><div className="rounded-xl border border-border bg-white/65 p-4"><p className="text-[11px] text-muted-foreground">Jaarlijks rendement</p><p className="mono mt-2 text-lg font-medium">{formatEuro(result.annualRendement)}</p></div><div className="rounded-xl border border-border bg-white/65 p-4"><p className="text-[11px] text-muted-foreground">Bruto yield</p><p className="mt-2 text-xs font-bold">{result.grossYield?.toFixed(2)}%</p></div></div></>}{type === 'mortgage' && <><p className="mono text-5xl font-medium tracking-[-0.08em] text-primary">{formatEuro(result.monthlyPayment)}<span className="text-base tracking-normal text-muted-foreground"> / mnd</span></p><div className="mt-8 rounded-xl border border-border bg-white/65 p-4"><p className="text-[11px] text-muted-foreground">Totale terugbetaling</p><p className="mono mt-2 text-lg font-medium">{formatEuro(result.totalRepayment)}</p></div></>}</div>}</div></div>;
}

function Market() {
  const query = useGetMarketTrends({ query: { queryKey: getGetMarketTrendsQueryKey() } });
  const market = query.data;
  return <AppShell><div className="animate-rise"><SectionHeading eyebrow="Marktmonitor" title="Marktbeeld" description="De actuele richting in één oogopslag — inclusief tempo, context en wat je ermee kunt." action={<div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold"><span className="h-2 w-2 rounded-full bg-[#3eaf94]" /> Live data</div>} />{query.isLoading ? <LoadingBlock lines={5} /> : query.isError ? <ErrorBlock onRetry={() => query.refetch()} /> : market ? <><div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]"><div className="relative overflow-hidden rounded-2xl bg-primary p-7 text-primary-foreground shadow-md sm:p-10"><div className="absolute -right-12 -top-20 h-64 w-64 rounded-full border-[34px] border-[#f0b956]/15" /><div className="relative"><p className="mono text-[10px] uppercase tracking-[0.2em] text-[#f0b956]">Huidige trend</p><div className="mt-8 flex flex-wrap items-end gap-x-6 gap-y-4"><h2 className="display text-6xl font-bold tracking-[-0.09em] text-[#f0b956] sm:text-8xl">{market.change > 0 ? '+' : ''}{market.change.toFixed(1)}%</h2><div className="mb-2"><TrendValue value={market.change} /><p className="mt-1 text-xs text-primary-foreground/55">{market.period}</p></div></div><p className="mt-8 max-w-lg text-sm leading-7 text-primary-foreground/70">De markt beweegt <strong className="text-white">{market.trend.toLowerCase()}</strong>. Gebruik dit als kompas, niet als automatische piloot: zoom in op je objecten en scenario’s.</p></div></div><div className="rounded-2xl border border-border bg-card p-7 shadow-xs sm:p-8"><p className="mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Leeswijzer</p><h3 className="display mt-3 text-2xl font-bold tracking-[-0.05em]">Wat betekent dit voor jou?</h3><div className="mt-6"><CheckRow label="Richting" value={market.trend} /><CheckRow label="Periode" value={market.period} /><CheckRow label="Status" value={market.status} /></div><Link href="/calculators" className="mt-6 flex items-center justify-between rounded-xl bg-secondary px-4 py-3 text-xs font-bold hover:bg-[#e7dfd0]" data-testid="link-market-calculators">Test een scenario <ArrowRight size={15} /></Link></div></div><div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_0.6fr]"><div className="rounded-2xl border border-border bg-card p-6 sm:p-8"><div className="flex items-end justify-between"><div><p className="mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Marktspanning</p><h3 className="display mt-2 text-2xl font-bold">Een tempo dat je kunt volgen</h3></div><span className="text-xs text-muted-foreground">10 meetpunten</span></div><div className="mt-10 flex h-44 items-end gap-2 border-b border-l border-border px-3 pb-0">{[36, 43, 40, 57, 53, 64, 61, 74, 70, 87].map((height, index) => <div key={index} className="group relative flex-1" style={{ height: `${height}%` }}><div className={`h-full rounded-t-md transition-all group-hover:opacity-80 ${index > 7 ? 'bg-[#e8b45d]' : 'bg-[#9dcec2]'}`} /><span className="absolute -bottom-6 left-1/2 -translate-x-1/2 text-[9px] text-muted-foreground">{index + 1}</span></div>)}</div><div className="mt-9 flex items-center justify-between text-[10px] text-muted-foreground"><span>Start periode</span><span>Nu</span></div></div><div className="rounded-2xl border border-border bg-[#f9f4e9] p-6"><div className="grid h-10 w-10 place-items-center rounded-xl bg-[#f0b956] text-primary"><BarChart3 size={18} /></div><h3 className="display mt-8 text-xl font-bold tracking-[-0.04em]">Blijf dichtbij je data.</h3><p className="mt-3 text-sm leading-6 text-[#68716c]">Een beweging in de markt is pas interessant als je weet wat er in je eigen portefeuille gebeurt.</p><Link href="/properties" className="mt-7 inline-flex items-center gap-2 text-xs font-bold text-primary" data-testid="link-market-properties">Naar objecten <ArrowRight size={14} /></Link></div></div></> : <EmptyBlock title="Nog geen marktbeeld" description="Er is op dit moment geen marktdata beschikbaar." />}</div></AppShell>;
}

function Suite() {
  const query = useGetSuiteOverview({ query: { queryKey: getGetSuiteOverviewQueryKey(), staleTime: 60000 } });
  const modules = query.data?.modules ?? [];
  const categories = Array.from(new Set(modules.map((item) => item.category)));

  return <AppShell><div className="animate-rise">
    <SectionHeading eyebrow="Phase 2 · Master suite" title="De volledige suite" description="Twintig verbonden engines voor vastgoedbeslissingen — van eerste vraag tot portefeuille-inzicht." action={<div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold"><span className="h-2 w-2 rounded-full bg-[#3eaf94]" /> {query.data?.status === 'online' ? 'Alle systemen online' : 'Status ophalen'}</div>} />
    {query.isLoading ? <LoadingBlock lines={6} /> : query.isError ? <ErrorBlock onRetry={() => query.refetch()} /> : <><div className="grid gap-4 sm:grid-cols-3">
      <MetricCard label="Verbonden modules" value={String(query.data?.connectedModules ?? 0)} detail="Actief in de suite" accent="ink" icon={Boxes} />
      <MetricCard label="Actieve services" value={String(query.data?.activeServices ?? 0)} detail="Beschikbaar voor workflows" accent="teal" icon={TrendingUp} />
      <MetricCard label="Domeinen" value={String(categories.length)} detail="Van deals tot community" accent="gold" icon={CircleDollarSign} />
    </div><div className="mt-6 rounded-2xl bg-primary p-6 text-primary-foreground shadow-md sm:p-8"><div className="relative overflow-hidden"><div className="absolute -right-14 -top-20 h-56 w-56 rounded-full border-[32px] border-[#f0b956]/15" /><div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-end"><div><p className="mono text-[10px] uppercase tracking-[0.2em] text-[#f0b956]">Great Orchestrator</p><h3 className="display mt-3 text-3xl font-bold tracking-[-0.06em] sm:text-4xl">Alles spreekt dezelfde taal.</h3><p className="mt-3 max-w-xl text-sm leading-6 text-primary-foreground/65">CoreX verbindt objecten, deals, financiering, duurzaamheid, community en document intelligence in één werkruimte.</p></div><div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/10"><Boxes size={21} className="text-[#f0b956]" /></div></div></div></div><div className="mt-8"><div className="mb-4 flex items-end justify-between"><div><p className="mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Module registry</p><h3 className="display mt-2 text-2xl font-bold tracking-[-0.05em]">Verbonden capabilities</h3></div><span className="text-xs text-muted-foreground">{query.data?.lastUpdated ? formatDate(query.data.lastUpdated) : '—'}</span></div><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{modules.map((item, index) => <div key={item.name} className="group rounded-2xl border border-border bg-card p-5 shadow-xs transition-transform hover:-translate-y-0.5"><div className="flex items-start justify-between gap-3"><div className={`grid h-10 w-10 place-items-center rounded-xl ${index % 3 === 0 ? 'bg-[#e1f0ec] text-[#287b6a]' : index % 3 === 1 ? 'bg-[#faeedc] text-[#b56d19]' : 'bg-[#e4e9f2] text-[#435a7b]'}`}><Boxes size={17} /></div><span className="inline-flex items-center gap-1.5 rounded-full bg-[#e3f3ee] px-2 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-[#207464]"><span className="h-1.5 w-1.5 rounded-full bg-[#3eaf94]" />{item.status}</span></div><p className="mono mt-5 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{item.category}</p><h4 className="display mt-1 text-lg font-bold tracking-[-0.04em]">{item.name}</h4><p className="mt-2 text-xs leading-5 text-muted-foreground">{item.capability}</p></div>)}</div></div></>}
  </div></AppShell>;
}

export { Calculators, Dashboard, Market, Properties, Suite };