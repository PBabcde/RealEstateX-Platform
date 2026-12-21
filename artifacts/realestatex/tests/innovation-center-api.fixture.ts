import { useQuery } from '@tanstack/react-query';
import type { ContributionLinksResponse } from '../../../lib/api-client-react/src/generated/api.schemas';
export * from './application-account.fixture';

export class ApiError extends Error {
  status: number;
  data: unknown;
  constructor(message: string, status = 500, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

declare global {
  interface Window {
    __innovationSubmissions?: Array<Record<string, unknown>>;
    __innovationShouldFail?: boolean;
  }
}

export async function customFetch<T = unknown>(_url: string, init?: RequestInit): Promise<T> {
  if ((init?.method ?? 'GET').toUpperCase() === 'GET') {
    if (_url.endsWith('/homepage/catch-of-the-day')) return null as T;
    if (_url.endsWith('/homepage/newsfeed') || _url.endsWith('/community/posts')) return [] as T;
  }
  if (window.__innovationShouldFail) throw new Error('Simulated public lead connection failure');
  const payload = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
  window.__innovationSubmissions ??= [];
  window.__innovationSubmissions.push(payload);
  return { ok: true, created: true } as T;
}

export const getGetPublicContributionLinksQueryKey = () => ['/api/public/contribution-links'] as const;

export function useGetPublicContributionLinks() {
  const data: ContributionLinksResponse = [5, 10, 25, 50].map((amountEur) => ({
    amountEur,
    href: `https://example.invalid/test-only/contribution-${amountEur}`,
    platform: 'realestatex',
  }));
  return useQuery({
    queryKey: getGetPublicContributionLinksQueryKey(),
    queryFn: async () => data,
    initialData: data,
    staleTime: Infinity,
  });
}

export const getListHomepageCatchesQueryKey = () =>
  ["/api/homepage/catches"] as const;

export function useListHomepageCatches() {
  return useQuery({
    queryKey: getListHomepageCatchesQueryKey(),
    queryFn: async () => [],
    initialData: [] as Array<Record<string, unknown>>,
    staleTime: Infinity,
  });
}
