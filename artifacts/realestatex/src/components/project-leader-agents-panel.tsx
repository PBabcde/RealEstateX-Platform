import {
  AlertCircle,
  ArrowUpRight,
  BadgeCheck,
  Check,
  CircleDashed,
  ClipboardCheck,
  Database,
  KeyRound,
  LockKeyhole,
  Radar,
  ShieldCheck,
  Star,
} from "lucide-react";
import type { HomepageCatch } from "@workspace/api-client-react";
import {
  PROJECT_LEADER_DISCLAIMER,
  type ProjectLeaderAgentCard,
  type ProjectLeaderReport,
} from "@/lib/ai-project-leader-agents";
import { HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES } from "@/lib/hidden-opportunity-score";
import { PUBLIC_SOURCE_CATALOG } from "@/lib/public-source-catalog";

export interface ProjectLeaderAgentsPanelProps {
  candidate: HomepageCatch | null;
  intake: string;
  onIntakeChange(value: string): void;
  onGenerate(): void;
  generating: boolean;
  feedback: { state: "success" | "error"; message: string } | null;
  report: ProjectLeaderReport | null;
}

const agentOrder = ["scoutx", "analystx", "architectx", "energyx", "investmentx"] as const;
const agentTones: Record<(typeof agentOrder)[number], string> = {
  scoutx: "border-l-4 border-l-[#4f8178]",
  analystx: "border-l-4 border-l-[#c48a3d]",
  architectx: "border-l-4 border-l-[#7889a0]",
  energyx: "border-l-4 border-l-[#809b62]",
  investmentx: "border-l-4 border-l-[#b8755f]",
};

function scoreText(value: number | null | undefined, max?: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "Onbekend";
  return `${value}${max == null ? "" : ` / ${max}`}`;
}

function needsPermission(item: (typeof HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES)[number]) {
  return item.permissionRequired ? "Toestemming vereist" : "Geen toestemming gemeld";
}

function permissionDetail(item: (typeof HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES)[number]) {
  return item.permissionRequirement === "written_permission"
    ? "Schriftelijke toestemming"
    : "Hergebruikvoorwaarden bevestigen";
}

function credentialDetail(item: (typeof HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES)[number]) {
  if (item.credentialRequirement === "required") return "Credentials vereist";
  if (item.credentialRequirement === "varies") return "Afhankelijk van bron";
  if (item.credentialRequirement === "not_confirmed") return "Niet bevestigd";
  return "Niet gemeld";
}

