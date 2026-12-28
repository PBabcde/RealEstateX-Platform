import { useMutation, useQuery } from "@tanstack/react-query";
import type { CatchScannerSource as GeneratedCatchScannerSource } from "@workspace/api-client-react";

export type CatchScannerTargetId =
  | "own"
  | "ring1"
  | "ring2"
  | "ring3-vlaanderen"
  | "ring3-spain"
  | "ring3-portugal"
  | "ring3-panama";
export type CatchFeatureEvidenceMap = Record<string, {
  value: string;
  sourceUrl: string;
  citationExcerpt: string;
}>;
export type CatchScannerCandidateInput = {
  targetId: CatchScannerTargetId;
  sourceId: string;
  title: string;
  sourceUrl: string;
  citationExcerpt: string;
  address: string | null;
  location: string | null;
  askingPrice: number | null;
  featureEvidence: CatchFeatureEvidenceMap;
};
export type CatchScannerSource = GeneratedCatchScannerSource;

type FixtureSource = CatchScannerSource;

const STORAGE_KEY = "catch-scanner-source-selection-browser-fixture";
const CANDIDATES_STORAGE_KEY = `${STORAGE_KEY}-candidates`;
const TARGETS = [
  { id: "own", label: "Eigen bezit", state: "not_linked", sourceCount: 0, resultCount: 0, explanation: "Geen bron gekoppeld." },
  { id: "ring1", label: "Ring 1 · Gorinchem e.o.", state: "not_linked", sourceCount: 0, resultCount: 0, explanation: "Geen bron gekoppeld." },
  { id: "ring2", label: "Ring 2 · Het Gooi", state: "not_linked", sourceCount: 0, resultCount: 0, explanation: "Geen bron gekoppeld." },
  { id: "ring3-vlaanderen", label: "Ring 3 · Vlaanderen", state: "not_linked", sourceCount: 0, resultCount: 0, explanation: "Geen bron gekoppeld." },
  { id: "ring3-spain", label: "Ring 3 · Spanje", state: "not_linked", sourceCount: 0, resultCount: 0, explanation: "Geen bron gekoppeld." },
];

function readSources(): FixtureSource[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) as FixtureSource[] : [];
  } catch {
    return [];
  }
}

function writeSources(sources: FixtureSource[]) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sources));
}

function readCandidates() {
  try {
    const raw = window.localStorage.getItem(CANDIDATES_STORAGE_KEY);
    return raw ? JSON.parse(raw) as Array<Record<string, unknown>> : [];
  } catch {
    return [];
  }
}

function writeCandidates(candidates: Array<Record<string, unknown>>) {
  window.localStorage.setItem(CANDIDATES_STORAGE_KEY, JSON.stringify(candidates));
}

function queryKey(name: string) {
  return ["/test/catch-scanner-source-selection", name] as const;
}

export const getGetAdminCatchScannerQueryKey = () => queryKey("dashboard");
export const getListCatchConnectorEngineRunsQueryKey = () => queryKey("connector-runs");
export const getListAdminHomepageCatchItemsQueryKey = () => queryKey("admin-catches");
export const getListHomepageCatchArchiveQueryKey = () => queryKey("catch-archive");
export const getListHomepageCatchesQueryKey = () => queryKey("public-catches");

export function useGetAdminCatchScanner(options?: { query?: { queryKey?: readonly unknown[] } }) {
  return useQuery({
    queryKey: options?.query?.queryKey ?? getGetAdminCatchScannerQueryKey(),
    queryFn: async () => ({
      dayKey: "2026-12-23",
      dailyTargetIds: ["ring1"],
      settings: { enabledTargetIds: ["own", "ring1", "ring2", "ring3-vlaanderen", "ring3-spain"], dailyTargetCount: 1 },
      targets: TARGETS.map((target) => ({
        ...target,
        sourceCount: readSources().filter((source) => source.targetIds.includes(target.id)).length,
      })),
      sources: readSources(),
      dailyCandidates: readCandidates(),
      archiveCandidates: [],
    }),
  });
}

export function useListCatchConnectorEngineRuns(options?: { query?: { queryKey?: readonly unknown[] } }) {
  return useQuery({
    queryKey: options?.query?.queryKey ?? getListCatchConnectorEngineRunsQueryKey(),
    queryFn: async () => [],
  });
}

