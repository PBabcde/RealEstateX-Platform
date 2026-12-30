import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  HomepageCatch,
  HomepageCatchInput,
  HomepageCatchUpdate,
  RetrievalResponse,
} from "@workspace/api-client-react";

declare global {
  interface Window {
    __catchAdminItems?: HomepageCatch[];
    __catchAdminPublishShouldFail?: boolean;
  }
}

const listKey = ["/api/admin/homepage/catches"] as const;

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

export function useListAdminHomepageCatchItems(options?: { query?: Record<string, unknown> }) {
  return useQuery<HomepageCatch[]>({
    queryKey: listKey,
    queryFn: async () => window.__catchAdminItems ?? [],
    initialData: window.__catchAdminItems ?? [],
    staleTime: Infinity,
    ...options?.query,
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
