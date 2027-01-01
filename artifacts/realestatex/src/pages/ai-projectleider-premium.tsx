import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import {
  getGetHomepageCatchOfTheDayQueryKey,
  useGetHomepageCatchOfTheDay,
} from "@workspace/api-client-react";
import {
  analyzePremiumCatch,
  EMPTY_PREMIUM_INPUTS,
  isCurrentDailyCatch,
  type PremiumInputs,
} from "@/lib/ai-project-leader-premium";
import {
  attemptProjectLeaderGeneration,
  type ProjectLeaderReport,
} from "@/lib/ai-project-leader-agents";
import { ProjectLeaderAgentsPanel } from "@/components/project-leader-agents-panel";
import { AiProjectleiderPremiumView } from "@/pages/ai-projectleider-premium-view";

function requestedCatchId(): string | null {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get("catchId")?.trim();
  return value || null;
}

export function AiProjectleiderPremiumPage() {
  const [, setLocation] = useLocation();
  const query = useGetHomepageCatchOfTheDay({
    query: {
      retry: false,
      staleTime: 0,
      queryKey: getGetHomepageCatchOfTheDayQueryKey(),
    },
  });
  const [inputs, setInputs] = useState<PremiumInputs>(() => ({ ...EMPTY_PREMIUM_INPUTS }));
  const [agentIntake, setAgentIntake] = useState("");
  const [agentReport, setAgentReport] = useState<ProjectLeaderReport | null>(null);
  const [agentGenerating, setAgentGenerating] = useState(false);
  const [agentFeedback, setAgentFeedback] = useState<{ state: "success" | "error"; message: string } | null>(null);
  const catchId = requestedCatchId();
  const dailyCatch = query.data ?? null;
  const selectionMatches = isCurrentDailyCatch(dailyCatch, catchId);
  const candidate = selectionMatches ? dailyCatch : null;
  useEffect(() => {
    setAgentIntake(candidate?.address ?? "");
    setAgentReport(null);
    setAgentFeedback(null);
  }, [candidate?.id]);
  const result = useMemo(
    () => candidate ? analyzePremiumCatch(candidate, inputs) : null,
    [candidate, inputs],
  );

  const mode = query.isPending
    ? "loading"
    : query.isError
      ? "error"
      : candidate
        ? "ready"
        : "empty";

  const emptyMessage = catchId && dailyCatch && dailyCatch.id !== catchId
    ? "Deze link hoort niet bij de huidige dagelijkse topselectie. Alleen de actuele Catch of the Day kan hier worden doorgerekend."
    : "Er is geen huidige Catch of the Day. Er wordt geen ander object gekozen.";

  async function generateAgentReport() {
    if (agentGenerating) return;
    setAgentGenerating(true);
    setAgentFeedback(null);
    await new Promise<void>((resolve) => window.setTimeout(resolve, 100));
    const outcome = attemptProjectLeaderGeneration(candidate, agentIntake, agentReport);
    setAgentReport(outcome.report);
    setAgentFeedback({ state: outcome.ok ? "success" : "error", message: outcome.message });
    setAgentGenerating(false);
  }

  return <AiProjectleiderPremiumView
    candidate={candidate}
    mode={mode}
    errorMessage={query.isError ? "De dagelijkse Catch kon niet worden geladen. Probeer het opnieuw." : undefined}
    emptyMessage={emptyMessage}
    onRetry={() => void query.refetch()}
    onBack={() => setLocation("/")}
    inputs={inputs}
    onInputChange={(name, value) => setInputs((current) => ({ ...current, [name]: value }))}
    result={result}
    agentPanel={<ProjectLeaderAgentsPanel
      candidate={candidate}
      intake={agentIntake}
      onIntakeChange={setAgentIntake}
      onGenerate={() => void generateAgentReport()}
      generating={agentGenerating}
      feedback={agentFeedback}
      report={agentReport}
    />}
  />;
}
