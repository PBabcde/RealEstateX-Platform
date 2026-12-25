import { useQuery } from "@tanstack/react-query";

export type HomepageCatch = {
  id: string;
  title: string;
  isActive: boolean;
  address?: string | null;
  location?: string | null;
  sourceLabel?: string | null;
  sourceUrl?: string | null;
  askingPrice?: number | null;
  searchRing?: string | null;
  featureEvidence?: Record<string, {
    value: string;
    sourceUrl: string;
    citationExcerpt: string;
  } | undefined> | null;
};

export function getListHomepageCatchesQueryKey() {
  return ["/api/homepage/catches"] as const;
}

export function useListHomepageCatches() {
  const hasPublishedFixture = new URLSearchParams(window.location.search).get("source") === "published";
  return useQuery<HomepageCatch[]>({
    queryKey: getListHomepageCatchesQueryKey(),
    queryFn: async () => hasPublishedFixture ? [{
      id: "browser-test-published-catch",
      title: "Geciteerd testobject",
      isActive: true,
      address: "Voorbeeldstraat 1, Gorinchem",
      location: "Gorinchem",
      sourceLabel: "Testbron",
      sourceUrl: "https://example.org/property/1",
      askingPrice: 425000,
      searchRing: "ring1",
      featureEvidence: {
        ring_region: {
          value: "Gorinchem",
          sourceUrl: "https://example.org/property/1",
          citationExcerpt: "De testbron noemt Gorinchem als plaats van het testobject.",
        },
        asking_price: {
          value: "€ 425.000",
          sourceUrl: "https://example.org/property/1",
          citationExcerpt: "De testbron vermeldt een vraagprijs van € 425.000.",
        },
        energy_label: {
          value: "A",
          sourceUrl: "https://example.org/property/1",
          citationExcerpt: "De testbron vermeldt energielabel A voor het testobject.",
        },
        floor_area: {
          value: "260 m²",
          sourceUrl: "https://example.org/property/1",
          citationExcerpt: "De testbron vermeldt 260 m² woonoppervlak voor het testobject.",
        },
        parking: {
          value: "Eigen parkeerplaats aanwezig",
          sourceUrl: "https://example.org/property/1",
          citationExcerpt: "De testbron noemt een eigen parkeerplaats bij het testobject.",
        },
      },
    }] : [],
  });
}
