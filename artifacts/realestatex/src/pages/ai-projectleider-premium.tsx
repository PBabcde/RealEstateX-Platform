import { useMemo, useState } from "react";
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
  const catchId = requestedCatchId();
  const dailyCatch = query.data ?? null;
  const selectionMatches = isCurrentDailyCatch(dailyCatch, catchId);
  const candidate = selectionMatches ? dailyCatch : null;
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
  />;
}
