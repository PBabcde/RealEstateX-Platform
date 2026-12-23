import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, ArrowUpRight, Check, CircleHelp, ShieldCheck, Trash2 } from "lucide-react";
import {
  type HomepageCatch,
  getListHomepageCatchesQueryKey,
  useListHomepageCatches,
} from "@workspace/api-client-react";
import { Form } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import {
  clearGoldenProfile,
  createDefaultGoldenProfile,
  createEmptyGoldenMatchFilters,
  filterHomepageCatches,
  filterGoldenMatches,
  filterGoldenCatches,
  GOLDEN_PROFILE_STORAGE_KEY,
  parseGoldenProfile,
  rankGoldenCatches,
  saveGoldenProfile,
  type GoldenWishProfile,
  type GoldenCriterionFilter,
  type GoldenMatchFilters,
  type GoldenCatchFilter,
  type HomepageCatchRegionFilter,
  type HomepageCatchRingFilter,
  type RankedGoldenCatch,
} from "@/lib/catch-golden";

type ProfileFormValues = {
  preferredLocations: string;
  maxBudget: string;
  strategy: string;
  partialOwnUse: boolean;
  remainderUse: string;
  energyTransition: boolean;
  minAreaSqm: string;
  minUnitCount: string;
  ownUseAreaSqm: string;
  transactionPreference: string;
  minimumGrossYieldPercent: string;
  monumentRisk: string;
  vacancyRisk: string;
  renovationRisk: string;
  targetEnergyLabel: string;
  timing: string;
};

const fieldClass = "mt-1.5 w-full rounded-xl border border-[#d4dce1] bg-[#fffefa] px-3.5 py-3 text-sm text-[#24384a] outline-none transition focus:border-[#477b68] focus:ring-2 focus:ring-[#477b68]/15";
const cardClass = "rounded-2xl border border-[#dce2e0] bg-[#fffefa] p-5 sm:p-7";
const euro = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const ringLabels = { ring1: "Ring 1 · Gorinchem e.o.", ring2: "Ring 2 · Het Gooi", ring3: "Ring 3" } as const;

function profileValues(profile: GoldenWishProfile): ProfileFormValues {
  return {
    preferredLocations: profile.preferredLocations.join(", "),
    maxBudget: profile.maxBudget == null ? "" : String(profile.maxBudget),
    strategy: profile.strategy ?? "",
    partialOwnUse: profile.partialOwnUse,
    remainderUse: profile.remainderUse ?? "",
    energyTransition: profile.energyTransition,
    minAreaSqm: profile.minAreaSqm == null ? "" : String(profile.minAreaSqm),
    minUnitCount: profile.minUnitCount == null ? "" : String(profile.minUnitCount),
    ownUseAreaSqm: profile.ownUseAreaSqm == null ? "" : String(profile.ownUseAreaSqm),
    transactionPreference: profile.transactionPreference ?? "",
    minimumGrossYieldPercent: profile.minimumGrossYieldPercent == null ? "" : String(profile.minimumGrossYieldPercent),
    monumentRisk: profile.monumentRisk ?? "",
    vacancyRisk: profile.vacancyRisk ?? "",
    renovationRisk: profile.renovationRisk ?? "",
    targetEnergyLabel: profile.targetEnergyLabel ?? "",
    timing: profile.timing ?? "",
  };
}

