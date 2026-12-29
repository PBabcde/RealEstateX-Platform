import { useMemo, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  type CatchFeatureEvidenceMap,
  type CatchScannerCandidateInput,
  type CatchScannerSource,
  type CatchScannerTargetId,
  getGetAdminCatchScannerQueryKey,
  getListCatchConnectorEngineRunsQueryKey,
  getListAdminHomepageCatchItemsQueryKey,
  getListHomepageCatchArchiveQueryKey,
  getListHomepageCatchesQueryKey,
  useCreateCatchDraftFromScannerCandidate,
  useCreateCatchScannerCandidate,
  useCreateCatchScannerSource,
  useGetAdminCatchScanner,
  useListCatchConnectorEngineRuns,
  useRunCatchConnectorEngine,
  useRunCatchScanner,
  useReviewDailyCatchCandidate,
  useUpdateCatchScannerSettings,
  useUpdateCatchScannerSource,
} from "@workspace/api-client-react";
import { ArrowUpRight, Check, CircleAlert, CircleHelp, Link2, Plus, Radar, ShieldCheck } from "lucide-react";
import {
  getCatchScannerSourceOptions,
  getCatchScannerSourceSelection,
  getCatchScannerSourceTargets,
} from "../lib/catch-scanner-source-selection";

const panel = "rounded-2xl border border-border bg-card p-5 sm:p-7";
const field = "mt-1 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm";
const activeTargets: { id: CatchScannerTargetId; label: string }[] = [
  { id: "own", label: "Eigen bezit" },
  { id: "ring1", label: "Ring 1 · Gorinchem e.o." },
  { id: "ring2", label: "Ring 2 · Het Gooi" },
  { id: "ring3-vlaanderen", label: "Ring 3 · Vlaanderen" },
  { id: "ring3-spain", label: "Ring 3 · Spanje" },
];
const developmentTargets: { id: CatchScannerTargetId; label: string }[] = [
  { id: "ring3-portugal", label: "Ring 3 · Portugal" },
  { id: "ring3-panama", label: "Ring 3 · Panama" },
];
const featureKeys = [
  ["waterfront", "Aan het water"],
  ["historic", "Historisch karakter"],
  ["a1_location", "A1-locatie"],
  ["location_quality", "Centrum of sterke locatie"],
  ["view", "Uitzicht"],
  ["transformation", "Transformatie"],
  ["transformation_cost", "Splitsen zonder grote verbouwing"],
  ["asking_price", "Vraagprijs"],
  ["energy_label", "Energielabel"],
  ["build_year", "Bouwjaar"],
  ["vacancy", "Leegstand"],
  ["owner_use_and_remainder", "Eigen gebruik / resterende ruimte"],
  ["owner_area", "Eigen woongedeelte minimaal 100 m²"],
  ["unit_plan", "Circa drie appartementen van 50 m²"],
  ["ring_region", "Ring / regio"],
  ["permit_renovation", "Vergunningbereidheid verbouwen"],
  ["apartment_rental_sale", "Appartementen verhuurbaar/verkoopbaar"],
  ["parking", "Parkeergelegenheid"],
  ["parking_norm", "Parkeernorm gehaald"],
  ["floor_area", "Woonoppervlakte"],
  ["use_restrictions", "Gebruiksbeperkingen / gemeentelijke regels"],
  ["subsidies_energy", "Subsidie en verduurzaming"],
  ["renovation_options", "Verbouwmogelijkheden"],
  ["rental_market", "Huurvraag en verkoopprijs per m²"],
  ["risk_assessment", "Fundering-, monument- en VvE-risico"],
  ["exit_timeline", "Exit binnen 12 maanden"],
] as const;

function isHttps(value: string) {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}

function sameHttpsHost(value: string, allowed: string | null | undefined) {
  if (!isHttps(value) || !allowed || !isHttps(allowed)) return false;
  return new URL(value.trim()).hostname.toLowerCase() === new URL(allowed.trim()).hostname.toLowerCase();
}