function AgentCard({ agent, expectedId }: { agent?: ProjectLeaderAgentCard; expectedId: (typeof agentOrder)[number] }) {
  const names: Record<(typeof agentOrder)[number], { name: string; role: string }> = {
    scoutx: { name: "ScoutX", role: "Bronnen en kandidaat-intake" },
    analystx: { name: "AnalystX", role: "Eli-score en verborgen potentie" },
    architectx: { name: "ArchitectX", role: "Rule-based conceptvarianten" },
    energyx: { name: "EnergyX", role: "Energie en verduurzaming binnen RealEstateX" },
    investmentx: { name: "InvestmentX", role: "Indicatieve businesscase en risico’s" },
  };
  const definition = names[expectedId];
  const evidence = agent?.evidence ?? [];
  return (
    <article
      className={`rounded-xl border border-[#d9e1d9] bg-[#fffefa] p-4 shadow-[0_5px_18px_rgba(39,63,52,.045)] ${agentTones[expectedId]}`}
      data-testid={`card-project-agent-${expectedId}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-display text-xl font-bold tracking-[-.035em] text-[#244238]" data-testid={`text-project-agent-name-${expectedId}`}>{definition.name}</p>
          <p className="mt-1 text-xs leading-5 text-[#65766a]" data-testid={`text-project-agent-role-${expectedId}`}>{agent?.role ?? definition.role}</p>
        </div>
        <span className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-[#edf2ec] px-2.5 text-[10px] font-bold uppercase tracking-[.08em] text-[#4c6655]" data-testid={`badge-project-agent-method-${expectedId}`}>
          <BadgeCheck size={13} aria-hidden="true" />
          Regelgebaseerd
        </span>
      </header>
      <p className="mt-4 text-sm leading-6 text-[#334d40]" data-testid={`text-project-agent-summary-${expectedId}`}>{agent?.summary ?? "Resultaat niet aangeleverd."}</p>
      <div className="mt-4 border-t border-[#e8ebe4] pt-3">
        <p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#7a897d]">Bewijs & vertrouwen</p>
        {evidence.length ? (
          <ul className="mt-2 space-y-2">
            {evidence.map((item, index) => (
              <li key={`${item.label}-${index}`} className="rounded-lg bg-[#f5f7f2] px-3 py-2.5" data-testid={`project-agent-evidence-${expectedId}-${index + 1}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#405749]">{item.label}</span>
                  <span className="rounded-full border border-[#dce3da] bg-[#fffefa] px-2 py-1 text-[10px] font-semibold text-[#68786c]">{item.confidence}</span>
                </div>
                <p className="mt-1 text-xs leading-5 text-[#55685b]">{item.value}</p>
                {item.sourceLabel && <p className="mt-1 text-[10px] text-[#7a887d]">Bron: {item.sourceLabel}</p>}
                {item.sourceUrl && <a className="mt-1 inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-[#416d61] underline underline-offset-2" href={item.sourceUrl} target="_blank" rel="noreferrer" data-testid={`link-project-agent-source-${expectedId}-${index + 1}`}>Bron openen <ArrowUpRight size={13} aria-hidden="true" /></a>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 rounded-lg border border-dashed border-[#d9e1d8] px-3 py-2.5 text-xs text-[#7a887d]" data-testid={`empty-project-agent-evidence-${expectedId}`}>Geen bewijsitem aangeleverd.</p>
        )}
      </div>
      <div className="mt-4 grid gap-3 border-t border-[#e8ebe4] pt-3 sm:grid-cols-2">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#7a897d]">Onbekend</p>
          {agent?.unknowns.length ? (
            <ul className="mt-2 space-y-1.5">
              {agent.unknowns.map((unknown, index) => <li key={`${unknown}-${index}`} className="flex gap-2 text-xs leading-5 text-[#68776c]" data-testid={`project-agent-unknown-${expectedId}-${index + 1}`}><CircleDashed className="mt-0.5 shrink-0 text-[#a48459]" size={13} aria-hidden="true" />{unknown}</li>)}
            </ul>
          ) : <p className="mt-2 text-xs text-[#7a887d]">Niet aangeleverd.</p>}
        </div>
        <div className="rounded-lg bg-[#f3f5ef] p-3">
          <p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#7a897d]">Volgende check</p>
          <p className="mt-1.5 text-xs leading-5 text-[#465e4e]" data-testid={`text-project-agent-next-check-${expectedId}`}>{agent?.nextCheck ?? "Niet aangeleverd."}</p>
        </div>
      </div>
    </article>
  );
}

export function ProjectLeaderAgentsPanel({
  candidate,
  intake,
  onIntakeChange,
  onGenerate,
  generating,
  feedback,
  report,
}: ProjectLeaderAgentsPanelProps) {
  const sourceInventory = report?.sourceInventory ?? HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES;
  const sourceCatalog = report?.sourceCatalog ?? PUBLIC_SOURCE_CATALOG;
  const agents = report?.agents ?? [];
  const reportDisclaimer = report?.architect?.disclaimer || PROJECT_LEADER_DISCLAIMER;
  const nextChecks = [0, 1, 2].map((index) => report?.nextChecks[index] ?? "Niet aangeleverd.");
  const title = candidate?.title?.trim() || "Nog geen bronobject geselecteerd";

  return (
    <section className="mt-5 rounded-2xl bg-[#eef2eb] p-3 text-[#263f34] sm:p-5" data-testid="panel-project-leader-agents">
      <div className="mx-auto max-w-7xl">
        <header className="relative overflow-hidden rounded-[1.35rem] border border-[#cbd8cc] bg-[#e2ebe1] p-5 shadow-[0_12px_35px_rgba(40,65,51,.07)] sm:p-7">
          <div className="pointer-events-none absolute -right-14 -top-20 h-64 w-64 rounded-full border border-[#c7d8ca] opacity-60" />
          <div className="pointer-events-none absolute -right-3 -top-9 h-44 w-44 rounded-full border border-[#bfd2c3] opacity-70" />
          <div className="relative">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="mono text-[10px] font-medium uppercase tracking-[.18em] text-[#5c7666]">RealEstateX <span className="mx-1 text-[#a5b9a8]">/</span> privé werkruimte voor Eli</p>
              <span className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[#c7d8c8] bg-[#f5f8f2] px-3 text-xs font-bold text-[#456451]" data-testid="badge-project-leader-private"><ShieldCheck size={15} aria-hidden="true" /> Privé · bronbewust</span>
            </div>
            <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_auto] lg:items-end">
              <div>
                <div className="flex items-center gap-2 text-[#527968]"><Radar size={17} aria-hidden="true" /><span className="mono text-[10px] uppercase tracking-[.16em]">Projectleider · vijf specialistische agents</span></div>
                <h1 className="display mt-2 max-w-3xl text-3xl font-bold leading-[1.05] tracking-[-.055em] text-[#244238] sm:text-5xl" data-testid="text-project-leader-title">Eerst het bewijs.<br className="hidden sm:block" /> Dan de potentie.</h1>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-[#5e7464]">Een compacte objectanalyse waarin bronfeiten, invoer, aannames en onbekenden zichtbaar gescheiden blijven.</p>
              </div>
              <div className="rounded-xl border border-[#c6d5c6] bg-[#f0f5ee] px-4 py-3 lg:min-w-52" data-testid="text-project-candidate-context">
                <p className="mono text-[9px] uppercase tracking-[.14em] text-[#77897b]">Huidige selectie</p>
                <p className="mt-1.5 max-w-sm text-sm font-bold text-[#385546]">{title}</p>
              </div>
            </div>
          </div>
        </header>

        <section className="mt-5 rounded-2xl border border-[#d7d4c2] bg-[#fbf8ee] p-4 shadow-[0_8px_22px_rgba(70,65,45,.045)] sm:p-5" aria-labelledby="project-intake-title" data-testid="section-project-intake">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#efe7d1] text-[#8b6c35]"><ClipboardCheck size={19} aria-hidden="true" /></span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h2 id="project-intake-title" className="text-lg font-bold tracking-tight text-[#3f4737]">Object of idee</h2>
                <span className="mono text-[10px] uppercase tracking-[.1em] text-[#8b8063]">Eén intakeveld</span>
              </div>
              <label htmlFor="project-leader-intake" className="mt-2 block text-xs leading-5 text-[#6e6a58]">Adres, link, fotoverwijzing of idee. Een geplakte link wordt niet opgehaald of geopend.</label>
              <textarea
                id="project-leader-intake"
                rows={2}
                value={intake}
                onChange={(event) => onIntakeChange(event.currentTarget.value)}
                placeholder="Bijvoorbeeld: Kerkstraat 18, Utrecht — oud winkelpand met bovenwoning"
                className="mt-2 min-h-[76px] w-full resize-y rounded-xl border border-[#d6d0ba] bg-[#fffefa] px-4 py-3 text-sm leading-6 text-[#34493b] outline-none transition focus-visible:ring-2 focus-visible:ring-[#638472] focus-visible:ring-offset-2"
                data-testid="input-project-leader-intake"
              />
              <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={onGenerate}
                  disabled={generating}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#315b4a] px-5 text-sm font-bold text-[#f7f6e9] shadow-[0_4px_0_#254638] transition hover:bg-[#284f40] active:translate-y-0.5 active:shadow-none disabled:cursor-wait disabled:opacity-70 disabled:active:translate-y-0"
                  data-testid="button-project-leader-generate"
                >
                  {generating ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#dce6d9] border-t-transparent" aria-hidden="true" /> : <Radar size={16} aria-hidden="true" />}
                  {generating ? "Analyse wordt samengesteld" : "Genereer analyse"}
                </button>
                <p className="text-xs leading-5 text-[#7a7663]">Regelgebaseerde uitkomst · geen externe AI-aanroep</p>
              </div>
              {feedback && <p className={`mt-3 flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm leading-5 ${feedback.state === "error" ? "border border-[#e2c5b8] bg-[#fbf0ea] text-[#835449]" : "border border-[#cbdcc9] bg-[#edf5eb] text-[#45634d]"}`} role={feedback.state === "error" ? "alert" : "status"} data-testid={`status-project-leader-${feedback.state}`}>
                {feedback.state === "error" ? <AlertCircle className="mt-0.5 shrink-0" size={16} aria-hidden="true" /> : <Check className="mt-0.5 shrink-0" size={16} aria-hidden="true" />}
                {feedback.message}
              </p>}
            </div>
          </div>
        </section>

        {generating && <section className="mt-5 rounded-2xl border border-[#d6dfd5] bg-[#fbfcf8] p-5" role="status" aria-label="Analyse wordt samengesteld" data-testid="status-project-leader-loading">
          <div className="skeleton h-4 w-36 rounded" />
          <div className="skeleton mt-3 h-7 max-w-xl rounded" />
          <div className="mt-5 grid gap-3 sm:grid-cols-3"><div className="skeleton h-20 rounded-xl" /><div className="skeleton h-20 rounded-xl" /><div className="skeleton h-20 rounded-xl" /></div>
          <p className="sr-only">De analyse wordt samengesteld.</p>
        </section>}

        {report && <>
          <section className="mt-5 grid gap-4 lg:grid-cols-[1.25fr_.75fr]" data-testid="section-project-verdict">
            <article className="rounded-2xl border border-[#b9d0c0] bg-[#dcebe0] p-5 sm:p-6" data-testid="output-project-verdict">
              <p className="mono text-[10px] uppercase tracking-[.16em] text-[#547261]">Eén voorlopig oordeel</p>
              <h2 className="display mt-2 text-2xl font-bold leading-tight tracking-[-.04em] text-[#24483a] sm:text-3xl" data-testid="text-project-verdict">{report.verdict}</h2>
              <p className="mt-3 text-xs text-[#658070]">Gegenereerd {new Date(report.generatedAt).toLocaleString("nl-NL", { dateStyle: "medium", timeStyle: "short" })} · geen live aanbodclaim</p>
            </article>
            <article className="rounded-2xl border border-[#d8d1bd] bg-[#fbf7eb] p-5 sm:p-6" data-testid="section-project-scores">
              <p className="mono text-[10px] uppercase tracking-[.16em] text-[#877951]">Twee verschillende lenzen</p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-[#e6deca] bg-[#fffdf5] p-3.5" data-testid="output-eli-score">
                  <p className="text-[10px] font-bold uppercase tracking-[.1em] text-[#8a826b]">Eli-score</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-[#455b48]" data-testid="text-eli-score">{scoreText(report.eliScore?.score, 100)}</p>
                </div>
                <div className="rounded-xl border border-[#e6deca] bg-[#fffdf5] p-3.5" data-testid="output-hidden-opportunity-score">
                  <p className="text-[10px] font-bold uppercase tracking-[.1em] text-[#8a826b]">Hidden Opportunity</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-[#455b48]" data-testid="text-hidden-opportunity-score">{scoreText(report.hiddenOpportunity.points, report.hiddenOpportunity.maxPoints)}</p>
                  <p className="mt-1 text-[10px] text-[#877951]">{report.hiddenOpportunity.stars}/5 sterren</p>
                </div>
              </div>
              <p className="mt-3 text-[11px] leading-5 text-[#7a745f]">Eli-fit en verborgen-potentiepunten zijn aparte scores; onbekend telt niet als bewijs.</p>
              {report.eliScore?.criteria && <details className="mt-3 rounded-lg border border-[#e6deca] bg-[#fffdf5] p-3" data-testid="details-project-eli-score-breakdown">
                <summary className="min-h-9 cursor-pointer content-center text-xs font-bold text-[#5c624f]">Eli-score · criteriumuitleg</summary>
                <ul className="mt-2 space-y-2">
                  {report.eliScore.criteria.map((criterion) => <li key={criterion.key} className="flex items-start justify-between gap-3 border-t border-[#ebe5d5] pt-2 text-xs" data-testid={`project-eli-criterion-${criterion.key}`}>
                    <span><strong>{criterion.label}</strong><span className="mt-0.5 block leading-5 text-[#7a7767]">{criterion.detail}</span></span>
                    <span className="shrink-0 font-bold text-[#576a53]">{criterion.points} / {criterion.weight} pt · {criterion.status === "unknown" ? "onbekend" : criterion.status}</span>
                  </li>)}
                </ul>
              </details>}
              <details className="mt-2 rounded-lg border border-[#e6deca] bg-[#fffdf5] p-3" data-testid="details-project-hidden-opportunity-breakdown">
                <summary className="min-h-9 cursor-pointer content-center text-xs font-bold text-[#5c624f]">Hidden Opportunity · criteriumuitleg</summary>
                <ul className="mt-2 space-y-2">
                  {report.hiddenOpportunity.factors.map((factor) => <li key={factor.key} className="border-t border-[#ebe5d5] pt-2 text-xs" data-testid={`project-hidden-criterion-${factor.key}`}>
                    <div className="flex items-start justify-between gap-3">
                      <span><strong>{factor.label}</strong><span className="mt-0.5 block leading-5 text-[#7a7767]">{factor.explanation}</span></span>
                      <span className="shrink-0 font-bold text-[#576a53]">{factor.points} / {factor.maxPoints} pt · {factor.state === "unknown" ? "onbekend" : factor.state === "positive" ? "signaal" : "geen signaal"}</span>
                    </div>
                    {factor.evidence && <p className="mt-1 text-[10px] leading-4 text-[#7a7767]">{factor.evidence.sourceLabel}: {factor.evidence.value}</p>}
                  </li>)}
                </ul>
              </details>
            </article>
          </section>

          <section className="mt-5 rounded-2xl border border-[#e0c9b9] bg-[#f9eee5] p-5 sm:p-6" aria-labelledby="project-uncertainties-title" data-testid="section-project-top-uncertainties">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#f0dfd1] text-[#9a684d]"><AlertCircle size={18} aria-hidden="true" /></span>
              <div className="flex-1">
                <p className="mono text-[10px] uppercase tracking-[.15em] text-[#9a745f]">Niet invullen wat ontbreekt</p>
                <h2 id="project-uncertainties-title" className="mt-1 text-xl font-bold tracking-tight text-[#5c4538]">Toponzekerheden</h2>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {report.topUncertainties.map((item, index) => <li key={`${item}-${index}`} className="flex gap-2 rounded-lg border border-[#ecd9cc] bg-[#fff8f2] p-3 text-sm leading-5 text-[#735c4f]" data-testid={`project-top-uncertainty-${index + 1}`}><CircleDashed className="mt-0.5 shrink-0 text-[#ac8064]" size={15} aria-hidden="true" />{item}</li>)}
                  {!report.topUncertainties.length && <li className="rounded-lg bg-[#fff8f2] p-3 text-sm text-[#735c4f]" data-testid="empty-project-top-uncertainties">Niet aangeleverd.</li>}
                </ul>
              </div>
            </div>
          </section>

          <section className="mt-5 rounded-2xl border border-[#d5ddd3] bg-[#f8faf5] p-5 sm:p-6" aria-labelledby="project-next-checks-title" data-testid="section-project-next-checks">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div><p className="mono text-[10px] uppercase tracking-[.15em] text-[#788778]">Voor het volgende gesprek</p><h2 id="project-next-checks-title" className="mt-1 text-xl font-bold tracking-tight text-[#2d493a]">Drie concrete checks</h2></div>
              <span className="rounded-full bg-[#e7eee5] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.08em] text-[#58705e]">Volgorde aangeleverd door analyse</span>
            </div>
            <ol className="mt-4 grid gap-3 lg:grid-cols-3">
              {nextChecks.map((check, index) => <li key={index} className="flex min-h-[76px] gap-3 rounded-xl border border-[#dfe6dc] bg-[#fffefa] p-3.5" data-testid={`project-next-check-${index + 1}`}>
                <span className="mono grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#dce9dd] text-xs font-bold text-[#43634d]">{String(index + 1).padStart(2, "0")}</span>
                <p className="self-center text-sm leading-5 text-[#455b4b]">{check}</p>
              </li>)}
            </ol>
          </section>

          <section className="mt-8" aria-labelledby="project-agent-results-title" data-testid="section-project-agents">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div><p className="mono text-[10px] uppercase tracking-[.16em] text-[#718578]">Vijf perspectieven · zelfde dossier</p><h2 id="project-agent-results-title" className="display mt-1 text-2xl font-bold tracking-[-.04em] text-[#254337] sm:text-3xl">Agentresultaten</h2></div>
              <p className="max-w-md text-xs leading-5 text-[#738175]">Elke kaart toont methode, herkomst en wat nog niet bekend is. Geen agent haalt zelfstandig aanbod op.</p>
            </div>
            <div className="grid gap-3 xl:grid-cols-2">
              {agentOrder.map((id) => <AgentCard key={id} expectedId={id} agent={agents.find((item) => item.id === id)} />)}
            </div>
          </section>

          <section className="mt-5 grid gap-4 lg:grid-cols-[.85fr_1.15fr]" data-testid="section-project-x-factor">
            <article className="rounded-2xl border border-[#cfc6ac] bg-[#f6f0dd] p-5 sm:p-6" data-testid="output-project-x-factor">
              <p className="mono text-[10px] uppercase tracking-[.15em] text-[#8c7951]">Alleen geciteerde signalen</p>
              <h2 className="mt-1 text-xl font-bold tracking-tight text-[#494533]">X-Factor</h2>
              <div className="mt-3 flex items-center gap-3">
                <div className="flex gap-0.5" aria-label={`${report.xFactor.stars} van 5 sterren`}>
                  {Array.from({ length: 5 }, (_, index) => <Star key={index} size={20} strokeWidth={1.8} className={index < report.xFactor.stars ? "fill-[#bb8a3f] text-[#9e7436]" : "text-[#cbbf9f]"} aria-hidden="true" />)}
                </div>
                <span className="mono text-sm font-bold tabular-nums text-[#695a38]" data-testid="text-project-x-factor-points">{report.xFactor.points} / {report.xFactor.maxPoints} punten</span>
              </div>
              <p className="mt-3 text-sm font-bold leading-6 text-[#5b523c]" data-testid="text-project-x-factor-reasons-heading">Dit object is uniek omdat…</p>
              <p className="mt-3 text-sm leading-6 text-[#6d654f]" data-testid="text-project-x-factor-summary">{report.xFactor.summary}</p>
              <p className="mt-4 border-t border-[#e3dac2] pt-3 text-xs leading-5 text-[#82785f]">Dit is geen voorspelling. Onbekende criteria blijven op nul.</p>
            </article>
            <article className="rounded-2xl border border-[#d9ded3] bg-[#fbfcf8] p-4 sm:p-5">
              <h3 className="text-sm font-bold text-[#385243]">Criteria & bronreden</h3>
              <ul className="mt-3 divide-y divide-[#e8ebe4]">
                {report.xFactor.criteria.map((criterion) => <li key={criterion.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between" data-testid={`project-x-factor-criterion-${criterion.id}`}>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#4a5d4e]">{criterion.label}</p>
                    {criterion.evidence ? <div className="mt-1 rounded-lg bg-[#f2f5ef] px-3 py-2">
                      <p className="text-xs leading-5 text-[#596c5c]">{criterion.evidence.value}</p>
                      <p className="mt-1 text-[10px] text-[#809084]">{criterion.evidence.sourceLabel ?? "Bron niet benoemd"} · {criterion.evidence.confidence}</p>
                      {criterion.evidence.sourceUrl && <a className="mt-1 inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-[#416d61] underline underline-offset-2" href={criterion.evidence.sourceUrl} target="_blank" rel="noreferrer" data-testid={`link-project-x-factor-evidence-${criterion.id}`}>Bron <ArrowUpRight size={12} aria-hidden="true" /></a>}
                    </div> : <p className="mt-1 text-xs text-[#8a8e81]" data-testid={`text-project-x-factor-unknown-${criterion.id}`}>Onbekend · geen bronreden.</p>}
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${criterion.state === "signal" ? "bg-[#e1eee0] text-[#4f704f]" : criterion.state === "unknown" ? "bg-[#f2ead8] text-[#846d40]" : "bg-[#ecefe9] text-[#718071]"}`}>{criterion.points} / {criterion.maxPoints} pt · {criterion.state === "signal" ? "signaal" : criterion.state === "unknown" ? "onbekend" : "geen signaal"}</span>
                </li>)}
              </ul>
            </article>
          </section>

          <section className="mt-5 rounded-2xl border border-[#ddd4bd] bg-[#fbf7ec] p-5 sm:p-6" aria-labelledby="project-assumptions-title" data-testid="section-project-renovation-assumptions">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="mono text-[10px] uppercase tracking-[.15em] text-[#93815b]">Niet geverifieerde rekeninvoer</p><h2 id="project-assumptions-title" className="mt-1 text-xl font-bold tracking-tight text-[#484635]">Renovatiebanden zijn aannames</h2></div>
              <span className="rounded-md border border-[#e3d7b9] bg-[#fffdf5] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.08em] text-[#82704d]" data-testid="badge-project-assumptions">Geen offerte of taxatie</span>
            </div>
            <p className="mt-2 max-w-3xl text-xs leading-5 text-[#776f5e]">Onderstaande bedragen zijn scenario-aannames uit de aangeleverde analyse, niet pand-specifiek onderzocht. Gebruik ze niet als gevalideerde kostenbegroting.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-[#e7dec9] bg-[#fffdf6] p-4" data-testid="assumption-renovation-light"><p className="text-[10px] font-bold uppercase tracking-[.1em] text-[#948361]">Lichte renovatie</p><p className="mt-1 text-lg font-bold tabular-nums text-[#4e5945]">€750–€1.250 / m²</p><p className="mt-1 text-xs text-[#827a66]">Scenario-aanname</p></div>
              <div className="rounded-xl border border-[#e7dec9] bg-[#fffdf6] p-4" data-testid="assumption-renovation-medium"><p className="text-[10px] font-bold uppercase tracking-[.1em] text-[#948361]">Middelzware renovatie</p><p className="mt-1 text-lg font-bold tabular-nums text-[#4e5945]">€1.250–€2.000 / m²</p><p className="mt-1 text-xs text-[#827a66]">Scenario-aanname</p></div>
              <div className="rounded-xl border border-[#e7dec9] bg-[#fffdf6] p-4" data-testid="assumption-advice-financing"><p className="text-[10px] font-bold uppercase tracking-[.1em] text-[#948361]">Advies, vergunning & financiering</p><p className="mt-1 text-lg font-bold tabular-nums text-[#4e5945]">10–15%</p><p className="mt-1 text-xs text-[#827a66]">Aparte aanname · niet gevalideerd</p></div>
            </div>
          </section>
        </>}

        <section className="mt-8" aria-labelledby="project-source-inventory-title" data-testid="section-project-source-inventory">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div><p className="mono text-[10px] uppercase tracking-[.16em] text-[#718578]">Bereik, status & randvoorwaarden</p><h2 id="project-source-inventory-title" className="display mt-1 text-2xl font-bold tracking-[-.04em] text-[#254337] sm:text-3xl">Broninventaris</h2></div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d2dbd0] bg-[#f7faf5] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.08em] text-[#5b7360]"><Database size={13} aria-hidden="true" /> Geen live aanbodclaim</span>
          </div>
          <p className="mb-4 rounded-lg border border-[#e6deca] bg-[#fff8e8] p-3 text-xs leading-5 text-[#786545]" data-testid="text-project-no-autonomous-supply">Geen Coolify Scheduled Task of actieve makelaarsfeed bevestigd: dagelijkse nieuwe objectaanvoer is niet aangetoond. De Catch-selectie blijft beperkt tot gepubliceerde gescoorde Catches; concepten blijven concept totdat Eli ze met PIN goedkeurt.</p>
          <div className="grid gap-3 xl:grid-cols-[.9fr_1.1fr]">
            <div className="rounded-2xl border border-[#d5ddd3] bg-[#f9fbf7] p-4 sm:p-5">
              <h3 className="text-sm font-bold text-[#3b5444]">Aanbodkanalen & toestemming</h3>
              <p className="mt-1 text-xs leading-5 text-[#768377]">Geen actieve feed betekent geen aanbod uit die categorie. Aansluiten vraagt toestemming en soms beveiligde credentials.</p>
              <ul className="mt-3 space-y-2">
                {sourceInventory.map((item) => <li key={item.id} className="rounded-xl border border-[#e1e6de] bg-[#fffefa] p-3.5" data-testid={`source-inventory-${item.id}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><p className="text-sm font-bold text-[#43594a]">{item.label}</p><p className="mt-1 text-[11px] leading-5 text-[#788579]">{item.sourceTypes.join(" · ")}</p></div>
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${item.status === "not_connected" ? "bg-[#f2e8dc] text-[#8b6849]" : "bg-[#e6eee5] text-[#56705b]"}`} data-testid={`status-source-inventory-${item.id}`}>{item.status === "not_connected" ? "Niet gekoppeld" : "Gedeeltelijke verrijking"}</span>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-[#657568]">{item.permittedSourceNote}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="inline-flex min-h-7 items-center gap-1.5 rounded-md bg-[#f3f4ee] px-2 text-[10px] font-semibold text-[#667565]"><ShieldCheck size={12} aria-hidden="true" />{needsPermission(item)} · {permissionDetail(item)}</span>
                    <span className="inline-flex min-h-7 items-center gap-1.5 rounded-md bg-[#f3f4ee] px-2 text-[10px] font-semibold text-[#667565]"><KeyRound size={12} aria-hidden="true" />{credentialDetail(item)}</span>
                  </div>
                </li>)}
              </ul>
            </div>
            <div className="rounded-2xl border border-[#d5ddd3] bg-[#f9fbf7] p-4 sm:p-5">
              <h3 className="text-sm font-bold text-[#3b5444]">Openbare verrijkingsbronnen & grenzen</h3>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {sourceCatalog.map((item) => <li key={item.id} className="flex min-h-[130px] flex-col rounded-xl border border-[#e1e6de] bg-[#fffefa] p-3.5" data-testid={`public-source-${item.id}`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold text-[#43594a]">{item.name}</p>
                    <span className="shrink-0 rounded-full bg-[#edf1e9] px-2 py-1 text-[9px] font-bold text-[#677565]">{item.id === "ep-online" ? "Key-afhankelijk" : "Status"}</span>
                  </div>
                  <p className="mt-1.5 text-[11px] font-semibold leading-4 text-[#667b69]" data-testid={`status-public-source-${item.id}`}>{item.status}</p>
                  <p className="mt-1.5 flex-1 text-xs leading-5 text-[#7a8679]">{item.detail}</p>
                  {"sourceUrl" in item && item.sourceUrl && <a className="mt-2 inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#416d61] underline underline-offset-2" href={item.sourceUrl} target="_blank" rel="noreferrer" data-testid={`link-public-source-${item.id}`}>Broninformatie <ArrowUpRight size={13} aria-hidden="true" /></a>}
                </li>)}
              </ul>
              <p className="mt-3 text-[10px] leading-4 text-[#7a8679]">Een gekoppelde adapterstatus bewijst op zichzelf geen geslaagde of geplande live bronrun.</p>
              <p className="mt-3 flex items-start gap-2 rounded-lg bg-[#f0f3ed] p-3 text-xs leading-5 text-[#667568]" data-testid="text-ep-online-no-key"><LockKeyhole className="mt-0.5 shrink-0" size={14} aria-hidden="true" />EP-Online doet zonder de bestaande EP_ONLINE_API_KEY geen verzoek; het energielabel blijft dan onbekend.</p>
            </div>
          </div>
        </section>

        {report && <footer className="mt-6 rounded-2xl border border-[#cbd8cb] bg-[#e5ede2] p-4 sm:p-5" data-testid="text-project-leader-disclaimer">
          <p className="mono text-[10px] font-medium uppercase tracking-[.14em] text-[#6e8372]">Concept & professioneel toetsen</p>
          <p className="mt-2 text-xs leading-6 text-[#536b59]">{reportDisclaimer}</p>
          <p className="mt-2 border-t border-[#d2ded0] pt-2 text-xs leading-6 text-[#536b59]">{PROJECT_LEADER_DISCLAIMER}</p>
        </footer>}

        {!report && <footer className="mt-6 flex items-start gap-2 rounded-xl border border-[#d3ddd1] bg-[#e8eee5] p-4 text-xs leading-5 text-[#607263]" data-testid="text-project-leader-scope">
          <ShieldCheck className="mt-0.5 shrink-0" size={15} aria-hidden="true" />
          Deze werkruimte scheidt bronverwijzingen, bestaande velden, aannames en onbekenden. Intake-links worden niet opgehaald; er worden geen actuele objecten of live voorraad geclaimd.
        </footer>}
      </div>
    </section>
  );
}

export default ProjectLeaderAgentsPanel;