function useFixtureMutation<TVariables, TResult>(
  mutationFn: (variables: TVariables) => Promise<TResult>,
  options?: { mutation?: { onSuccess?: (result: TResult) => unknown } },
) {
  return useMutation({
    mutationFn,
    onSuccess: async (result) => {
      await options?.mutation?.onSuccess?.(result);
    },
  });
}

export function useCreateCatchScannerSource(options?: { mutation?: { onSuccess?: (source: CatchScannerSource) => unknown } }) {
  return useFixtureMutation(async ({ data }: { data: Omit<CatchScannerSource, "id" | "createdAt" | "updatedAt" | "connectionStatus" | "lastRunAt" | "lastRunStatus" | "lastResultCount" | "lastErrorCategory"> }) => {
    const source: CatchScannerSource = {
      ...data,
      id: "funda-source",
      connectorKind: data.connectorKind ?? "manual",
      permissionEvidenceUrl: data.permissionEvidenceUrl ?? null,
      permissionConfirmedAt: null,
      credentialConfigured: false,
      connectionStatus: "not_linked",
      lastRunAt: null,
      lastRunStatus: null,
      lastResultCount: null,
      lastErrorCategory: null,
      createdAt: "2026-12-23T00:00:00.000Z",
      updatedAt: "2026-12-23T00:00:00.000Z",
    };
    writeSources([...readSources().filter((item) => item.id !== source.id), source]);
    return source;
  }, options);
}

export function useUpdateCatchScannerSource(options?: { mutation?: { onSuccess?: () => unknown } }) {
  return useFixtureMutation(async ({ id, data }: { id: string; data: Partial<CatchScannerSource> }) => {
    const updated = readSources().map((source) => source.id === id ? { ...source, ...data } : source);
    writeSources(updated);
    return updated.find((source) => source.id === id);
  }, options);
}

export function useUpdateCatchScannerSettings(options?: { mutation?: { onSuccess?: () => unknown } }) {
  return useFixtureMutation(async ({ data }: { data: { enabledTargetIds: CatchScannerTargetId[]; dailyTargetCount: number } }) => data, options);
}

export function useRunCatchScanner(options?: { mutation?: { onSuccess?: () => unknown } }) {
  return useFixtureMutation(async () => [], options);
}

export function useRunCatchConnectorEngine(options?: { mutation?: { onSuccess?: () => unknown } }) {
  return useFixtureMutation(async () => {
    await new Promise((resolve) => setTimeout(resolve, 150));
    if (window.sessionStorage.getItem("connector-engine-test-failure") === "yes") {
      throw new Error("fixture failure");
    }
    return {
      id: "fixture-run",
      runKey: "pin:2026-12-28:fixture",
      trigger: "pin" as const,
      status: "empty" as const,
      sourceCount: 0,
      candidateCount: 0,
      newsCount: 0,
      failureCount: 0,
      safeSummary: "Er zijn geen bronnen geregistreerd; er is niets opgehaald.",
      startedAt: "2026-12-28T00:00:00.000Z",
      completedAt: "2026-12-28T00:00:00.000Z",
      sourceResults: [],
    };
  }, options);
}

export function useCreateCatchScannerCandidate(options?: { mutation?: { onSuccess?: () => unknown } }) {
  return useFixtureMutation(async ({ data }: { data: CatchScannerCandidateInput }) => {
    const candidate = {
      ...data,
      id: "funda-candidate",
      dayKey: "2026-12-23",
      sourceName: "Funda",
      matchScore: null,
      scoreExplanation: [{
        key: "budget",
        label: "Budget",
        status: "unknown",
        points: 0,
        weight: 25,
        explanation: "Vraagprijs onbekend.",
      }],
      status: "concept",
      featureEvidence: data.featureEvidence,
    };
    writeCandidates([...readCandidates().filter((item) => item.id !== candidate.id), candidate]);
    return candidate;
  }, options);
}

export function useCreateCatchDraftFromScannerCandidate(options?: { mutation?: { onSuccess?: () => unknown } }) {
  return useFixtureMutation(async ({ id }: { id: string }) => ({ id }), options);
}
