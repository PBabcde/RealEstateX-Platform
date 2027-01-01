import {
  HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES,
  type HiddenOpportunityAssessment,
  type HiddenOpportunityCandidate,
} from "@/lib/hidden-opportunity-score";
import { scoreEliCriteria } from "@/lib/catch-golden";
import { Star } from "lucide-react";

type HiddenOpportunityPanelProps = {
  candidate: HiddenOpportunityCandidate;
  assessment: HiddenOpportunityAssessment;
  compact?: boolean;
  showSourceCategories?: boolean;
};

const statePresentation = {
  positive: {
    label: "Signaal gevonden",
    className: "border-[#c5d8c9] bg-[#edf4ee] text-[#315c45]",
    markerClassName: "bg-[#537b5e]",
  },
  not_signal: {
    label: "Geen signaal",
    className: "border-[#deded3] bg-[#f4f3ec] text-[#6e7469]",
    markerClassName: "bg-[#92988b]",
  },
  unknown: {
    label: "Onbekend",
    className: "border-dashed border-[#d7cdb8] bg-[#f8f5ed] text-[#806f51]",
    markerClassName: "bg-[#ad9360]",
  },
} as const;

function sourceStatusLabel(status: string): string {
  return status === "partial_existing_enrichment"
    ? "Gedeeltelijke bestaande verrijking"
    : "Niet gekoppeld";
}

function credentialRequirementLabel(required: boolean | null, requirement: string): string {
  if (required === true) return "Credential vereist";
  if (required === false) return "Geen credential vereist";
  return requirement === "varies" ? "Credential verschilt per bron" : "Credentialvereiste niet bevestigd";
}

function isSafeHttpsUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function HiddenOpportunityPanel({
  candidate,
  assessment,
  compact = false,
  showSourceCategories = false,
}: HiddenOpportunityPanelProps) {
  const eliScore = scoreEliCriteria(candidate);
  return (
    <section
      className={`overflow-hidden rounded-2xl border border-[#d9dfd5] bg-[#f8faf6] text-[#34483c] ${
        compact ? "p-4 sm:p-5" : "p-5 sm:p-6"
      }`}
      aria-labelledby={`hidden-opportunity-title-${candidate.id}`}
      data-testid={`panel-hidden-opportunity-${candidate.id}`}
    >
      <header className="border-b border-[#e2e7df] pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="mono text-[9px] font-semibold uppercase tracking-[.17em] text-[#738174]">
              Aanvullende Hidden Opportunity-lens
            </p>
            <h3
              id={`hidden-opportunity-title-${candidate.id}`}
              className="display mt-2 text-xl font-bold tracking-[-.035em] text-[#293e33]"
              data-testid={`text-hidden-opportunity-title-${candidate.id}`}
            >
              {candidate.title || "Titel onbekend"}
            </h3>
          </div>
          <div
            className="shrink-0 rounded-xl border border-[#d8e1d5] bg-[#eef3eb] px-3 py-2 text-right"
            aria-label={`Hidden Opportunity score ${assessment.points} van ${assessment.maxPoints} punten`}
            data-testid={`status-hidden-opportunity-score-${candidate.id}`}
          >
            <div
              className="mono flex items-center justify-end gap-0.5 text-[#385c43]"
              aria-label={`${assessment.stars} van 5 sterren`}
            >
              {Array.from({ length: 5 }, (_, index) => {
                const active = index < assessment.stars;
                return <Star
                  key={index}
                  size={16}
                  strokeWidth={1.6}
                  aria-hidden="true"
                  className={active ? "fill-[#809665] text-[#597347]" : "text-[#aeb6a8]"}
                />;
              })}
            </div>
            <p className="mono mt-1 text-[10px] font-semibold tabular-nums text-[#52685a]">
              {assessment.points}/{assessment.maxPoints} punten
            </p>
          </div>
        </div>
        <p
          className="mt-4 max-w-3xl text-sm font-semibold leading-6 text-[#52675a]"
          data-testid={`text-hidden-opportunity-slogan-${candidate.id}`}
        >
          {assessment.slogan}
        </p>
        <div className="mt-3 rounded-xl border border-[#e0e3d8] bg-[#fffefa] px-3.5 py-3" data-testid={`comparison-hidden-opportunity-scores-${candidate.id}`}>
          <p className="text-xs font-bold text-[#405546]" data-testid={`status-eli-catch-score-${candidate.id}`}>
            Eli Catch-score: {eliScore.score == null ? "Niet te scoren" : `${eliScore.score}/100`}
            {eliScore.score != null ? ` · ${eliScore.earnedPoints}/${eliScore.possiblePoints} punten · ${eliScore.criteria.filter((item) => item.status === "unknown").length} onbekend` : ""}
          </p>
          <p className="mt-1 text-[10px] leading-5 text-[#78847a]">
            De Eli-score meet het bestaande Eli-matchframe; onbekenden tellen niet positief mee. Hidden Opportunity is een aparte potentie-indicatie en verandert de Eli-score niet.
          </p>
        </div>
        <p
          className="mt-2 text-xs leading-5 text-[#758177]"
          data-testid={`text-hidden-opportunity-summary-${candidate.id}`}
        >
          {assessment.summary}
        </p>
      </header>

      <div className={`mt-4 ${compact ? "space-y-2" : "space-y-2.5"}`} aria-label="Onderbouwing per factor">
        {assessment.factors.map((factor, index) => {
          const status = statePresentation[factor.state];
          const evidence = factor.evidence;
          const safeSourceLink = evidence && isSafeHttpsUrl(evidence.sourceUrl) ? evidence.sourceUrl : null;

          return (
            <article
              key={factor.key}
              className="rounded-xl border border-[#e3e7df] bg-[#fffefa] px-3.5 py-3"
              data-testid={`result-hidden-opportunity-factor-${candidate.id}-${factor.key}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-[#394f41]">{factor.label}</h4>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-bold ${status.className}`}
                  data-testid={`status-hidden-opportunity-factor-${candidate.id}-${factor.key}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${status.markerClassName}`} aria-hidden="true" />
                  {status.label}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p className="text-xs font-semibold leading-5 text-[#53685a]">
                  {evidence ? evidence.value : "Geen passend veld of bronbewijs aangeleverd."}
                </p>
                <span className="mono text-[10px] font-semibold tabular-nums text-[#738075]">
                  {factor.points}/{factor.maxPoints} pt
                </span>
              </div>
              <p className="mt-1 text-[10px] leading-5 text-[#7a857b]">{factor.explanation}</p>
              {evidence ? (
                <div className="mt-2 border-l-2 border-[#c9d7c9] pl-2.5" data-testid={`evidence-hidden-opportunity-${candidate.id}-${factor.key}`}>
                  <p className="text-[10px] font-semibold text-[#63766a]">
                    {safeSourceLink ? (
                      <a
                        href={safeSourceLink}
                        target="_blank"
                        rel="noreferrer"
                        className="underline decoration-[#9baa9b] underline-offset-2 hover:text-[#315c45] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#537963]"
                        data-testid={`link-hidden-opportunity-source-${candidate.id}-${factor.key}`}
                      >
                        {evidence.sourceLabel}
                      </a>
                    ) : (
                      evidence.sourceLabel
                    )}
                    <span className="font-normal"> · {evidence.provenance === "cited_source" ? "Geciteerde bron" : "Bestaand Catch-veld"}</span>
                  </p>
                  {evidence.citationExcerpt ? (
                    <blockquote className="mt-1 text-[10px] italic leading-5 text-[#78847a]">
                      “{evidence.citationExcerpt}”
                    </blockquote>
                  ) : null}
                </div>
              ) : (
                <p className="mt-2 rounded-lg border border-dashed border-[#ddd3bf] bg-[#faf7ef] px-2.5 py-2 text-[10px] font-semibold text-[#806f51]">
                  Onbekend · geen punten toegekend
                </p>
              )}
              <span className="sr-only">Factor {index + 1} van {assessment.factors.length}</span>
            </article>
          );
        })}
      </div>

      {showSourceCategories ? (
        <section className="mt-5 border-t border-[#e2e7df] pt-4" aria-labelledby={`source-categories-title-${candidate.id}`}>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="mono text-[9px] font-semibold uppercase tracking-[.15em] text-[#788679]">Bronkaders</p>
              <h4 id={`source-categories-title-${candidate.id}`} className="mt-1 text-sm font-bold text-[#3d5143]">
                Mogelijke broncategorieën
              </h4>
            </div>
            <span className="text-[9px] text-[#7b867c]">Geen live aanbod- of feedstatus</span>
          </div>
          <div className="mt-3 space-y-2">
            {HIDDEN_OPPORTUNITY_SOURCE_CATEGORIES.map((category) => (
              <article
                key={category.id}
                className="rounded-xl border border-[#e0e5dc] bg-[#fffefa] p-3"
                data-testid={`result-hidden-opportunity-source-category-${candidate.id}-${category.id}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h5 className="text-xs font-bold text-[#405546]">{category.label}</h5>
                  <span
                    className={`rounded-full px-2 py-1 text-[9px] font-bold ${
                      category.status === "not_connected"
                        ? "bg-[#f4efe4] text-[#806b47]"
                        : "bg-[#edf2eb] text-[#536d58]"
                    }`}
                    data-testid={`status-hidden-opportunity-source-category-${candidate.id}-${category.id}`}
                  >
                    {sourceStatusLabel(category.status)}
                  </span>
                </div>
                <p className="mt-1 text-[10px] leading-5 text-[#68776b]">{category.permittedSourceNote}</p>
                <p className="mt-1 text-[9px] font-semibold leading-4 text-[#78847a]" data-testid={`requirements-hidden-opportunity-source-category-${candidate.id}-${category.id}`}>
                  Toestemming/hergebruikvoorwaarden: {category.permissionRequired ? "eerst bevestigen" : "niet vereist"} · {credentialRequirementLabel(category.credentialRequired, category.credentialRequirement)}
                </p>
                {category.sourceTypes.length > 0 ? (
                  <p className="mt-1.5 text-[9px] leading-4 text-[#849086]">
                    Bronsoorten: {category.sourceTypes.join(" · ")}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <footer
        className="mt-4 rounded-xl border border-[#e4dcc9] bg-[#f7f3e9] px-3.5 py-3 text-[10px] leading-5 text-[#75694f]"
        data-testid={`notice-hidden-opportunity-disclaimer-${candidate.id}`}
      >
        <span className="font-bold">Indicatie, geen zekerheid.</span> {assessment.disclaimer}
      </footer>
    </section>
  );
}
