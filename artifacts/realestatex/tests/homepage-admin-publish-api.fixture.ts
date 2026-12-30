import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CatchScannerDashboard,
  HomepageCatch,
  HomepageCatchInput,
  HomepageCatchUpdate,
  NewsfeedPost,
  NewsfeedPostUpdate,
  RetrievalResponse,
} from "@workspace/api-client-react";

declare global {
  interface Window {
    __catchAdminItems?: HomepageCatch[];
    __catchAdminPublishShouldFail?: boolean;
    __catchScannerDashboard?: CatchScannerDashboard;
    __catchGenerationShouldFail?: boolean;
    __newsAdminPosts?: NewsfeedPost[];
    __newsPublishShouldFail?: boolean;
  }
}

const listKey = ["/api/admin/homepage/catches"] as const;
const scannerKey = ["/api/admin/catch-scanner"] as const;
const newsAdminKey = ["/api/admin/homepage/newsfeed"] as const;
const newsPublicKey = ["/api/homepage/newsfeed"] as const;

export class ApiError extends Error {
  status: number;
  data: unknown;
  constructor(message: string, status = 500, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export function getListAdminHomepageCatchItemsQueryKey() {
  return listKey;
}
export function getListHomepageCatchArchiveQueryKey() {
  return ["/api/homepage/catches/archive"] as const;
}
export function getListHomepageCatchesQueryKey() {
  return ["/api/homepage/catches"] as const;
}
export function getGetAdminCatchScannerQueryKey() { return scannerKey; }
export function getGetHomepageNewsfeedQueryKey() { return newsPublicKey; }
export function getListAdminHomepageNewsfeedQueryKey() { return newsAdminKey; }

export function useListAdminHomepageCatchItems(options?: { query?: Record<string, unknown> }) {
  return useQuery<HomepageCatch[]>({
    queryKey: listKey,
    queryFn: async () => window.__catchAdminItems ?? [],
    initialData: window.__catchAdminItems ?? [],
    staleTime: Infinity,
    ...options?.query,
  });
}

export function useGetAdminCatchScanner(options?: { query?: Record<string, unknown> }) {
  return useQuery<CatchScannerDashboard>({
    queryKey: scannerKey,
    queryFn: async () => window.__catchScannerDashboard as CatchScannerDashboard,
    initialData: window.__catchScannerDashboard,
    staleTime: Infinity,
    ...options?.query,
  });
}

export function useRunCatchConnectorEngine() {
  return useMutation({
    mutationFn: async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 100));
      if (window.__catchGenerationShouldFail) throw new ApiError("Bronverwerking mislukt.", 503, { error: "Bronverwerking mislukt." });
      return {
        status: "completed",
        safeSummary: "Test-run: bronresultaten verwerkt; publicatie is niet uitgevoerd.",
        candidateCount: 1,
        sourceCount: 1,
        newsCount: 1,
        failureCount: 0,
        sourceResults: [],
      };
    },
  });
}

export function useCreateCatchDraftFromScannerCandidate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      const candidate = [
        ...(window.__catchScannerDashboard?.dailyCandidates ?? []),
        ...(window.__catchScannerDashboard?.archiveCandidates ?? []),
      ].find((item) => item.id === id);
      if (!candidate) throw new ApiError("Kandidaat ontbreekt.", 404);
      const draft = {
        id: `generated-catch-${candidate.id}`,
        title: candidate.title,
        address: candidate.address ?? "",
        summary: candidate.citationExcerpt,
        location: candidate.location ?? "Onbekend",
        sourceLabel: candidate.sourceName,
        sourceUrl: candidate.sourceUrl,
        ownerEntered: false,
        isActive: false,
        publishedAt: null,
        createdAt: "2026-12-30T12:00:00.000Z",
        updatedAt: "2026-12-30T12:00:00.000Z",
      } as unknown as HomepageCatch;
      window.__catchAdminItems = [...(window.__catchAdminItems ?? []), draft];
      window.__catchScannerDashboard = {
        ...window.__catchScannerDashboard!,
        dailyCandidates: window.__catchScannerDashboard!.dailyCandidates.map((item) =>
          item.id === id ? { ...item, status: "catch_draft" as const, catchId: draft.id } : item),
      };
      return { ...candidate, status: "catch_draft" as const, catchId: draft.id };
    },
    onSuccess: async () => {
      queryClient.setQueryData<HomepageCatch[]>(listKey, window.__catchAdminItems);
    },
  });
}

export function useListAdminHomepageNewsfeed(options?: { query?: Record<string, unknown> }) {
  return useQuery<NewsfeedPost[]>({
    queryKey: newsAdminKey,
    queryFn: async () => window.__newsAdminPosts ?? [],
    initialData: window.__newsAdminPosts ?? [],
    staleTime: Infinity,
    ...options?.query,
  });
}

export function useUpdateHomepageNewsfeedPost() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: NewsfeedPostUpdate }) => {
      await new Promise((resolve) => window.setTimeout(resolve, 100));
      if (window.__newsPublishShouldFail) throw new ApiError("De bron kan niet worden bevestigd.", 400, { error: "De bron kan niet worden bevestigd." });
      const current = (window.__newsAdminPosts ?? []).find((post) => post.id === id);
      if (!current) throw new ApiError("Nieuwsconcept niet gevonden.", 404);
      return { ...current, ...data, publishedAt: data.isPublished ? "2026-12-30T12:00:00.000Z" : current.publishedAt };
    },
    onSuccess: async (updated) => {
      window.__newsAdminPosts = (window.__newsAdminPosts ?? []).map((post) =>
        post.id === updated.id ? updated : post);
      queryClient.setQueryData<NewsfeedPost[]>(newsAdminKey, window.__newsAdminPosts);
    },
  });
}

export function useCreateHomepageCatchOfTheDay() {
  return useMutation({
    mutationFn: async ({ data }: { data: HomepageCatchInput }) => data,
  });
}

export function useDeleteHomepageCatchOfTheDay() {
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => ({ id }),
  });
}

export function useRetrieveAssistantContext() {
  return useMutation<RetrievalResponse, Error, { data: { query: string } }>({
    mutationFn: async () => ({ citations: [] } as unknown as RetrievalResponse),
  });
}

export function useUpdateHomepageCatchOfTheDay(options?: {
  mutation?: { onSuccess?: (item: HomepageCatch) => unknown };
}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: HomepageCatchUpdate }) => {
      await new Promise((resolve) => window.setTimeout(resolve, 250));
      if (window.__catchAdminPublishShouldFail) {
        throw new ApiError("De bron kan niet worden bevestigd.", 400, { error: "De bron kan niet worden bevestigd." });
      }
      const current = (window.__catchAdminItems ?? []).find((item) => item.id === id);
      if (!current) throw new ApiError("Concept niet gevonden.", 404, { error: "Concept niet gevonden." });
      return {
        ...current,
        ...data,
        isActive: data.isActive ?? current.isActive,
        publishedAt: data.isActive ? "2026-12-30T12:00:00.000Z" : current.publishedAt,
      };
    },
    onSuccess: async (updated) => {
      window.__catchAdminItems = (window.__catchAdminItems ?? []).map((item) =>
        item.id === updated.id ? updated : item,
      );
      queryClient.setQueryData<HomepageCatch[]>(listKey, window.__catchAdminItems);
      await options?.mutation?.onSuccess?.(updated);
    },
  });
}
