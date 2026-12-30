import { useMutation, useQuery } from "@tanstack/react-query";
import type { PropertyEnrichmentRequest, PropertyEnrichmentResponse } from "@workspace/api-client-react";

export type HomepageCatch = {
  id: string;
  title: string;
  isActive: boolean;
  address?: string | null;
  location?: string | null;
  sourceLabel?: string | null;
  sourceUrl?: string | null;
  summary?: string | null;
  askingPrice?: number | null;
  publishedAt?: string | null;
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

export function getListHomepageCatchArchiveQueryKey() {
  return ["/api/homepage/catches/archive"] as const;
}

export function getGetHomepageCatchOfTheDayQueryKey() {
  return ["/api/homepage/catch-of-the-day"] as const;
}

export function getGetPublicContributionLinksQueryKey() {
  return ["/api/public/contribution-links"] as const;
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
      summary: "Kans in Gorinchem, onderbouwd door de testbron.",
      askingPrice: 425000,
      publishedAt: "2026-12-25T12:00:00.000Z",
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

export function useGetHomepageCatchOfTheDay() {
  const hasPublishedFixture = new URLSearchParams(window.location.search).get("source") === "published";
  return useQuery<HomepageCatch | null>({
    queryKey: getGetHomepageCatchOfTheDayQueryKey(),
    queryFn: async () => {
      if (new URLSearchParams(window.location.search).has("daily-error")) {
        throw new Error("fixture_daily_catch_unavailable");
      }
      if (!hasPublishedFixture) return null;
      return {
        id: "browser-test-published-catch",
        title: "Geciteerd testobject",
        isActive: true,
        address: "Voorbeeldstraat 1, Gorinchem",
        location: "Gorinchem",
        sourceLabel: "Testbron",
        sourceUrl: "https://example.org/property/1",
        summary: "Kans in Gorinchem, onderbouwd door de testbron.",
        askingPrice: 425000,
        publishedAt: "2026-12-25T12:00:00.000Z",
        searchRing: "ring1",
        featureEvidence: {},
      };
    },
  });
}

export function useListHomepageCatchArchive() {
  return useQuery<HomepageCatch[]>({
    queryKey: getListHomepageCatchArchiveQueryKey(),
    queryFn: async () => [],
  });
}

export function useGetPublicContributionLinks() {
  return useQuery<Array<{ amountEur: number; href: string }>>({
    queryKey: getGetPublicContributionLinksQueryKey(),
    queryFn: async () => [],
  });
}

export async function customFetch<T>(url: string): Promise<T> {
  if (url === "/api/community/posts") return [] as T;
  if (url !== "/api/homepage/newsfeed") throw new Error("unexpected_test_endpoint");
  const params = new URLSearchParams(window.location.search);
  if (params.has("feed-error")) throw new Error("fixture_newsfeed_unavailable");
  if (params.get("source") !== "published") return [] as T;
  return [
    {
      id: "news-with-source",
      title: "Geciteerd marktbericht",
      summary: "Een echt bronvermeld testbericht.",
      content: "Testinhoud met bron.",
      sourceLabel: "Testbron",
      sourceUrl: "https://example.org/news",
      isPublished: true,
      publishedAt: "2026-12-25T12:00:00.000Z",
    },
    {
      id: "news-without-source",
      title: "Niet tonen zonder bron",
      summary: "Dit testbericht heeft geen bron.",
      content: "Ongeciteerde tekst.",
      sourceLabel: null,
      sourceUrl: null,
      isPublished: true,
    },
    {
      id: "news-draft",
      title: "Niet tonen als concept",
      summary: "Dit bericht is niet gepubliceerd.",
      content: "Concepttekst.",
      sourceLabel: "Testbron",
      sourceUrl: "https://example.org/draft",
      isPublished: false,
    },
  ] as T;
}

const enrichmentFixture: PropertyEnrichmentResponse = {
  status: "matched",
  message: "BAG-adresgegevens gevonden. Dit zijn geen te-koop- of verhuurmeldingen; onbekende gegevens tellen niet mee.",
  searchScope: "address",
  areaSummaries: [],
  sourceStates: [
    { provider: "PDOK Locatieserver", status: "active", message: "Adres en gemeente uit PDOK." },
    { provider: "BAG · PDOK OGC API", status: "active", message: "Oppervlakte, gebruiksdoel en pandgegevens uit BAG." },
  ],
  results: [{
    address: "Langendijk 15, 4201CG Gorinchem",
    municipality: "Gorinchem",
    askingPriceEur: null,
    floorAreaSqm: 147,
    energyLabel: null,
    wozValueEur: null,
    buildYear: 1915,
    usePurposes: ["woonfunctie"],
    buildingStatus: "Pand in gebruik",
    evidence: {
      address: {
        value: "Langendijk 15, 4201CG Gorinchem",
        sourceName: "PDOK Locatieserver",
        sourceUrl: "https://api.pdok.nl/bzk/locatieserver/search/v3_1/lookup?id=adr-test-langendijk-15",
        retrievedAt: "2026-12-25T12:00:00.000Z",
        citationExcerpt: "PDOK Locatieserver geeft dit testadres weer.",
      },
      municipality: {
        value: "Gorinchem",
        sourceName: "PDOK Locatieserver",
        sourceUrl: "https://api.pdok.nl/bzk/locatieserver/search/v3_1/lookup?id=adr-test-langendijk-15",
        retrievedAt: "2026-12-25T12:00:00.000Z",
        citationExcerpt: "PDOK Locatieserver noemt Gorinchem als gemeente voor dit testadres.",
      },
      floorAreaSqm: {
        value: "147 m²",
        sourceName: "BAG · PDOK OGC API",
        sourceUrl: "https://api.pdok.nl/kadaster/bag/ogc/v2/collections/verblijfsobject/items?f=json",
        retrievedAt: "2026-12-25T12:00:00.000Z",
        citationExcerpt: "BAG test-verblijfsobject heeft een geregistreerde oppervlakte van 147 m².",
      },
      buildYear: {
        value: "1915",
        sourceName: "BAG · PDOK OGC API",
        sourceUrl: "https://api.pdok.nl/kadaster/bag/ogc/v2/collections/pand/items/test-pand?f=json",
        retrievedAt: "2026-12-25T12:00:00.000Z",
        citationExcerpt: "BAG test-pand heeft het geregistreerde bouwjaar 1915.",
      },
      usePurposes: {
        value: "woonfunctie",
        sourceName: "BAG · PDOK OGC API",
        sourceUrl: "https://api.pdok.nl/kadaster/bag/ogc/v2/collections/verblijfsobject/items?f=json",
        retrievedAt: "2026-12-25T12:00:00.000Z",
        citationExcerpt: "BAG test-verblijfsobject noemt gebruiksdoel woonfunctie.",
      },
      buildingStatus: {
        value: "Pand in gebruik",
        sourceName: "BAG · PDOK OGC API",
        sourceUrl: "https://api.pdok.nl/kadaster/bag/ogc/v2/collections/pand/items/test-pand?f=json",
        retrievedAt: "2026-12-25T12:00:00.000Z",
        citationExcerpt: "BAG test-pand heeft de status Pand in gebruik.",
      },
    },
    criteria: [
      { key: "energy_label", label: "Energielabel bij voorkeur A", status: "unknown" },
      { key: "a1_location", label: "Uitstekende of A1-locatie", status: "unknown" },
      { key: "transformation", label: "Splitsen of transformeren", status: "unknown" },
      { key: "permit_renovation", label: "Gemeentelijke vergunningbereidheid", status: "unknown" },
      { key: "apartment_rental_sale", label: "Appartementen verhuurbaar of verkoopbaar", status: "unknown" },
      { key: "parking", label: "Parkeergelegenheid", status: "unknown" },
      {
        key: "floor_area",
        label: "Circa 250 m² of meer",
        status: "mismatch",
        evidence: {
          value: "147 m²",
          sourceName: "BAG · PDOK OGC API",
          sourceUrl: "https://api.pdok.nl/kadaster/bag/ogc/v2/collections/verblijfsobject/items?f=json",
          retrievedAt: "2026-12-25T12:00:00.000Z",
          citationExcerpt: "BAG test-verblijfsobject heeft een geregistreerde oppervlakte van 147 m².",
        },
      },
      { key: "use_restrictions", label: "Geen gebruiksbeperking of bijzondere regels", status: "unknown" },
      { key: "historic", label: "Historisch of monumentaal", status: "unknown" },
      { key: "waterfront", label: "Aan zee, water of gracht", status: "unknown" },
      { key: "view", label: "Uitzicht", status: "unknown" },
    ],
    score: { positivePoints: 0, knownCriteria: 1, totalCriteria: 11 },
  }],
};

export function useLookupPropertyEnrichment() {
  return useMutation({
    mutationFn: async ({ data }: { data: PropertyEnrichmentRequest }) => {
      const testWindow = window as unknown as { __propertyEnrichmentCalls?: string[] };
      testWindow.__propertyEnrichmentCalls ??= [];
      testWindow.__propertyEnrichmentCalls.push(data.query);
      await Promise.resolve();
      if (data.query === "Gorinchem") {
        return {
          status: "matched",
          message: "PDOK heeft een officiële woonplaatsvermelding gevonden. Dit is geen vastgoedaanbod.",
          searchScope: "area",
          areaSummaries: [{
            kind: "place",
            name: "Gorinchem",
            municipality: "Gorinchem",
            province: "Zuid-Holland",
            sourceName: "PDOK Locatieserver",
            sourceUrl: "https://api.pdok.nl/bzk/locatieserver/search/v3_1/lookup?id=woonplaats-test-gorinchem",
            retrievedAt: "2026-12-26T12:00:00.000Z",
            citationExcerpt: "PDOK Locatieserver geeft de woonplaats weer als: Gorinchem, Gorinchem, Zuid-Holland.",
          }],
          sourceStates: [
            { provider: "PDOK Locatieserver", status: "active", message: "De woonplaats komt uit PDOK." },
            { provider: "BAG · PDOK OGC API", status: "not_checked", message: "Bij een plaatszoekopdracht is BAG niet geraadpleegd; er zijn geen voorbeeldpanden getoond." },
          ],
          results: [],
        } satisfies PropertyEnrichmentResponse;
      }
      if (data.query === "PDOK-service-onbereikbaar") {
        return {
          status: "unavailable",
          message: "PDOK/BAG is tijdelijk niet bereikbaar; er zijn geen objectgegevens opgehaald.",
          searchScope: "address",
          areaSummaries: [],
          sourceStates: [
            { provider: "PDOK Locatieserver", status: "unavailable", message: "De adresdienst antwoordt tijdelijk niet." },
            { provider: "BAG · PDOK OGC API", status: "unavailable", message: "De BAG-dienst antwoordt tijdelijk niet." },
          ],
          results: [],
        } satisfies PropertyEnrichmentResponse;
      }
      if (data.query === "Het Gooi") {
        return {
          status: "empty",
          message: "PDOK vond geen exacte Nederlandse plaats of straat; er zijn geen objecten verzonnen.",
          searchScope: "area",
          areaSummaries: [],
          sourceStates: [
            { provider: "PDOK Locatieserver", status: "empty", message: "Geen exacte plaatsmatch." },
            { provider: "BAG · PDOK OGC API", status: "not_checked", message: "Geen BAG-adres bevestigd." },
          ],
          results: [],
        } satisfies PropertyEnrichmentResponse;
      }
      if (data.query === "PDOK-storing") throw new Error("fixture_upstream_unavailable");
      return enrichmentFixture;
    },
  });
}
