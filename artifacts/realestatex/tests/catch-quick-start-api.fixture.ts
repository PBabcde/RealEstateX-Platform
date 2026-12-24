import { useQuery } from "@tanstack/react-query";

export type HomepageCatch = {
  id: string;
  title: string;
  isActive: boolean;
};

export function getListHomepageCatchesQueryKey() {
  return ["/api/homepage/catches"] as const;
}

export function useListHomepageCatches() {
  return useQuery<HomepageCatch[]>({
    queryKey: getListHomepageCatchesQueryKey(),
    queryFn: async () => [],
  });
}