function formatDate(value: string | null | undefined) {
  if (!value || Number.isNaN(Date.parse(value))) return "Nog niet uitgevoerd";
  return new Intl.DateTimeFormat("nl-NL", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function stateLabel(state: string) {
  const labels: Record<string, string> = {
    not_linked: "Niet gekoppeld",
    permission_needed: "Toestemming nodig",
    permission_requested: "Toestemming aangevraagd",
    connector_ready: "Open-dataadapter klaar",
    connector_unavailable: "Connector niet beschikbaar",
    in_development: "In ontwikkeling",
    empty: "Geen resultaten",
    failed: "Mislukt",
    skipped: "Overgeslagen",
    ready: "Toestemming en configuratie aanwezig",
    credential_missing: "Credential ontbreekt",
    misconfigured: "Configuratie ontbreekt of is ongeldig",
    disabled: "Veilig uitgeschakeld",
    completed: "Verwerkt",
    partial: "Gedeeltelijk verwerkt",
  };
  return labels[state] ?? state;
}

function targetLabel(id: CatchScannerTargetId) {
  return [...activeTargets, ...developmentTargets].find((item) => item.id === id)?.label ?? id;
}

function EvidenceForm({ sourceUrl, onChange }: {
  sourceUrl: string;
  onChange: (value: CatchFeatureEvidenceMap) => void;
}) {
  const [rows, setRows] = useState<Record<string, { value: string; citationExcerpt: string }>>({});
  function update(key: string, part: "value" | "citationExcerpt", value: string) {
    const next = { ...rows, [key]: { value: rows[key]?.value ?? "", citationExcerpt: rows[key]?.citationExcerpt ?? "", [part]: value } };
    setRows(next);
    const evidence = Object.fromEntries(Object.entries(next)
      .filter(([, item]) => item.value.trim() || item.citationExcerpt.trim())
      .map(([feature, item]) => [feature, { value: item.value.trim(), sourceUrl: sourceUrl.trim(), citationExcerpt: item.citationExcerpt.trim() }]));
    onChange(evidence);
  }
  return <fieldset className="sm:col-span-2 rounded-xl border border-border p-4">
    <legend className="px-1 text-xs font-bold">Onderbouwde kenmerken <span className="font-normal text-muted-foreground">· optioneel, maar ieder ingevuld kenmerk vereist broncitaat</span></legend>
    <p className="mb-3 text-[11px] leading-5 text-muted-foreground">Gebruik voor elk kenmerk dezelfde HTTPS-bron als hierboven. Onbekend laten is beter dan invullen zonder bewijs.</p>
    <div className="space-y-3">
      {featureKeys.map(([key, label]) => <div key={key} className="grid gap-2 border-t border-border/70 pt-3 md:grid-cols-[150px_1fr_1.4fr]">
        <label className="text-[11px] font-semibold">{label}<input value={rows[key]?.value ?? ""} onChange={(event) => update(key, "value", event.target.value)} className={field} maxLength={300} placeholder="Onbekend laten" data-testid={`input-evidence-value-${key}`} /></label>
        <label className="text-[11px] font-semibold md:col-span-2">Citaat uit de bron<textarea value={rows[key]?.citationExcerpt ?? ""} onChange={(event) => update(key, "citationExcerpt", event.target.value)} className={field} rows={2} maxLength={1000} placeholder="Plak de relevante tekst uit dezelfde bron" data-testid={`textarea-evidence-citation-${key}`} /></label>
      </div>)}
    </div>
  </fieldset>;
}

export function CatchScannerWorkspace() {
  const queryClient = useQueryClient();
  const dashboard = useGetAdminCatchScanner({ query: { retry: false, queryKey: getGetAdminCatchScannerQueryKey() } });
  const connectorRuns = useListCatchConnectorEngineRuns({ query: { retry: false, queryKey: getListCatchConnectorEngineRunsQueryKey() } });
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getGetAdminCatchScannerQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getListCatchConnectorEngineRunsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getListAdminHomepageCatchItemsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getListHomepageCatchesQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getListHomepageCatchArchiveQueryKey() }),
    ]);
  };
  const updateSettings = useUpdateCatchScannerSettings({ mutation: { onSuccess: refresh } });
  const createSource = useCreateCatchScannerSource({ mutation: { onSuccess: refresh } });
  const updateSource = useUpdateCatchScannerSource({ mutation: { onSuccess: refresh } });
  const runScanner = useRunCatchScanner({ mutation: { onSuccess: refresh } });
  const runConnectorEngine = useRunCatchConnectorEngine({ mutation: { onSuccess: refresh } });
  const createCandidate = useCreateCatchScannerCandidate({ mutation: { onSuccess: refresh } });
  const convertCandidate = useCreateCatchDraftFromScannerCandidate({ mutation: { onSuccess: refresh } });
  const reviewDailyCatch = useReviewDailyCatchCandidate({ mutation: { onSuccess: refresh } });
  const [sourceName, setSourceName] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceType, setSourceType] = useState<"rss" | "api" | "open_data" | "manual">("manual");
  const [connectorKind, setConnectorKind] = useState<"manual" | "rss" | "json_api" | "realworks_json">("manual");
  const [sourceCredentialEnvName, setSourceCredentialEnvName] = useState("");
  const [sourcePermissionEvidenceUrl, setSourcePermissionEvidenceUrl] = useState("");
  const [sourceLicenseTermsUrl, setSourceLicenseTermsUrl] = useState("");
  const [sourcePhotoRightsStatus, setSourcePhotoRightsStatus] = useState<"yes" | "no" | "unknown">("unknown");
  const [permissionEvidenceBySource, setPermissionEvidenceBySource] = useState<Record<string, string>>({});
  const [sourcePermission, setSourcePermission] = useState<CatchScannerSource["permissionStatus"]>("needs_permission");
  const [licenseTermsBySource, setLicenseTermsBySource] = useState<Record<string, string>>({});
  const [photoRightsBySource, setPhotoRightsBySource] = useState<Record<string, "yes" | "no" | "unknown">>({});
  const [sourceTargets, setSourceTargets] = useState<CatchScannerTargetId[]>([]);
  const [sourceError, setSourceError] = useState("");
  const [candidateError, setCandidateError] = useState("");
  const [candidateNotice, setCandidateNotice] = useState("");
  const [candidateTarget, setCandidateTarget] = useState<CatchScannerTargetId>("ring1");
  const [candidateSourceId, setCandidateSourceId] = useState("");
  const [candidateTitle, setCandidateTitle] = useState("");
  const [candidateUrl, setCandidateUrl] = useState("");
  const [candidateExcerpt, setCandidateExcerpt] = useState("");
  const [candidateAddress, setCandidateAddress] = useState("");
  const [candidateLocation, setCandidateLocation] = useState("");
  const [candidatePrice, setCandidatePrice] = useState("");
  const [evidence, setEvidence] = useState<CatchFeatureEvidenceMap>({});
  const [localError, setLocalError] = useState("");
  const [connectorNotice, setConnectorNotice] = useState("");
  const [connectorError, setConnectorError] = useState("");
  const [reviewNotice, setReviewNotice] = useState("");
  const [reviewError, setReviewError] = useState("");
  const targets = dashboard.data?.targets ?? [];
  const sources = dashboard.data?.sources ?? [];
  const candidates = useMemo(() => {
    const all = [...(dashboard.data?.dailyCandidates ?? []), ...(dashboard.data?.archiveCandidates ?? [])];
    return [...new Map(all.map((candidate) => [candidate.id, candidate])).values()];
  }, [dashboard.data?.dailyCandidates, dashboard.data?.archiveCandidates]);
  const enabledIds = useMemo(() => dashboard.data?.settings.enabledTargetIds ?? [], [dashboard.data?.settings.enabledTargetIds]);
  const sourceForCandidate = sources.find((source) => source.id === candidateSourceId);
  const sourceEligibleTargets = getCatchScannerSourceTargets(sourceForCandidate, activeTargets)
    .map((target) => target.id);
  const sourceOptions = getCatchScannerSourceOptions(sources);

  function toggleTarget(id: CatchScannerTargetId) {
    const next = enabledIds.includes(id) ? enabledIds.filter((item) => item !== id) : [...enabledIds, id];
    updateSettings.mutate({ data: { enabledTargetIds: next.filter((item) => activeTargets.some((target) => target.id === item)), dailyTargetCount: dashboard.data?.settings.dailyTargetCount ?? 1 } });
  }
  function toggleSourceTarget(id: CatchScannerTargetId) {
    setSourceTargets((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }
  function selectCandidateSource(id: string) {
    const selection = getCatchScannerSourceSelection(id, sources, activeTargets);
    const source = sources.find((item) => item.id === selection.sourceId);
    setCandidateSourceId(selection.sourceId);
    setCandidateUrl("");
    if (selection.targetId) setCandidateTarget(selection.targetId);
    setEvidence({});
  }
  async function submitSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSourceError("");
    if (!isHttps(sourceUrl)) { setSourceError("Voer een geldige HTTPS-URL in."); return; }
    if (!sourceTargets.length) { setSourceError("Kies minimaal één actief doelgebied."); return; }
    if (connectorKind !== "manual" && sourcePermission === "owner_confirmed" && !isHttps(sourcePermissionEvidenceUrl)) {
      setSourceError("Voeg een HTTPS-link naar het gecontroleerde toestemmingsbewijs toe.");
      return;
    }
    if (sourceLicenseTermsUrl.trim() && !isHttps(sourceLicenseTermsUrl)) {
      setSourceError("Licentie- en voorwaardenlinks moeten HTTPS gebruiken.");
      return;
    }
    if (sourceType === "api" && !/^[A-Z_][A-Z0-9_]{0,127}$/u.test(sourceCredentialEnvName.trim())) {
      setSourceError("Vul alleen de naam van de credential-omgevingsvariabele in, nooit de waarde.");
      return;
    }
    try {
      const created = await createSource.mutateAsync({ data: {
        name: sourceName.trim(),
        url: sourceUrl.trim(),
        sourceType,
        connectorKind,
        credentialEnvName: sourceType === "api" ? sourceCredentialEnvName.trim() : null,
        permissionEvidenceUrl: sourcePermissionEvidenceUrl.trim() || null,
        licenseTermsUrl: sourceLicenseTermsUrl.trim() || null,
        photoRightsStatus: sourcePhotoRightsStatus,
        permissionStatus: sourcePermission,
        targetIds: sourceTargets,
      } });
      setCandidateSourceId(created.id);
      const firstEligibleTarget = created.targetIds.find((targetId) => activeTargets.some((target) => target.id === targetId));
      if (firstEligibleTarget) setCandidateTarget(firstEligibleTarget);
      setCandidateUrl("");
      setSourceName(""); setSourceUrl(""); setSourceTargets([]);
      setSourcePermissionEvidenceUrl(""); setSourceCredentialEnvName("");
      setSourceLicenseTermsUrl(""); setSourcePhotoRightsStatus("unknown"); setSourcePermission("needs_permission");
    } catch { setSourceError("Bron kon niet worden opgeslagen. Controleer de gegevens en probeer opnieuw."); }
  }
  async function submitCandidate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCandidateError(""); setCandidateNotice(""); setLocalError("");
    if (!sourceForCandidate) { setCandidateError("Kies een bestaande bron."); return; }
    if (!sourceEligibleTargets.includes(candidateTarget)) { setCandidateError("Kies een actief doelgebied dat aan deze bron is gekoppeld."); return; }
    if (!sameHttpsHost(candidateUrl, sourceForCandidate.url)) { setCandidateError("De kandidaatlink moet bij dezelfde HTTPS-bronhost horen."); return; }
    if (candidateExcerpt.trim().length < 20) { setCandidateError("Het broncitaat moet ten minste 20 tekens bevatten."); return; }
    const incomplete = Object.entries(evidence).find(([, item]) =>
      !item.value.trim() || !item.citationExcerpt.trim() || item.citationExcerpt.trim().length < 20 ||
      item.sourceUrl.trim() !== candidateUrl.trim() || !isHttps(item.sourceUrl),
    );
    if (incomplete) { setCandidateError("Elk ingevuld kenmerk vereist een waarde, een citaat van minstens 20 tekens en dezelfde HTTPS-bron."); return; }
    const price = candidatePrice.trim() ? Number(candidatePrice) : null;
    if (price != null && (!Number.isFinite(price) || price < 0)) { setCandidateError("Vraagprijs moet een niet-negatief getal zijn."); return; }
    const data: CatchScannerCandidateInput = {
      targetId: candidateTarget,
      sourceId: sourceForCandidate.id,
      title: candidateTitle.trim(),
      sourceUrl: candidateUrl.trim(),
      citationExcerpt: candidateExcerpt.trim(),
      address: candidateAddress.trim() || null,
      location: candidateLocation.trim() || null,
      askingPrice: price,
      featureEvidence: evidence,
    };
    try {
      const candidate = await createCandidate.mutateAsync({ data });
      setCandidateNotice(`Concept vastgelegd voor ${candidate.dayKey}. Er is niets gepubliceerd.`);
      setCandidateTitle(""); setCandidateExcerpt(""); setCandidateAddress(""); setCandidateLocation(""); setCandidatePrice(""); setEvidence({});
      setCandidateTarget(candidate.targetId);
    } catch { setCandidateError("Concept kon niet worden opgeslagen. Controleer bron en citaten."); }
  }
  async function convert(id: string) {
    setCandidateError(""); setCandidateNotice("");
    try {
      await convertCandidate.mutateAsync({ id });
      setCandidateNotice("Omgezet naar een ongepubliceerd Catch-concept. Publiceren blijft een aparte PIN-beveiligde actie.");
    } catch { setCandidateError("Omzetten is niet gelukt. Het concept is niet gepubliceerd."); }
  }
  async function updatePermission(source: CatchScannerSource, permissionStatus: CatchScannerSource["permissionStatus"]) {
    const evidenceUrl = permissionEvidenceBySource[source.id]?.trim() || source.permissionEvidenceUrl || "";
    if (permissionStatus === "owner_confirmed" && source.connectorKind !== "manual" && !isHttps(evidenceUrl)) {
      setLocalError("Vul eerst een geldige HTTPS-link naar het toestemmingsbewijs in.");
      return;
    }
    setLocalError("");
    try {
      await updateSource.mutateAsync({
        id: source.id,
        data: {
          permissionStatus,
          ...(permissionStatus === "owner_confirmed" ? { permissionEvidenceUrl: evidenceUrl } : {}),
        },
      });
      setConnectorNotice("Toestemmingsstatus opgeslagen; dit bewijst nog niet dat de connector werkt.");
    } catch { setLocalError("Toestemmingsstatus kon niet worden bijgewerkt."); }
  }
  async function saveSourceRights(source: CatchScannerSource) {
    setLocalError("");
    try {
      const licenseTermsUrl = licenseTermsBySource[source.id] ?? source.licenseTermsUrl ?? "";
      if (licenseTermsUrl && !isHttps(licenseTermsUrl)) {
        setLocalError("Licentie- en voorwaardenlinks moeten HTTPS gebruiken.");
        return;
      }
      await updateSource.mutateAsync({
        id: source.id,
        data: {
          licenseTermsUrl: licenseTermsUrl || null,
          photoRightsStatus: photoRightsBySource[source.id] ?? source.photoRightsStatus,
        },
      });
      setConnectorNotice("Licentie- en fotorechtenstatus opgeslagen.");
    } catch {
      setLocalError("Bronrechten konden niet worden opgeslagen.");
    }
  }
  async function reviewCandidate(decision: "approve" | "reject" | "skip") {
    const candidate = dashboard.data?.dailyTopCatch;
    if (!candidate) return;
    setReviewNotice("");
    setReviewError("");
    try {
      await reviewDailyCatch.mutateAsync({ id: candidate.id, data: { decision } });
      setReviewNotice(decision === "approve"
        ? "Catch gepubliceerd en score-uitleg aan de Newsfeed toegevoegd."
        : decision === "reject"
          ? "Catch afgewezen; er is niets gepubliceerd."
          : "Catch overgeslagen; er is niets gepubliceerd.");
    } catch {
      setReviewError("De keuze is niet opgeslagen. De Catch bleef ongewijzigd.");
    }
  }
  async function run() {
    setLocalError("");
    try { await runScanner.mutateAsync(); }
    catch { setLocalError("De scanrun kon niet worden geregistreerd. Er is geen bron opgehaald."); }
  }
  async function runConnector() {
    setConnectorError("");
    setConnectorNotice("");
    try {
      const result = await runConnectorEngine.mutateAsync();
      setConnectorNotice(result.safeSummary);
    } catch {
      setConnectorError("Bronverwerking mislukt. Catches zijn niet gepubliceerd; controleer de bronstatus en probeer opnieuw.");
    }
  }

  return <section className="space-y-5" aria-labelledby="scanner-workspace-title" data-testid="section-catch-scanner-workspace">
    <div className={`${panel} overflow-hidden`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <p className="mono text-[10px] uppercase tracking-[.17em] text-[#758679]">Eigenaar · bronstatus en dagselectie</p>
          <h2 id="scanner-workspace-title" className="display mt-2 text-2xl font-bold tracking-[-.04em]">Scanner-werkplek</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Doelstatus en connectorverwerking zijn gescheiden. Alleen geregistreerde bronnen met vastgelegd toestemmingsbewijs worden opgehaald; elk object blijft een privéconcept tot Eli het afzonderlijk publiceert.</p>
        </div>
        <button type="button" onClick={() => void run()} disabled={runScanner.isPending || dashboard.isLoading} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 text-xs font-bold disabled:opacity-60" data-testid="button-run-catch-scanner"><Radar size={15} />{runScanner.isPending ? "Status registreren…" : "Doelstatus bijwerken"}</button>
      </div>
      {(localError || runScanner.isError) && <p className="mt-4 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive" role="alert" data-testid="error-scanner-action">{localError || "De actie kon niet worden voltooid."}</p>}
      {runScanner.isSuccess && <div className="mt-4 rounded-xl border border-[#d7e2d8] bg-[#f0f5ef] p-3 text-xs text-[#526c56]" role="status" data-testid="status-scanner-run"><p>Doelstatus bijgewerkt. Deze actie haalt zelf geen webpagina's op.</p>{runScanner.data?.length ? <ul className="mt-2 space-y-1">{runScanner.data.map((item) => <li key={item.id} data-testid={`status-scanner-run-target-${item.id}`}><strong>{item.label}</strong> · {stateLabel(item.state)} — {item.explanation}</li>)}</ul> : <p className="mt-2">Geen doelresultaten teruggegeven.</p>}</div>}
      {dashboard.isLoading ? <div className="mt-5 grid gap-3 md:grid-cols-2"><div className="skeleton h-24 rounded-xl" /><div className="skeleton h-24 rounded-xl" /></div>
        : dashboard.isError ? <div className="mt-5 rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive" role="alert" data-testid="error-scanner-dashboard">Scannergegevens konden niet worden geladen. <button type="button" onClick={() => void dashboard.refetch()} className="ml-1 font-bold underline" data-testid="button-retry-scanner-dashboard">Opnieuw proberen</button></div>
          : <div className="mt-5">
            <div className="flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-sm font-bold">Doelstatus</h3><p className="mt-1 text-[11px] text-muted-foreground">Status uit de backend; leeg of niet gekoppeld betekent niet dat er aanbod is gecontroleerd.</p></div><span className="mono text-[10px] text-muted-foreground" data-testid="text-scanner-day">{dashboard.data?.dayKey ?? "Dag onbekend"} · dagdoelen {dashboard.data?.dailyTargetIds.length ?? 0}</span></div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {activeTargets.map((target) => {
                const status = targets.find((item) => item.id === target.id);
                const checked = enabledIds.includes(target.id);
                return <article key={target.id} className="rounded-xl border border-border bg-background p-3" data-testid={`card-scanner-target-${target.id}`}>
                  <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold">{target.label}</p><p className="mt-1 text-[10px] text-muted-foreground">{stateLabel(status?.state ?? "not_linked")} · {status?.sourceCount ?? 0} bronnen · {status?.resultCount ?? 0} resultaten</p></div><label className="inline-flex cursor-pointer items-center gap-2 text-[10px] font-semibold"><input type="checkbox" checked={checked} disabled={updateSettings.isPending} onChange={() => toggleTarget(target.id)} className="accent-[#51755d]" data-testid={`checkbox-active-target-${target.id}`} />Actief doel</label></div>
                  <p className="mt-2 text-[10px] leading-4 text-muted-foreground">{status?.explanation ?? "Nog geen statusinformatie ontvangen."}</p>
                </article>;
              })}
              {developmentTargets.map((target) => <article key={target.id} className="rounded-xl border border-dashed border-[#d7c7ad] bg-[#f7f3e9] p-3" data-testid={`card-scanner-target-${target.id}`}><p className="text-xs font-bold">{target.label}</p><p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-[#8d704a]">In ontwikkeling · geen actief scandoel</p></article>)}
            </div>
            <label className="mt-4 block max-w-xs text-xs font-semibold">Dagelijkse doelomvang
              <select value={dashboard.data?.settings.dailyTargetCount ?? 1} onChange={(event) => updateSettings.mutate({ data: { enabledTargetIds: enabledIds, dailyTargetCount: Number(event.target.value) } })} className={field} disabled={updateSettings.isPending} data-testid="select-daily-target-count">{[1,2,3,4,5,6,7].map((count) => <option key={count} value={count}>{count} doel{count > 1 ? "en" : ""}</option>)}</select>
            </label>
            {updateSettings.isError && <p className="mt-2 text-xs text-destructive" role="alert" data-testid="error-scanner-settings">Instellingen konden niet worden opgeslagen.</p>}
          </div>}
    </div>

    <div className={panel} data-testid="section-connector-engine">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <h3 className="display text-xl font-bold">Toegestane bronverwerking</h3>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">De API biedt een idempotente dagrun. Er draait geen ingebouwde process-timer: configureer een externe nachtelijke cron-aanroep of start de run hier vanuit deze PIN-beveiligde werkplek. Alleen toegestane RSS of het genormaliseerde JSON-contract wordt gelezen; geplakte links worden nooit opgehaald.</p>
        </div>
        <button type="button" onClick={() => void runConnector()} disabled={runConnectorEngine.isPending || dashboard.isLoading} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-60" data-testid="button-run-connector-engine"><Radar size={15} />{runConnectorEngine.isPending ? "Bronnen verwerken…" : "Toegestane bronnen verwerken"}</button>
      </div>
      {dashboard.data?.scheduler && <div className="mt-3 rounded-xl border border-border bg-background p-3 text-[11px]" data-testid="connector-scheduler-status">
        <p><strong>Externe nachtplanning:</strong> {stateLabel(dashboard.data.scheduler.state)} · {dashboard.data.scheduler.configuredTime} {dashboard.data.scheduler.timeZone} · cron-token {dashboard.data.scheduler.tokenConfigured ? "ingesteld" : "ontbreekt"}</p>
        <p className="mt-1 text-muted-foreground">{dashboard.data.scheduler.reason}</p>
      </div>}
      {connectorError && <p className="mt-3 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive" role="alert" data-testid="error-connector-engine">{connectorError}</p>}
      {connectorNotice && <p className="mt-3 rounded-xl border border-[#d7e2d8] bg-[#f0f5ef] p-3 text-xs text-[#526c56]" role="status" data-testid="status-connector-engine">{connectorNotice}</p>}
      {runConnectorEngine.data && <div className="mt-3 rounded-xl border border-border p-3 text-xs" data-testid="connector-engine-result">
        <p><strong>{stateLabel(runConnectorEngine.data.status)}</strong> · {runConnectorEngine.data.sourceCount} bronnen · {runConnectorEngine.data.candidateCount} concepten · {runConnectorEngine.data.newsCount} nieuwsitems · {runConnectorEngine.data.failureCount} fouten</p>
        <p className="mt-1 text-muted-foreground">{runConnectorEngine.data.safeSummary}</p>
        {runConnectorEngine.data.sourceResults.map((result, index) => <p key={`${result.sourceId ?? "none"}-${index}`} className="mt-1 text-[10px] text-muted-foreground" data-testid={`connector-engine-source-result-${index}`}>{result.sourceId ?? "Bron niet beschikbaar"} · {stateLabel(result.status)} · {result.candidateCount} concepten · {result.newsCount} nieuwsitems{result.errorCategory ? ` · ${result.errorCategory}` : ""}</p>)}
      </div>}
      <div className="mt-4 border-t border-border pt-3">
        <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Laatste veilige runlog</p>
        {connectorRuns.isLoading ? <p className="mt-2 text-xs text-muted-foreground" role="status">Runhistorie laden…</p>
          : connectorRuns.isError ? <p className="mt-2 text-xs text-destructive" role="alert">Runhistorie niet beschikbaar.</p>
            : connectorRuns.data?.length ? <ul className="mt-2 space-y-2">{connectorRuns.data.slice(0, 5).map((run) => <li key={run.id} className="rounded-lg bg-background p-2 text-[10px]" data-testid={`connector-engine-history-${run.id}`}><strong>{stateLabel(run.status)}</strong> · {new Date(run.startedAt).toLocaleString("nl-NL")} · {run.candidateCount} concepten · {run.newsCount} nieuws · {run.failureCount} fouten<p className="mt-1 text-muted-foreground">{run.safeSummary}</p></li>)}</ul>
              : <p className="mt-2 text-xs text-muted-foreground" data-testid="empty-connector-engine-history">Nog geen connector-run geregistreerd.</p>}
      </div>
    </div>

    <div className={`${panel} border-[#b9d2c2]`} data-testid="section-daily-catch-approval">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="mono text-[9px] uppercase tracking-[.14em] text-[#758679]">Eli · PIN-goedkeuring</p>
          <h3 className="display mt-1 text-xl font-bold">Dagelijkse Top-Catch</h3>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">De engine zet maximaal één positieve, brongebonden kandidaat klaar. Niets wordt gepubliceerd zonder deze expliciete goedkeuring.</p>
        </div>
        {dashboard.data?.dailyTopCatch && <span className="rounded-full bg-[#f0f5ef] px-3 py-1.5 text-[10px] font-bold text-[#526c56]">Klaar voor beoordeling</span>}
      </div>
      {dashboard.data?.dailyTopCatch ? <article className="mt-4 rounded-xl border border-border bg-background p-4" data-testid={`daily-catch-candidate-${dashboard.data.dailyTopCatch.id}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h4 className="text-sm font-bold">{dashboard.data.dailyTopCatch.title}</h4><p className="mt-1 text-[11px] text-muted-foreground">{dashboard.data.dailyTopCatch.address || "Adres onbekend"} · {dashboard.data.dailyTopCatch.location || "Locatie onbekend"} · {dashboard.data.dailyTopCatch.askingPrice == null ? "Vraagprijs onbekend" : new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(dashboard.data.dailyTopCatch.askingPrice)}</p></div>
          <p className="mono text-xl font-bold" data-testid="daily-catch-score">{dashboard.data.dailyTopCatch.matchScore ?? "Onbekend"}/100</p>
        </div>
        <p className="mt-2 text-xs leading-5" data-testid="daily-catch-why">{dashboard.data.dailyTopCatch.selectionWhy}</p>
        {dashboard.data.dailyTopCatch.scoreCapReason && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[10px] leading-4 text-amber-900" data-testid="daily-catch-score-cap">{dashboard.data.dailyTopCatch.scoreCapReason}</p>}
        <p className="mt-2 text-[10px] text-muted-foreground">Bron: <a href={dashboard.data.dailyTopCatch.sourceUrl} target="_blank" rel="noreferrer" className="underline">{dashboard.data.dailyTopCatch.sourceName}</a> · scoreversie {dashboard.data.dailyTopCatch.scoreVersion}</p>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div><p className="text-[10px] font-bold uppercase tracking-wide">Criteria-uitleg</p><ul className="mt-1 space-y-1 text-[10px] text-muted-foreground">{dashboard.data.dailyTopCatch.scoreExplanation.map((criterion) => <li key={criterion.key}><strong className="text-foreground">{criterion.label}</strong> · {criterion.status === "match" ? `Voldaan ${criterion.points}/${criterion.weight}` : criterion.status === "mismatch" ? `Niet voldaan ${criterion.points}/${criterion.weight}` : `Onbekend ${criterion.points}/${criterion.weight}`} — {criterion.explanation}</li>)}</ul></div>
          <div><p className="text-[10px] font-bold uppercase tracking-wide">Risico’s, onbekenden en volgende stap</p><ul className="mt-1 space-y-1 text-[10px] text-muted-foreground">{dashboard.data.dailyTopCatch.riskNotes.map((note, index) => <li key={`${index}-${note}`}>{note}</li>)}</ul><p className="mt-2 text-[10px] leading-4 text-muted-foreground">{dashboard.data.dailyTopCatch.nextStep}</p></div>
        </div>
        <blockquote className="mt-3 border-l-2 border-[#81947c] pl-3 text-[11px] leading-5 text-muted-foreground">{dashboard.data.dailyTopCatch.citationExcerpt}</blockquote>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => void reviewCandidate("approve")} disabled={reviewDailyCatch.isPending} className="min-h-10 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-60" data-testid="button-approve-daily-catch">{reviewDailyCatch.isPending ? "Bezig…" : "Goedkeuren en publiceren"}</button>
          <button type="button" onClick={() => void reviewCandidate("reject")} disabled={reviewDailyCatch.isPending} className="min-h-10 rounded-xl border border-border px-4 text-xs font-bold disabled:opacity-60" data-testid="button-reject-daily-catch">Afwijzen</button>
          <button type="button" onClick={() => void reviewCandidate("skip")} disabled={reviewDailyCatch.isPending} className="min-h-10 rounded-xl border border-border px-4 text-xs font-bold disabled:opacity-60" data-testid="button-skip-daily-catch">Overslaan</button>
        </div>
      </article> : <p className="mt-4 rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground" data-testid="empty-daily-catch-approval">Geen positieve brongebonden kandidaat klaar voor vandaag. Er wordt niets verzonnen of automatisch gepubliceerd.</p>}
      {reviewNotice && <p className="mt-3 rounded-xl border border-[#d7e2d8] bg-[#f0f5ef] p-3 text-xs text-[#526c56]" role="status" data-testid="status-daily-catch-review">{reviewNotice}</p>}
      {reviewError && <p className="mt-3 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive" role="alert" data-testid="error-daily-catch-review">{reviewError}</p>}
    </div>

    <details className={panel} data-testid="details-advanced-scanner-sources">
      <summary className="cursor-pointer text-sm font-bold">Geavanceerd beheer · bronregister</summary>
      <div className="mt-4 grid gap-6 lg:grid-cols-[.85fr_1.15fr]">
      <div>
        <div className="flex items-center gap-2"><Link2 size={16} className="text-[#54735d]" /><h3 className="display text-xl font-bold">Bronnen</h3></div>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">Registreer alleen een bron waarvoor gebruik is toegestaan. RSS/API vereist een link naar het toestemmingbewijs; Realworks gebruikt uitsluitend een env-varnaam en nooit een geheime waarde in dit formulier.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {sources.length ? sources.map((source) => <article key={source.id} className="w-full rounded-xl border border-border bg-background p-3" data-testid={`card-scanner-source-${source.id}`}>
            <div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="text-xs font-bold">{source.name || "Naam onbekend"}</h4><a href={source.url || undefined} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 break-all text-[10px] text-[#42664e] underline" data-testid={`link-scanner-source-${source.id}`}>{source.url || "URL onbekend"} <ArrowUpRight size={10} /></a></div><span className="rounded-full bg-[#f2eee4] px-2 py-1 text-[9px] font-bold">{stateLabel(source.connectionStatus)}</span></div>
             <p className="mt-2 text-[10px] leading-4 text-muted-foreground">{source.sourceType} · {source.connectorKind} · {source.targetIds.map(targetLabel).join(", ") || "Geen doel"} · laatste run: {formatDate(source.lastRunAt)} · {source.lastRunStatus ? stateLabel(source.lastRunStatus) : "nog geen run"} · resultaten: {source.lastResultCount ?? "onbekend"}{source.lastErrorCategory ? ` · fout: ${source.lastErrorCategory}` : ""}</p>
              {source.permissionStatus === "open_public_data" ? <div className="mt-3 rounded-lg bg-[#f4f6ef] p-3 text-[10px] leading-4 text-muted-foreground">
                <p className="font-semibold text-foreground">Officiële open data · geen makelaars- of fotorechtenclaim</p>
                <p className="mt-1">De bron en hergebruikvoorwaarden zijn vooraf vastgelegd. Deze bron is alleen geschikt voor de aangesloten officiële nieuwsadapter.</p>
                <div className="mt-2 flex flex-wrap gap-3">{source.permissionEvidenceUrl && <a href={source.permissionEvidenceUrl} target="_blank" rel="noreferrer" className="underline">Bronstatus</a>}{source.licenseTermsUrl && <a href={source.licenseTermsUrl} target="_blank" rel="noreferrer" className="underline">Open-data-voorwaarden</a>}</div>
                <button type="button" disabled={updateSource.isPending} onClick={() => void updatePermission(source, "revoked")} className="mt-2 rounded-lg border border-[#d9bdb4] px-2.5 py-2 text-[10px] font-bold text-[#8c5146] disabled:opacity-60" data-testid={`button-revoke-source-permission-${source.id}`}>{updateSource.isPending ? "Opslaan…" : "Bron uitschakelen"}</button>
              </div> : <>
              <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
               <label className="text-[10px] font-semibold">Toestemmingsbewijs-link<input type="url" value={permissionEvidenceBySource[source.id] ?? source.permissionEvidenceUrl ?? ""} onChange={(event) => setPermissionEvidenceBySource((current) => ({ ...current, [source.id]: event.target.value }))} className={field} placeholder="https://" data-testid={`input-source-permission-evidence-${source.id}`} /></label>
                <div className="flex flex-wrap items-end gap-2"><button type="button" disabled={updateSource.isPending} onClick={() => void updatePermission(source, "permission_requested")} className="rounded-lg border border-border px-2.5 py-2 text-[10px] font-bold disabled:opacity-60" data-testid={`button-request-source-permission-${source.id}`}>Toestemming aangevraagd</button><button type="button" disabled={updateSource.isPending} onClick={() => void updatePermission(source, "owner_confirmed")} className="rounded-lg border border-border px-2.5 py-2 text-[10px] font-bold disabled:opacity-60" data-testid={`button-confirm-source-permission-${source.id}`}>{updateSource.isPending ? "Opslaan…" : "Toestemming bevestigen"}</button>{source.permissionStatus !== "revoked" && <button type="button" disabled={updateSource.isPending} onClick={() => void updatePermission(source, "revoked")} className="rounded-lg border border-[#d9bdb4] px-2.5 py-2 text-[10px] font-bold text-[#8c5146] disabled:opacity-60" data-testid={`button-revoke-source-permission-${source.id}`}>Intrekken</button>}</div>
             </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <label className="text-[10px] font-semibold">Licentie/voorwaarden HTTPS-link<input type="url" value={licenseTermsBySource[source.id] ?? source.licenseTermsUrl ?? ""} onChange={(event) => setLicenseTermsBySource((current) => ({ ...current, [source.id]: event.target.value }))} className={field} placeholder="https://" data-testid={`input-source-license-terms-${source.id}`} /></label>
                <label className="text-[10px] font-semibold">Fotorechten<select value={photoRightsBySource[source.id] ?? source.photoRightsStatus} onChange={(event) => setPhotoRightsBySource((current) => ({ ...current, [source.id]: event.target.value as "yes" | "no" | "unknown" }))} className={field} data-testid={`select-source-photo-rights-${source.id}`}><option value="unknown">Onbekend</option><option value="yes">Toegestaan</option><option value="no">Niet toegestaan</option></select></label>
                <button type="button" disabled={updateSource.isPending} onClick={() => void saveSourceRights(source)} className="self-end rounded-lg border border-border px-2.5 py-2 text-[10px] font-bold disabled:opacity-60" data-testid={`button-save-source-rights-${source.id}`}>{updateSource.isPending ? "Opslaan…" : "Rechten opslaan"}</button>
              </div>
              <p className="mt-2 text-[10px] text-muted-foreground">{source.permissionStatus === "owner_confirmed" ? "Eigenaar bevestigde toestemming" : source.permissionStatus === "permission_requested" ? "Toestemming aangevraagd; bron blijft inactief" : "Toestemming niet bevestigd"} · fotorechten: {source.photoRightsStatus} · {source.credentialConfigured ? "credential-variabele aanwezig" : source.sourceType === "api" ? "credential-variabele ontbreekt" : "geen credential nodig"}{source.permissionEvidenceUrl ? <> · <a href={source.permissionEvidenceUrl} target="_blank" rel="noreferrer" className="underline">toestemmingsbewijs openen</a></> : ""}{source.licenseTermsUrl ? <> · <a href={source.licenseTermsUrl} target="_blank" rel="noreferrer" className="underline">voorwaarden openen</a></> : ""}</p>
              </>}
          </article>) : <p className="w-full rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground" data-testid="empty-scanner-sources">Nog geen bronnen geregistreerd.</p>}
        </div>
      </div>
      <div className="rounded-xl border border-border bg-background p-4 sm:p-5">
        <h3 className="text-sm font-bold">Bron registreren</h3>
        <form onSubmit={(event) => void submitSource(event)} className="mt-3 grid gap-3 sm:grid-cols-2" data-testid="form-create-scanner-source">
          <label className="text-[11px] font-semibold">Naam<input required minLength={2} maxLength={160} value={sourceName} onChange={(event) => setSourceName(event.target.value)} className={field} data-testid="input-scanner-source-name" /></label>
          <label className="text-[11px] font-semibold">HTTPS-URL<input required type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://" className={field} data-testid="input-scanner-source-url" /></label>
          <label className="text-[11px] font-semibold">Type<select value={sourceType} onChange={(event) => {
            const nextType = event.target.value as typeof sourceType;
            setSourceType(nextType);
            setConnectorKind(nextType === "manual" ? "manual" : nextType === "rss" ? "rss" : "json_api");
          }} className={field} data-testid="select-scanner-source-type"><option value="manual">Handmatige bron</option><option value="rss">RSS-feed</option><option value="api">API</option><option value="open_data">Open data-API</option></select></label>
          {(sourceType === "api" || sourceType === "open_data") && <label className="text-[11px] font-semibold">Connector<select value={connectorKind} onChange={(event) => setConnectorKind(event.target.value as typeof connectorKind)} className={field} data-testid="select-scanner-connector-kind">{sourceType === "api" && <option value="realworks_json">Realworks genormaliseerde JSON</option>}<option value="json_api">Genormaliseerde JSON API</option></select><span className="mt-1 block font-normal text-muted-foreground">De bron moet items leveren volgens het connectorcontract; er wordt niet gescrapet.</span></label>}
          {sourceType === "api" && <label className="text-[11px] font-semibold">Naam credential-variabele<input value={sourceCredentialEnvName} onChange={(event) => setSourceCredentialEnvName(event.target.value.toUpperCase())} className={field} maxLength={128} placeholder="REALWORKS_API_TOKEN" data-testid="input-connector-credential-env-name" /><span className="mt-1 block font-normal text-muted-foreground">Voer alleen de env-varnaam in. Zet de waarde apart in secrets; plak die nooit hier.</span></label>}
          <label className="text-[11px] font-semibold">Toestemming<select value={sourcePermission} onChange={(event) => setSourcePermission(event.target.value as typeof sourcePermission)} className={field} data-testid="select-scanner-source-permission"><option value="needs_permission">Nog nodig</option><option value="permission_requested">Aangevraagd</option><option value="owner_confirmed">Eigenaar bevestigd</option><option value="revoked">Ingetrokken</option></select><span className="mt-1 block font-normal text-muted-foreground">Alleen eigenaar-bevestigde bronnen worden actief verwerkt.</span></label>
          <label className="text-[11px] font-semibold sm:col-span-2">Toestemmingsbewijs HTTPS-link<input type="url" value={sourcePermissionEvidenceUrl} onChange={(event) => setSourcePermissionEvidenceUrl(event.target.value)} className={field} placeholder="https://..." data-testid="input-create-source-permission-evidence" /><span className="mt-1 block font-normal text-muted-foreground">Verplicht voordat een RSS/API-connector mag ophalen.</span></label>
          <label className="text-[11px] font-semibold">Licentie/voorwaarden HTTPS-link<input type="url" value={sourceLicenseTermsUrl} onChange={(event) => setSourceLicenseTermsUrl(event.target.value)} className={field} placeholder="https://..." data-testid="input-create-source-license-terms" /></label>
          <label className="text-[11px] font-semibold">Fotorechten<select value={sourcePhotoRightsStatus} onChange={(event) => setSourcePhotoRightsStatus(event.target.value as typeof sourcePhotoRightsStatus)} className={field} data-testid="select-create-source-photo-rights"><option value="unknown">Onbekend</option><option value="yes">Toegestaan</option><option value="no">Niet toegestaan</option></select></label>
          <fieldset className="sm:col-span-2"><legend className="text-[11px] font-semibold">Actieve doelgebieden</legend><div className="mt-2 flex flex-wrap gap-2">{activeTargets.map((target) => <label key={target.id} className="inline-flex items-center gap-2 rounded-lg border border-border px-2.5 py-2 text-[10px]"><input type="checkbox" checked={sourceTargets.includes(target.id)} onChange={() => toggleSourceTarget(target.id)} className="accent-[#51755d]" data-testid={`checkbox-source-target-${target.id}`} />{target.label}</label>)}</div><p className="mt-2 text-[10px] text-muted-foreground">Portugal en Panama zijn in ontwikkeling en kunnen niet als actief doel worden toegevoegd.</p></fieldset>
          {sourceError && <p className="sm:col-span-2 text-xs text-destructive" role="alert" data-testid="error-create-source">{sourceError}</p>}
          <button disabled={createSource.isPending} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-60 sm:col-span-2" data-testid="button-create-scanner-source"><Plus size={13} />{createSource.isPending ? "Opslaan…" : "Bron registreren"}</button>
        </form>
      </div>
      </div>
    </details>

    <div className={`${panel}`}>
      <div className="flex items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#f0f3e9] text-[#526f59]"><ShieldCheck size={17} /></span><div><h3 className="display text-xl font-bold">Privéconcepten</h3><p className="mt-1 text-xs leading-5 text-muted-foreground">Alleen zichtbaar in deze PIN-beveiligde werkplek. Aanmaken maakt geen Catch-pagina-item; omzetten maakt uitsluitend een ongepubliceerd Catch-concept.</p></div></div>
      {candidates.length ? <div className="mt-4 grid gap-3 lg:grid-cols-2" data-testid="list-private-scanner-candidates">{candidates.map((candidate) => <article key={candidate.id} className="rounded-xl border border-border bg-background p-4" data-testid={`card-private-scanner-candidate-${candidate.id}`}>
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="mono text-[9px] uppercase tracking-[.13em] text-muted-foreground">{targetLabel(candidate.targetId)} · {candidate.dayKey}</p><h4 className="mt-1 text-sm font-bold">{candidate.title}</h4><p className="mt-1 text-[11px] text-muted-foreground">{candidate.address || "Adres onbekend"} · {candidate.location || "Locatie onbekend"} · {candidate.askingPrice == null ? "Vraagprijs onbekend" : new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(candidate.askingPrice)}</p></div><div className="flex flex-wrap gap-1.5"><span className="rounded-full bg-secondary px-2.5 py-1 text-[9px] font-bold">{candidate.status === "catch_draft" ? "Catch-concept" : "Privéconcept"}</span><span className="rounded-full bg-[#f2eee4] px-2.5 py-1 text-[9px] font-bold">Niet gepubliceerd</span></div></div>
        <p className="mt-3 text-[10px] leading-5 text-muted-foreground">Bron: <a className="underline" href={candidate.sourceUrl} target="_blank" rel="noreferrer" data-testid={`link-candidate-source-${candidate.id}`}>{candidate.sourceName}</a></p>
        <blockquote className="mt-2 border-l-2 border-[#81947c] pl-3 text-[11px] leading-5 text-[#647267]">{candidate.citationExcerpt}</blockquote>
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-start"><ul className="space-y-1 text-[10px] text-muted-foreground">{candidate.scoreExplanation.map((criterion) => <li key={criterion.key} data-testid={`text-score-criterion-${candidate.id}-${criterion.key}`}><strong className="text-foreground">{criterion.label}</strong> · {criterion.status === "match" ? `Past · ${criterion.points}/${criterion.weight}` : criterion.status === "mismatch" ? `Afwijking · ${criterion.points}/${criterion.weight}` : `Onbekend · ${criterion.points}/${criterion.weight}`} — {criterion.explanation}</li>)}</ul><div className="text-right"><p className="mono text-xl font-bold" data-testid={`text-candidate-score-${candidate.id}`}>{candidate.matchScore == null ? "Onbekend" : `${candidate.matchScore}/100`}</p><p className="text-[9px] text-muted-foreground">indicatief</p>{candidate.scoreCapReason && <p className="mt-1 max-w-32 text-[9px] leading-4 text-amber-800" data-testid={`text-candidate-score-cap-${candidate.id}`}>{candidate.scoreCapReason}</p>}</div></div>
        <div className="mt-3 space-y-1">{featureKeys.map(([key, label]) => {
          const item = candidate.featureEvidence[key];
          return <details key={key} className="rounded-lg border border-border p-2 text-[10px]" data-testid={`details-candidate-evidence-${candidate.id}-${key}`}><summary className="cursor-pointer font-semibold">{label}: {item?.value || "Onbekend"}</summary>{item ? <><p className="mt-2 leading-4 text-muted-foreground">{item.citationExcerpt}</p><a href={item.sourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 underline">{item.sourceUrl} <ArrowUpRight size={10} /></a></> : <p className="mt-2 text-muted-foreground">Onbekend; er is geen kenmerkcitaat vastgelegd.</p>}</details>;
        })}</div>
         {Object.keys(candidate.enrichmentEvidence ?? {}).length > 0 && <details className="mt-3 rounded-xl border border-border p-3" data-testid={`details-candidate-enrichment-${candidate.id}`}>
           <summary className="cursor-pointer text-[10px] font-bold">Afzonderlijke PDOK/BAG/EP-Online-registratievelden</summary>
           <div className="mt-2 space-y-2">{Object.entries(candidate.enrichmentEvidence ?? {}).map(([key, item]) => <div key={key} className="rounded-lg bg-muted/30 p-2 text-[10px]"><p className="font-semibold">{key}: {item.value}</p><p className="mt-1 text-muted-foreground">{item.sourceName} · {item.citationExcerpt}</p><a href={item.sourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex underline">{item.sourceUrl}</a></div>)}</div>
         </details>}
        {candidate.status === "concept" && <button type="button" onClick={() => void convert(candidate.id)} disabled={convertCandidate.isPending} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#b9d2c2] px-3.5 text-xs font-bold text-[#287b6a] disabled:opacity-60" data-testid={`button-convert-candidate-${candidate.id}`}><Check size={13} />{convertCandidate.isPending ? "Omzetten…" : "Maak ongepubliceerd Catch-concept"}</button>}
      </article>)}</div> : <div className="mt-4 rounded-xl border border-dashed border-border p-5" data-testid="empty-private-candidates"><div className="flex gap-3"><CircleHelp size={16} className="mt-0.5 text-muted-foreground" /><div><p className="text-sm font-semibold">Nog geen dagelijkse concepten.</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Er is geen automatische listingfeed. Een eigenaar kan hieronder alleen gegevens uit een geregistreerde bron met citaten vastleggen.</p></div></div></div>}
      {candidateNotice && <p className="mt-3 rounded-xl border border-[#d7e2d8] bg-[#f0f5ef] p-3 text-xs text-[#526c56]" role="status" data-testid="status-candidate-action">{candidateNotice}</p>}
      {candidateError && <p className="mt-3 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive" role="alert" data-testid="error-candidate-action"><CircleAlert size={13} className="mr-1 inline" />{candidateError}</p>}
      <details className="mt-5 border-t border-border pt-5" data-testid="details-advanced-scanner-manual-entry">
        <summary className="cursor-pointer text-sm font-bold">Handmatig concept vastleggen · geavanceerd</summary>
        <p className="mt-2 text-[11px] leading-5 text-muted-foreground">Er wordt geen aanbod automatisch opgehaald en geen kenmerk automatisch gedetecteerd. Alleen jouw ingevoerde bron/citaat wordt bewaard; de indicatieve score volgt de zichtbare criteria.</p>
        <form onSubmit={(event) => void submitCandidate(event)} className="mt-4 grid gap-3 sm:grid-cols-2" data-testid="form-create-scanner-candidate">
          <label className="text-[11px] font-semibold">Actief doelgebied<select value={candidateTarget} onChange={(event) => setCandidateTarget(event.target.value as CatchScannerTargetId)} className={field} disabled={!sourceForCandidate || sourceEligibleTargets.length === 0} data-testid="select-candidate-target">{activeTargets.filter((target) => sourceEligibleTargets.includes(target.id)).map((target) => <option key={target.id} value={target.id}>{target.label}</option>)}{sourceEligibleTargets.length === 0 && <option value={candidateTarget}>{sourceForCandidate ? "Geen actief doel aan deze bron gekoppeld" : "Kies eerst een bron"}</option>}</select></label>
          <label className="text-[11px] font-semibold">Geregistreerde bron<select required value={candidateSourceId} onChange={(event) => selectCandidateSource(event.target.value)} className={field} data-testid="select-candidate-source"><option value="">Kies bron</option>{sourceOptions.map(({ source, permissionLabel, connectionLabel }) => <option key={source.id} value={source.id}>{source.name ?? "Naam onbekend"} · {permissionLabel} · {connectionLabel}</option>)}</select><span className="mt-1 block font-normal text-muted-foreground">Bronnen blijven kiesbaar, ook als toestemming nog nodig is. Een concept opslaan kan pas na bevestiging van toestemming.</span></label>
          <label className="text-[11px] font-semibold sm:col-span-2">HTTPS-URL van het object<input required type="url" value={candidateUrl} onChange={(event) => setCandidateUrl(event.target.value)} className={field} placeholder="https://bron.example/object/123" data-testid="input-candidate-source-url" /><span className="mt-1 block text-[10px] font-normal text-muted-foreground">De URL moet dezelfde host gebruiken als de geregistreerde bron.</span></label>
          <label className="text-[11px] font-semibold sm:col-span-2">Titel<input required minLength={3} maxLength={180} value={candidateTitle} onChange={(event) => setCandidateTitle(event.target.value)} className={field} data-testid="input-candidate-title" /></label>
          <label className="text-[11px] font-semibold">Adres <span className="font-normal text-muted-foreground">· onbekend mag leeg</span><input maxLength={240} value={candidateAddress} onChange={(event) => setCandidateAddress(event.target.value)} className={field} data-testid="input-candidate-address" /></label>
          <label className="text-[11px] font-semibold">Locatie <span className="font-normal text-muted-foreground">· onbekend mag leeg</span><input maxLength={160} value={candidateLocation} onChange={(event) => setCandidateLocation(event.target.value)} className={field} data-testid="input-candidate-location" /></label>
          <label className="text-[11px] font-semibold">Vraagprijs (€)<input type="number" min="0" step="0.01" value={candidatePrice} onChange={(event) => setCandidatePrice(event.target.value)} className={field} placeholder="Onbekend laten" data-testid="input-candidate-price" /></label>
          <label className="text-[11px] font-semibold sm:col-span-2">Korte omschrijving / hoofdbron-citaat<textarea required minLength={20} maxLength={2000} rows={3} value={candidateExcerpt} onChange={(event) => setCandidateExcerpt(event.target.value)} className={field} placeholder="Brongetrouwe tekst; geen verzonnen kenmerken" data-testid="textarea-candidate-citation" /></label>
          <details className="sm:col-span-2 rounded-xl border border-border bg-background p-3" data-testid="details-candidate-feature-evidence">
            <summary className="cursor-pointer text-xs font-bold">Optioneel: kenmerken met broncitaat</summary>
            <div className="mt-3"><EvidenceForm key={candidateUrl} sourceUrl={candidateUrl} onChange={setEvidence} /></div>
          </details>
          {candidateError && <p className="sm:col-span-2 text-xs text-destructive" role="alert">{candidateError}</p>}
          <button disabled={createCandidate.isPending || sourceForCandidate?.permissionStatus !== "owner_confirmed" || sourceEligibleTargets.length === 0} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-60 sm:col-span-2" data-testid="button-save-scanner-candidate"><Plus size={14} />{createCandidate.isPending ? "Concept opslaan…" : "Alleen privéconcept opslaan"}</button>
        </form>
        {sourceForCandidate?.permissionStatus !== "owner_confirmed" && <p className="mt-3 flex items-center gap-2 text-[10px] text-muted-foreground" data-testid="source-permission-required"><CircleHelp size={13} />{sourceForCandidate ? "Bevestig eerst dat deze bron volgens de voorwaarden of licentie gebruikt mag worden." : "Kies een geregistreerde bron en bevestig dat het gebruik volgens de voorwaarden of licentie is toegestaan."}</p>}
      </details>
    </div>
  </section>;
}
