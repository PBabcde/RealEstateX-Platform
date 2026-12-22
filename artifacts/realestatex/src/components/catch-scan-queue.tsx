import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowUpRight, ClipboardList, FilePlus2, ShieldCheck } from "lucide-react";
import { Link } from "wouter";
import {
  CATCH_SCAN_QUEUE_STORAGE_KEY,
  CATCH_SCAN_REGIONS,
  EMPTY_CATCH_SCAN_QUEUE,
  createCatchHighlightDraft,
  createCatchScanTask,
  isPermittedScanSource,
  parseCatchScanQueue,
  type CatchScanQueueState,
  type CatchScanRegion,
  type CatchScanSource,
} from "@/lib/catch-scan-queue";

const inputClass = "mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm";

function initialQueueState(): CatchScanQueueState {
  try {
    return typeof window === "undefined"
      ? EMPTY_CATCH_SCAN_QUEUE
      : parseCatchScanQueue(window.localStorage.getItem(CATCH_SCAN_QUEUE_STORAGE_KEY));
  } catch {
    return EMPTY_CATCH_SCAN_QUEUE;
  }
}

function newId(): string {
  return crypto.randomUUID();
}

export function CatchScanQueue() {
  const [state, setState] = useState<CatchScanQueueState>(initialQueueState);
  const [region, setRegion] = useState<CatchScanRegion>("gorinchem");
  const [criteria, setCriteria] = useState("");
  const [sourceLabel, setSourceLabel] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [permissionConfirmed, setPermissionConfirmed] = useState(false);
  const [selectedSourceId, setSelectedSourceId] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const permittedSources = useMemo(
    () => state.sources.filter((source) =>
      isPermittedScanSource({
        label: source.label,
        url: source.url,
        permissionConfirmed: source.permissionConfirmed,
      }),
    ),
    [state.sources],
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(CATCH_SCAN_QUEUE_STORAGE_KEY, JSON.stringify(state));
    } catch {
      setError("De wachtrij kon niet lokaal worden bewaard in deze browser.");
    }
  }, [state]);

  function saveSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!isPermittedScanSource({ label: sourceLabel, url: sourceUrl, permissionConfirmed })) {
      setError("Voer een bronnaam en HTTPS-link in en bevestig dat je toestemming of licentie hebt gecontroleerd.");
      return;
    }
    const source: CatchScanSource = {
      id: newId(),
      label: sourceLabel.trim(),
      url: sourceUrl.trim(),
      permissionConfirmed: true,
    };
    setState((current) => ({ ...current, sources: [source, ...current.sources] }));
    setSourceLabel("");
    setSourceUrl("");
    setPermissionConfirmed(false);
    setSelectedSourceId(source.id);
    setNotice("Bronstatus lokaal vastgelegd als door de eigenaar bevestigd; de link is niet automatisch getest.");
  }

  function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const source = permittedSources.find((item) => item.id === selectedSourceId);
    try {
      const task = createCatchScanTask({
        region,
        criteria,
        sourceId: source?.id,
        sourcePermitted: Boolean(source),
        id: newId(),
        createdAt: new Date().toISOString(),
      });
      setState((current) => ({ ...current, tasks: [task, ...current.tasks] }));
      setCriteria("");
      setNotice(task.status === "manual-review-ready"
        ? "Controleopdracht klaargezet voor handmatige broncontrole."
        : "Controleopdracht klaargezet; eerst is een bevestigde bron nodig.");
    } catch {
      setError("Vul een criterium van maximaal 300 tekens in.");
    }
  }

  function createDraft(taskId: string) {
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) return;
    const draft = createCatchHighlightDraft({
      task,
      id: newId(),
      createdAt: new Date().toISOString(),
    });
    setState((current) => ({
      ...current,
      tasks: current.tasks.map((item) =>
        item.id === taskId ? { ...item, highlightDraftId: draft.id } : item,
      ),
      drafts: [draft, ...current.drafts],
    }));
    setNotice("Leeg highlights-concept gemaakt. Er zijn geen objectgegevens of aanbod opgehaald.");
  }

  return (
    <section className="rounded-2xl border border-[#d8e2d8] bg-[#f7faf6] p-5 sm:p-7" aria-labelledby="catch-scan-queue-title" data-testid="section-catch-scan-queue">
      <div className="flex gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e5efe6] text-[#3f694d]"><ClipboardList size={18} /></span>
        <div><p className="mono text-[9px] uppercase tracking-[.16em] text-[#71836d]">Lokaal · geen automatische publicatie</p><h2 id="catch-scan-queue-title" className="display mt-1 text-xl font-bold">Suggestie- en scanwachtrij</h2><p className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">Leg zoekcriteria vast en zet handmatige controles klaar. Deze wachtrij bezoekt geen websites, scrapt geen aanbod en maakt geen object-, prijs- of kansclaims.</p></div>
      </div>

      <form onSubmit={saveSource} className="mt-5 rounded-xl border border-border bg-white p-4" data-testid="form-catch-scan-source">
        <h3 className="text-sm font-bold">Bronstatus vastleggen</h3>
         <p className="mt-1 text-[11px] leading-5 text-muted-foreground">Alleen HTTPS-bronnen waarvoor de eigenaar bevestigt dat toestemming/licentie is gecontroleerd komen als bronoptie beschikbaar. De siteverbinding wordt niet getest.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold">Bronnaam<input value={sourceLabel} onChange={(event) => setSourceLabel(event.target.value)} required maxLength={120} className={inputClass} data-testid="input-catch-scan-source-label" /></label>
          <label className="text-xs font-semibold">HTTPS-bronlink<input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} type="url" required placeholder="https://…" className={inputClass} data-testid="input-catch-scan-source-url" /></label>
        </div>
        <label className="mt-3 flex items-start gap-2 text-[11px] leading-5 text-muted-foreground"><input type="checkbox" checked={permissionConfirmed} onChange={(event) => setPermissionConfirmed(event.target.checked)} className="mt-1" data-testid="checkbox-catch-source-permission" /><span>Ik heb voor deze bron toestemming/licentie gecontroleerd. Dit is een handmatige bevestiging, geen automatische verificatie.</span></label>
        <button type="submit" className="mt-3 min-h-10 rounded-lg border border-[#c6d5c8] px-3 text-xs font-bold text-[#315c45]" data-testid="button-save-catch-source">Bron lokaal toevoegen</button>
         {state.sources.length > 0 && <ul className="mt-3 space-y-2" data-testid="list-catch-scan-sources">{state.sources.map((source) => <li key={source.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#f5f7f2] px-3 py-2 text-xs"><span><ShieldCheck size={13} className="mr-1 inline text-[#55745e]" />{source.label} · eigenaarbevestiging · link niet automatisch getest</span><a href={source.url} target="_blank" rel="noreferrer" className="font-semibold underline">Bron bekijken <ArrowUpRight size={12} className="inline" /></a></li>)}</ul>}
      </form>

      <form onSubmit={addTask} className="mt-4 grid gap-3 rounded-xl border border-border bg-white p-4 sm:grid-cols-[1fr_1.2fr_1fr_auto]" data-testid="form-catch-scan-task">
        <label className="text-xs font-semibold">Regio
          <select value={region} onChange={(event) => setRegion(event.target.value as CatchScanRegion)} className={inputClass} data-testid="select-catch-scan-region">
            {CATCH_SCAN_REGIONS.map((item) => <option key={item.id} value={item.id}>{item.circle} · {item.label}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold">Suggestie of criterium
          <input value={criteria} onChange={(event) => setCriteria(event.target.value)} required maxLength={300} className={inputClass} placeholder="Bijvoorbeeld: groot pand met splitsingspotentie" data-testid="input-catch-scan-criteria" />
        </label>
        <label className="text-xs font-semibold">Toegestane bron
          <select value={selectedSourceId} onChange={(event) => setSelectedSourceId(event.target.value)} className={inputClass} data-testid="select-catch-scan-source">
            <option value="">Geen bron gekoppeld</option>
            {permittedSources.map((source) => <option key={source.id} value={source.id}>{source.label}</option>)}
          </select>
        </label>
        <button type="submit" className="min-h-10 self-end rounded-lg bg-[#315642] px-4 text-xs font-bold text-white" data-testid="button-add-catch-scan-task">In wachtrij zetten</button>
      </form>

      {error && <p role="alert" className="mt-3 text-xs font-semibold text-destructive" data-testid="catch-scan-queue-error">{error}</p>}
      {notice && <p role="status" className="mt-3 text-xs font-semibold text-[#287b6a]" data-testid="catch-scan-queue-notice">{notice}</p>}
      <div className="mt-4 space-y-3" data-testid="list-catch-scan-tasks">
        {!state.tasks.length && <p className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground" data-testid="empty-catch-scan-queue">Nog geen zoekopdrachten. Gorinchem e.o. staat als eerste regio klaar.</p>}
        {state.tasks.map((task) => {
          const regionInfo = CATCH_SCAN_REGIONS.find((item) => item.id === task.region);
          const source = state.sources.find((item) => item.id === task.sourceId);
          const draft = state.drafts.find((item) => item.id === task.highlightDraftId);
          return <article key={task.id} className="rounded-xl border border-border bg-white p-4" data-testid={`catch-scan-task-${task.id}`}>
            <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="mono text-[9px] uppercase tracking-[.14em] text-[#71836d]">{regionInfo?.circle} · {regionInfo?.label}</p><h3 className="mt-1 text-sm font-bold">{task.criteria}</h3><p className="mt-1 text-[10px] text-muted-foreground">Bronstatus: {source ? `${source.label} · handmatig bevestigd; niet getest` : "Niet gekoppeld"} · {task.status === "queued" ? "wacht op broncontrole" : "klaar voor handmatige beoordeling"}</p></div>
              {!draft && <button type="button" onClick={() => createDraft(task.id)} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[#c6d5c8] px-3 text-[11px] font-bold text-[#315c45]" data-testid={`button-create-highlight-draft-${task.id}`}><FilePlus2 size={13} /> Leeg highlights-concept</button>}
            </div>
            {draft && <div className="mt-3 rounded-lg bg-[#f7f8f3] p-3 text-[11px] leading-5 text-muted-foreground" data-testid={`catch-highlight-draft-${draft.id}`}><strong className="text-foreground">Concept · nog geen object ingevoerd.</strong> Titel, plaats en prijs zijn onbekend. Dit concept is lokaal opgeslagen en niet gepubliceerd. <Link href="/control-room/homepage" className="font-bold underline">Open Catch-beheer met PIN</Link></div>}
          </article>;
        })}
      </div>
      <p className="mt-4 border-t border-[#d8e2d8] pt-3 text-[10px] leading-5 text-muted-foreground">De scanner verzamelt alleen suggesties, bewaart bronstatus en zet lege concepten klaar voor beoordeling door de eigenaar. Hij haalt geen aanbod op, publiceert niets zelfstandig en verstuurt geen contact of bod.</p>
    </section>
  );
}