function numberOrNull(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function toProfile(values: ProfileFormValues): GoldenWishProfile {
  return {
    preferredLocations: values.preferredLocations.split(",").map((place) => place.trim()).filter(Boolean),
    maxBudget: numberOrNull(values.maxBudget),
    strategy: values.strategy === "transform_split" ? "transform_split" : null,
    partialOwnUse: values.partialOwnUse,
    remainderUse: values.remainderUse === "rent_or_sell" ? "rent_or_sell" : null,
    energyTransition: values.energyTransition,
    minAreaSqm: numberOrNull(values.minAreaSqm),
    minUnitCount: numberOrNull(values.minUnitCount),
    ownUseAreaSqm: numberOrNull(values.ownUseAreaSqm),
    transactionPreference: values.transactionPreference === "koop" || values.transactionPreference === "huur" ? values.transactionPreference : null,
    minimumGrossYieldPercent: numberOrNull(values.minimumGrossYieldPercent),
    monumentRisk: values.monumentRisk === "accept" || values.monumentRisk === "avoid" ? values.monumentRisk : null,
    vacancyRisk: values.vacancyRisk === "accept" || values.vacancyRisk === "avoid" ? values.vacancyRisk : null,
    renovationRisk: values.renovationRisk === "accept" || values.renovationRisk === "avoid" ? values.renovationRisk : null,
    targetEnergyLabel: values.targetEnergyLabel.trim() || null,
    timing: values.timing || null,
  };
}

const statusCopy = {
  match: "Past",
  mismatch: "Wijkt af",
  unknown: "Onbekend",
  not_configured: "Niet ingesteld",
  data_available: "Invoer beschikbaar",
};

export function GoldenProfilePage() {
  const candidateQuery = useListHomepageCatches({
    query: { retry: false, queryKey: getListHomepageCatchesQueryKey() },
  });
  const form = useForm<ProfileFormValues>({ defaultValues: profileValues(createDefaultGoldenProfile()) });
  const { reset } = form;
  const [consent, setConsent] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [catchSearch, setCatchSearch] = useState("");
  const [catchFilter, setCatchFilter] = useState<GoldenCatchFilter>("all");
  const [matchFilters, setMatchFilters] = useState<GoldenMatchFilters>(createEmptyGoldenMatchFilters());
  const [ringFilter, setRingFilter] = useState<HomepageCatchRingFilter>("all");
  const [ring3RegionFilter, setRing3RegionFilter] = useState<HomepageCatchRegionFilter>("all");
  const [ownerEnteredOnly, setOwnerEnteredOnly] = useState(false);

  useEffect(() => {
    const stored = parseGoldenProfile(window.localStorage.getItem(GOLDEN_PROFILE_STORAGE_KEY));
    if (stored) {
      reset(profileValues(stored));
      setSaved(true);
    }
    setHydrated(true);
  }, [reset]);

  const liveProfile = toProfile(form.watch());
  const rankedCatches = rankGoldenCatches(candidateQuery.data ?? [], liveProfile);
  const ringFilteredIds = useMemo(
    () => new Set(filterHomepageCatches(candidateQuery.data ?? [], {
      ring: ringFilter,
      region: ring3RegionFilter,
      ownerEnteredOnly,
    }).map((candidate) => candidate.id)),
    [candidateQuery.data, ringFilter, ring3RegionFilter, ownerEnteredOnly],
  );
  const visibleCatches = filterGoldenMatches(
    filterGoldenCatches(
      rankedCatches.filter(({ candidate }) => ringFilteredIds.has(candidate.id)),
      catchSearch,
      catchFilter,
    ),
    matchFilters,
  );

  function save(values: ProfileFormValues) {
    const next = toProfile(values);
    if (!consent) return;
    try {
      if (saveGoldenProfile(next, consent, window.localStorage)) {
        setSaveError("");
        setSaved(true);
      }
    } catch {
      setSaved(false);
      setSaveError("Opslaan in deze browser is niet gelukt. Controleer de browseropslaginstellingen.");
    }
  }

  function forgetProfile() {
    try {
      clearGoldenProfile(window.localStorage);
      const defaults = createDefaultGoldenProfile();
      form.reset(profileValues(defaults));
      setSaved(false);
      setConsent(false);
      setSaveError("");
    } catch {
      setSaveError("Het profiel kon niet uit deze browser worden verwijderd. Controleer de browseropslaginstellingen.");
    }
  }

  return (
    <main className="min-h-[100dvh] bg-[#f2f4f1] text-[#24384a]" data-testid="page-golden-profile">
      <header className="border-b border-[#dce2e0] bg-[#f8f9f6]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <Link href="/" className="flex items-center gap-3" data-testid="link-golden-home">
            <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="RealEstateX" className="h-7" />
            <span className="hidden border-l border-[#d4dce1] pl-3 text-xs font-semibold text-[#627583] sm:inline">Publieke matchwerkplek</span>
          </Link>
          <Link href="/" className="inline-flex items-center gap-2 text-xs font-bold text-[#526b79] hover:text-[#24384a]" data-testid="link-back-home"><ArrowLeft size={15} /> Terug naar RealEstateX</Link>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-5 pb-16 pt-9 sm:pt-14">
        <section className="grid gap-7 lg:grid-cols-[.86fr_1.14fr] lg:items-end">
          <div>
            <p className="mono text-[10px] font-semibold uppercase tracking-[.18em] text-[#64806d]">Golden property-wish profile</p>
            <h1 className="display mt-3 max-w-xl text-4xl font-bold leading-[1.04] tracking-[-.055em] sm:text-5xl">Een heldere koers. Zonder haastig bod.</h1>
          </div>
          <p className="max-w-2xl text-sm leading-7 text-[#627583]">Leg vast waar een kans voor jou aan moet voldoen. De gepubliceerde Catch wordt hier naast je voorkeuren gelegd; ontbrekende gegevens blijven onbekend en tellen niet als match.</p>
        </section>

        <section className="mt-8 grid gap-5 lg:grid-cols-[1.05fr_.95fr]">
          <article className={cardClass}>
            <div className="flex items-start justify-between gap-4">
              <div><p className="mono text-[10px] uppercase tracking-[.15em] text-[#738592]">Startprofiel · bevestigd</p><h2 className="display mt-2 text-2xl font-bold tracking-[-.04em]">Waar je naar zoekt</h2></div>
              <ShieldCheck className="mt-1 text-[#43816b]" size={21} />
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-[#eff4f0] p-4"><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#668071]">Gebied</p><p className="mt-2 text-sm font-bold">Gorinchem · Alphen aan den Rijn</p></div>
              <div className="rounded-xl bg-[#f5f1e8] p-4"><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#8a7655]">Richtbudget</p><p className="mono mt-2 text-lg font-bold">{euro.format(600000)}</p></div>
              <div className="rounded-xl border border-[#e2e7e4] p-4"><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#738592]">Strategie</p><p className="mt-2 text-sm font-semibold">Groot pand · transformatie / splitsing</p></div>
              <div className="rounded-xl border border-[#e2e7e4] p-4"><p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#738592]">Gebruik & energie</p><p className="mt-2 text-sm font-semibold">Deels zelf · rest verhuren of verkopen</p><p className="mt-1 text-xs text-[#71818b]">Energietransitie meenemen</p></div>
            </div>
            <div className="mt-5 flex items-center gap-2 text-xs text-[#617581]"><CircleHelp size={15} className="shrink-0" /> Optionele grenzen zijn nog leeg. Vul ze alleen in wanneer je ze echt hanteert.</div>
          </article>

          <article className="rounded-2xl border border-[#d6e1d9] bg-[#edf3ee] p-5 sm:p-7" data-testid="card-candidate-match">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div><p className="mono text-[10px] uppercase tracking-[.15em] text-[#5e7e69]">Gepubliceerd · maximaal drie items</p><h2 className="display mt-2 text-2xl font-bold tracking-[-.04em]">Matches voor dit profiel</h2><p className="mt-1 text-xs text-[#668071]">Gerangschikt op matchscore; onbekende kenmerken blijven zichtbaar en tellen niet mee als punten.</p></div>
            </div>
            {!candidateQuery.isLoading && !candidateQuery.isError && (candidateQuery.data?.length ?? 0) > 0 && <div className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-[#617568]">Zoek in gepubliceerde kansen<input value={catchSearch} onChange={(event) => setCatchSearch(event.target.value)} className={fieldClass} placeholder="Titel, locatie, omschrijving…" data-testid="input-golden-catch-search" /></label>
                <label className="text-xs font-semibold text-[#617568]">Match<select value={catchFilter} onChange={(event) => setCatchFilter(event.target.value as GoldenCatchFilter)} className={fieldClass} data-testid="select-golden-catch-filter"><option value="all">Alle kansen</option><option value="matches">Zonder bekende afwijking</option><option value="review">Afwijking of onbekend</option></select></label>
              </div>
              <details className="rounded-xl border border-[#dce4dc] bg-[#f8faf7] p-3" data-testid="details-golden-advanced-filters">
                <summary className="cursor-pointer text-xs font-bold text-[#617568]">Meer zoekfilters</summary>
                <div className="mt-3 space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-[#617568]">Zoekring<select value={ringFilter} onChange={(event) => { setRingFilter(event.target.value as HomepageCatchRingFilter); if (event.target.value !== "ring3") setRing3RegionFilter("all"); }} className={fieldClass} data-testid="select-golden-ring-filter"><option value="all">Alle zoekringen</option><option value="ring1">Ring 1 · Gorinchem e.o.</option><option value="ring2">Ring 2 · Het Gooi</option><option value="ring3">Ring 3 · internationaal</option></select></label>
                    <label className="text-xs font-semibold text-[#617568]">Regio Ring 3<select value={ring3RegionFilter} onChange={(event) => setRing3RegionFilter(event.target.value as HomepageCatchRegionFilter)} disabled={ringFilter !== "ring3"} className={`${fieldClass} disabled:opacity-50`} data-testid="select-golden-ring3-region"><option value="all">Alle regio’s</option><option value="vlaanderen">Vlaanderen</option><option value="spain">Spanje</option><option value="portugal">Portugal</option><option value="panama">Panama</option></select></label>
                    <label className="flex items-center gap-2 rounded-xl border border-[#dce4dc] bg-white p-3 text-xs font-semibold text-[#617568]"><input type="checkbox" checked={ownerEnteredOnly} onChange={(event) => setOwnerEnteredOnly(event.target.checked)} className="h-4 w-4 accent-[#34765d]" data-testid="checkbox-golden-owner-entered" />Alleen eigenaar-invoer</label>
                    <label className="text-xs font-semibold text-[#617568]">Minimale matchscore (0–100)<input type="number" min="0" max="100" value={matchFilters.minimumScore ?? ""} onChange={(event) => setMatchFilters({ ...matchFilters, minimumScore: event.target.value.trim() ? Number(event.target.value) : null })} className={fieldClass} data-testid="input-golden-minimum-score" /></label>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <CriterionFilter label="Locatie" value={matchFilters.location} onChange={(location) => setMatchFilters({ ...matchFilters, location })} testId="golden-filter-location" className={fieldClass} />
                    <CriterionFilter label="Budget" value={matchFilters.budget} onChange={(budget) => setMatchFilters({ ...matchFilters, budget })} testId="golden-filter-budget" className={fieldClass} />
                    <CriterionFilter label="Transformatie / splitsing" value={matchFilters.strategy} onChange={(strategy) => setMatchFilters({ ...matchFilters, strategy })} testId="golden-filter-strategy" className={fieldClass} />
                    <CriterionFilter label="Ruimte eigen gebruik" value={matchFilters.ownUseArea} onChange={(ownUseArea) => setMatchFilters({ ...matchFilters, ownUseArea })} testId="golden-filter-own-use-area" className={fieldClass} />
                    <CriterionFilter label="Aanbodtype huur/koop" value={matchFilters.offeringType} onChange={(offeringType) => setMatchFilters({ ...matchFilters, offeringType })} testId="golden-filter-offering-type" className={fieldClass} />
                  </div>
                  <label className="flex items-start gap-2 rounded-xl border border-[#dce4dc] bg-white p-3 text-xs leading-5 text-[#617568]">
                    <input type="checkbox" checked={matchFilters.includeUnknown} onChange={(event) => setMatchFilters({ ...matchFilters, includeUnknown: event.target.checked })} className="mt-1 accent-[#34765d]" data-testid="checkbox-golden-include-unknown" />
                    Neem onbekende items op als review; ze tellen niet als matchpunten.
                  </label>
                </div>
              </details>
            </div>}
            {candidateQuery.isLoading || !hydrated ? <div className="mt-5 space-y-3" role="status" aria-label="Matches laden"><div className="skeleton h-36 rounded-xl" /><div className="skeleton h-36 rounded-xl" /></div>
              : candidateQuery.isError ? <div className="mt-4 rounded-xl border border-[#dfc8bd] bg-[#faf2ed] p-4 text-sm text-[#805b4a]" role="alert"><p>Gepubliceerde kansen konden niet worden geladen.</p><button onClick={() => candidateQuery.refetch()} className="mt-2 font-bold underline" data-testid="button-retry-candidate">Opnieuw proberen</button></div>
                : rankedCatches.length === 0 ? <p className="mt-4 rounded-xl border border-dashed border-[#cbd9ce] p-4 text-sm leading-6 text-[#617568]">Er zijn geen gepubliceerde kansen om te vergelijken. Er worden geen live Funda- of marktkoppelingen gebruikt.</p>
                  : visibleCatches.length ? <div className="mt-4 space-y-4" data-testid="list-golden-matches">
                    {visibleCatches.map((entry) => <GoldenCatchCard key={entry.candidate.id} entry={entry} />)}
                  </div> : <p className="mt-4 rounded-xl border border-dashed border-[#cbd9ce] p-4 text-sm leading-6 text-[#617568]">Geen gepubliceerde kansen voldoen aan deze zoek- en matchfilters.</p>}
          </article>
        </section>

        <section className={`${cardClass} mt-5`} aria-labelledby="profile-edit-title">
          <div className="max-w-2xl"><p className="mono text-[10px] uppercase tracking-[.15em] text-[#738592]">Jouw browser · optioneel</p><h2 id="profile-edit-title" className="display mt-2 text-2xl font-bold tracking-[-.04em]">Maak de randvoorwaarden preciezer</h2><p className="mt-2 text-xs leading-5 text-[#71818b]">Deze gegevens bewaren we uitsluitend in de lokale opslag van deze browser, pas nadat je expliciet toestemming geeft en op opslaan drukt.</p></div>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(save)} className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="form-golden-profile">
              <label className="text-xs font-semibold sm:col-span-2 lg:col-span-3">Voorkeursplaatsen, gescheiden door komma’s<input className={fieldClass} {...form.register("preferredLocations")} data-testid="input-profile-locations" /></label>
              <label className="text-xs font-semibold">Maxbudget (€)<input type="number" min="0" step="1000" className={fieldClass} {...form.register("maxBudget")} data-testid="input-profile-budget" /></label>
              <label className="text-xs font-semibold">Minimale oppervlakte (m²)<input type="number" min="0" className={fieldClass} {...form.register("minAreaSqm")} data-testid="input-profile-min-area" /></label>
              <label className="text-xs font-semibold">Minimaal aantal eenheden<input type="number" min="0" className={fieldClass} {...form.register("minUnitCount")} data-testid="input-profile-min-units" /></label>
              <label className="text-xs font-semibold">Eigen gebruik (m²)<input type="number" min="0" className={fieldClass} {...form.register("ownUseAreaSqm")} data-testid="input-profile-own-use-area" /></label>
              <label className="text-xs font-semibold">Voorkeur transactie<select className={fieldClass} {...form.register("transactionPreference")} data-testid="select-profile-transaction"><option value="">Geen voorkeur ingevuld</option><option value="koop">Koop</option><option value="huur">Huur</option></select></label>
              <label className="text-xs font-semibold">Minimale bruto BAR (%)<input type="number" min="0" max="100" step="0.1" className={fieldClass} {...form.register("minimumGrossYieldPercent")} data-testid="input-profile-yield" /></label>
              <label className="text-xs font-semibold">Gewenst energielabel<input maxLength={10} className={fieldClass} {...form.register("targetEnergyLabel")} placeholder="Bijv. A" data-testid="input-profile-energy-label" /></label>
              <label className="text-xs font-semibold">Timing<select className={fieldClass} {...form.register("timing")} data-testid="select-profile-timing"><option value="">Niet ingesteld</option><option value="0-3 maanden">0–3 maanden</option><option value="3-6 maanden">3–6 maanden</option><option value="6-12 maanden">6–12 maanden</option><option value="flexibel">Flexibel</option></select></label>
              {(["monumentRisk", "vacancyRisk", "renovationRisk"] as const).map((name) => <label key={name} className="text-xs font-semibold">{name === "monumentRisk" ? "Monumentenrisico" : name === "vacancyRisk" ? "Leegstandsrisico" : "Renovatierisico"}<select className={fieldClass} {...form.register(name)} data-testid={`select-profile-${name}`}><option value="">Niet ingesteld</option><option value="accept">Risico aanvaardbaar</option><option value="avoid">Liever vermijden</option></select></label>)}
              <div className="grid gap-2 sm:col-span-2 lg:col-span-3 sm:grid-cols-3">
                <label className="flex items-start gap-2 rounded-xl border border-[#e2e7e4] p-3 text-xs leading-5"><input type="checkbox" className="mt-1 accent-[#34765d]" {...form.register("partialOwnUse")} data-testid="checkbox-profile-own-use" /> Deels zelf gebruiken</label>
                <label className="flex items-start gap-2 rounded-xl border border-[#e2e7e4] p-3 text-xs leading-5"><input type="checkbox" className="mt-1 accent-[#34765d]" {...form.register("energyTransition")} data-testid="checkbox-profile-energy" /> Energietransitie meenemen</label>
                <label className="text-xs font-semibold">Gebruik resterende ruimte<select className="mt-1.5 w-full rounded-xl border border-[#d4dce1] bg-[#fffefa] px-3 py-3 text-xs" {...form.register("remainderUse")} data-testid="select-profile-remainder"><option value="">Niet ingesteld</option><option value="rent_or_sell">Verhuren of verkopen</option></select></label>
              </div>
              <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-[#dce4dc] bg-[#f2f6f1] p-4">
                <label className="flex items-start gap-3 text-xs leading-5"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1 accent-[#34765d]" data-testid="checkbox-profile-consent" /><span><strong>Ik geef toestemming om dit profiel op deze browser op te slaan.</strong><br />Er wordt niets naar de server verstuurd. Deze keuze geldt alleen voor dit apparaat en deze browser.</span></label>
              </div>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-3">
                <button type="submit" disabled={!consent} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#243b53] px-5 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-45" data-testid="button-save-profile"><Check size={15} /> Profiel lokaal opslaan</button>
                <button type="button" onClick={forgetProfile} disabled={!saved} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#d9bdb4] px-4 text-xs font-bold text-[#8c5146] disabled:opacity-45" data-testid="button-forget-profile"><Trash2 size={14} /> Verwijder / vergeet profiel</button>
                {saved && <p role="status" className="text-xs font-semibold text-[#39765e]" data-testid="status-profile-saved">Er staat een eerder opgeslagen profiel op dit apparaat.</p>}
                {saveError && <p role="alert" className="text-xs font-semibold text-[#8c5146]" data-testid="error-profile-save">{saveError}</p>}
                {!consent && <p className="text-xs text-[#74818a]">Opslaan blijft uit totdat je toestemming geeft.</p>}
              </div>
            </form>
          </Form>
        </section>

        <aside className="mt-5 flex gap-3 rounded-2xl border border-[#d9ddd1] bg-[#f7f6ef] p-5 text-[#58695d]" data-testid="notice-profile-local">
          <ShieldCheck size={20} className="mt-0.5 shrink-0 text-[#66816a]" />
          <div className="flex flex-1 flex-wrap items-center justify-between gap-3"><p className="text-xs leading-5"><strong className="text-sm">Alleen in deze browser</strong><br />Je wensen worden niet naar de server verstuurd. Je kunt later terugkeren; er worden geen notificaties verzonden.</p><Link href="/" className="rounded-lg border border-[#ccd6ca] bg-white/70 px-3 py-2 text-[11px] font-bold text-[#526c56]" data-testid="link-golden-return-later">Later verder</Link></div>
        </aside>
        <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#dce2e0] pt-5 text-xs text-[#74818b]"><Link href="/" className="font-semibold text-[#526b79] underline underline-offset-4" data-testid="link-profile-public-site">Terug naar gepubliceerde Catch-kandidaten</Link><span>Geen live aanbodfeed · ontbrekende gegevens blijven onbekend.</span></footer>
      </div>
    </main>
  );
}

function GoldenCatchCard({ entry }: { entry: RankedGoldenCatch<HomepageCatch> }) {
  const { candidate, match } = entry;
  const citedFeatures = Object.entries(candidate.featureEvidence ?? {}).filter(([, evidence]) =>
    evidence.value.trim() && evidence.citationExcerpt.trim() && evidence.sourceUrl.startsWith("https://"),
  );
  return <article className="rounded-xl border border-[#d5e1d8] bg-[#fbfcfa] p-4" data-testid={`card-golden-match-${candidate.id}`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h3 className="display text-lg font-bold text-[#24384a]">{candidate.title || "Titel onbekend"}</h3><p className="mt-1 text-xs font-semibold text-[#667c6d]">{candidate.location || "Locatie onbekend"} · {candidate.propertyType ?? "Type onbekend"} · {candidate.searchRing ? `${ringLabels[candidate.searchRing]}${candidate.searchRing === "ring3" && candidate.ring3Region ? ` · ${candidate.ring3Region}` : ""}` : "Zoekring onbekend"} · {candidate.publishedAt ? new Intl.DateTimeFormat("nl-NL", { dateStyle: "medium" }).format(new Date(candidate.publishedAt)) : "publicatiedatum onbekend"}</p></div>
      <div className="rounded-lg border border-[#d3dfd5] bg-white px-3 py-1.5 text-right"><span className="mono text-xl font-bold text-[#34765d]">{match.score ?? "—"}</span><span className="text-[10px] text-[#718276]"> / 100</span><p className="text-[9px] text-[#718276]">{match.earnedPoints}/{match.possiblePoints} punten</p></div>
    </div>
    <p className="mt-3 text-sm leading-6 text-[#53695a]">{candidate.summary || "Omschrijving onbekend."}</p>
    {citedFeatures.length > 0 && <details className="mt-3 rounded-lg border border-[#d6e1d9] bg-[#f8faf7] p-3" data-testid={`details-golden-feature-evidence-${candidate.id}`}>
      <summary className="cursor-pointer text-xs font-bold">Broncitaten bij kenmerken · {citedFeatures.length}</summary>
      <div className="mt-2 space-y-2">{citedFeatures.map(([key, evidence]) => <div key={key} className="border-t border-[#e5ebe6] pt-2" data-testid={`golden-feature-evidence-${candidate.id}-${key}`}>
        <p className="text-[10px] font-bold">{key.replaceAll("_", " ")} · {evidence.value}</p>
        <blockquote className="mt-1 border-l-2 border-[#a8b8a5] pl-2 text-[10px] leading-4 text-[#708078]">{evidence.citationExcerpt}</blockquote>
        <a href={evidence.sourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex text-[10px] font-semibold underline">Bron openen</a>
      </div>)}</div>
    </details>}
    <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-semibold text-[#667c6d]">
      {candidate.ownerEntered && <span className="rounded-full bg-[#edf3ee] px-2.5 py-1">Eigenaar ingevoerd</span>}
      {citedFeatures.map(([key, evidence]) => <span key={key} className="rounded-full bg-[#edf3ee] px-2.5 py-1" data-testid={`badge-golden-feature-${candidate.id}-${key}`}>{key.replaceAll("_", " ")}: {evidence.value}</span>)}
      {candidate.sourceLabel?.trim() && candidate.sourceUrl?.trim() ? <a href={candidate.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-[#edf3ee] px-2.5 py-1 underline underline-offset-2" data-testid={`link-golden-source-${candidate.id}`}>Bron: {candidate.sourceLabel} · niet gecontroleerd <ArrowUpRight size={11} /></a> : <span className="rounded-full bg-[#edf3ee] px-2.5 py-1">Geen bronverwijzing opgegeven</span>}
      <span className="rounded-full bg-[#edf3ee] px-2.5 py-1">{candidate.permitStatus == null ? "Vergunning onbekend / niet gecontroleerd" : `Vergunningstatus ${candidate.permitStatus} · ingevoerd`}</span>
    </div>
    <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
      <Fact label="Vraagprijs" value={candidate.askingPrice == null ? "Onbekend" : euro.format(candidate.askingPrice)} />
      <Fact label="Aanbodtype" value={candidate.offeringType ?? "Onbekend"} />
      <Fact label="Bruto BAR" value={candidate.grossYieldPercent == null ? "Onbekend" : `${candidate.grossYieldPercent.toLocaleString("nl-NL")}%`} />
      <Fact label="Oppervlakte" value={candidate.floorAreaSqm == null ? "Onbekend" : `${candidate.floorAreaSqm} m²`} />
      <Fact label="Eenheden" value={candidate.unitCount == null ? "Onbekend" : String(candidate.unitCount)} />
      <Fact label="Energielabel" value={candidate.energyLabel || "Onbekend"} />
      <Fact label="Eigen gebruik" value={candidate.ownerUseAreaSqm == null ? "Onbekend" : `${candidate.ownerUseAreaSqm} m²`} />
      <Fact label="Maandhuur" value={candidate.monthlyRent == null ? "Onbekend" : euro.format(candidate.monthlyRent)} />
      <Fact label="WWS-punten" value={candidate.wwsPoints == null ? "Onbekend · niet gevalideerd" : `${candidate.wwsPoints} · handmatig ingevoerd`} />
      <Fact label="Renovatiekosten" value={candidate.renovationCost == null ? "Onbekend" : euro.format(candidate.renovationCost)} />
      <Fact label="Monument" value={candidate.monumentStatus == null ? "Onbekend" : candidate.monumentStatus === "yes" ? "Ja · ingevoerd" : "Nee · ingevoerd"} />
      <Fact label="Leegstand" value={candidate.vacancyStatus == null ? "Onbekend" : candidate.vacancyStatus === "yes" ? "Ja · ingevoerd" : "Nee · ingevoerd"} />
      <Fact label="Beschikbaarheid" value={candidate.availabilityTiming ?? "Onbekend"} />
    </div>
    <details className="mt-3 rounded-lg border border-[#d6e1d9] bg-[#f8faf7] p-3" open>
      <summary className="cursor-pointer text-xs font-bold">Scorekaart: {match.earnedPoints} van {match.possiblePoints} mogelijke punten</summary>
      <ul className="mt-2 space-y-2">{match.criteria.map((criterion) => <li key={criterion.key} className="flex items-start justify-between gap-3 border-t border-[#e5ebe6] pt-2 text-[10px]" data-testid={`criterion-${candidate.id}-${criterion.key}`}>
        <span><strong>{criterion.label}</strong><span className="block mt-0.5 leading-4 text-[#708078]">{criterion.detail}</span></span>
        <span className={`shrink-0 rounded-full px-2 py-1 font-bold ${criterion.status === "match" ? "bg-[#dcebe0] text-[#34765d]" : criterion.status === "mismatch" ? "bg-[#f5e5dc] text-[#8a6047]" : "bg-[#e8ece9] text-[#68766e]"}`}>{criterion.status === "data_available" ? "Invoer · 0 punten" : statusCopy[criterion.status]}</span>
      </li>)}</ul>
      <p className="mt-3 text-[10px] leading-4 text-[#748078]">Indicatieve vergelijking; geen taxatie, vergunningsoordeel, rendementsadvies of due diligence. Onbekend telt niet positief mee.</p>
    </details>
  </article>;
}

function CriterionFilter({
  label,
  value,
  onChange,
  testId,
  className,
}: {
  label: string;
  value: GoldenCriterionFilter;
  onChange: (next: GoldenCriterionFilter) => void;
  testId: string;
  className: string;
}) {
  return <label className="text-xs font-semibold text-[#617568]">{label}<select value={value} onChange={(event) => onChange(event.target.value as GoldenCriterionFilter)} className={className} data-testid={`select-${testId}`}>
    <option value="all">Alle statussen</option>
    <option value="match">Match</option>
    <option value="mismatch">Afwijking</option>
    <option value="unknown">Onbekend / review</option>
    <option value="not_configured">Niet ingesteld</option>
  </select></label>;
}

function Fact({ label, value }: { label: string; value: string }) {
  return <p className="rounded-lg border border-[#d6e1d9] bg-white px-3 py-2" data-testid={`fact-${label.toLowerCase().replaceAll(" ", "-")}`}><span className="text-[#738078]">{label}</span><br /><strong className="text-[#33483b]">{value}</strong></p>;
}
