import { createHash } from "node:crypto";
import { z } from "zod";

const LOCATIONSERVER_DOCUMENTATION =
  "https://api.pdok.nl/bzk/locatieserver/search/v3_1/free";
const BAG_COLLECTIONS =
  "https://api.pdok.nl/kadaster/bag/ogc/v2/collections";
const BAG_ROOT = new URL("https://api.pdok.nl/kadaster/bag/ogc/v2/");
const MAX_RESULTS = 3;
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 1_000;
const UPSTREAM_TIMEOUT_MS = 12_000;

const locationResponseSchema = z.object({
  response: z.object({
    docs: z.array(z.object({
      weergavenaam: z.string().min(1),
      gemeentenaam: z.string().min(1),
      nummeraanduiding_id: z.string().regex(/^\d{16}$/u),
      adresseerbaarobject_id: z.string().regex(/^\d{16}$/u),
      id: z.string().optional(),
    }).passthrough()),
  }),
});

const bagFeatureCollectionSchema = z.object({
  features: z.array(z.object({
    properties: z.object({
      identificatie: z.string().optional(),
      oppervlakte: z.number().finite().nonnegative().nullable().optional(),
      gebruiksdoel: z.string().nullable().optional(),
      status: z.string().nullable().optional(),
      "pand.href": z.array(z.string()).optional(),
    }).passthrough(),
  }).passthrough()),
}).passthrough();

const bagPandSchema = z.object({
  properties: z.object({
    aantal_verblijfsobjecten: z.number().int().positive().nullable().optional(),
    bouwjaar: z.number().int().min(1000).max(3000).nullable().optional(),
    status: z.string().nullable().optional(),
  }).passthrough(),
}).passthrough();

type Evidence = {
  value: string;
  sourceName: string;
  sourceUrl: string;
  retrievedAt: string;
  citationExcerpt: string;
};
type CriterionKey =
  | "energy_label"
  | "a1_location"
  | "transformation"
  | "permit_renovation"
  | "apartment_rental_sale"
  | "parking"
  | "floor_area"
  | "use_restrictions"
  | "historic"
  | "waterfront"
  | "view";
type Criterion = {
  key: CriterionKey;
  label: string;
  status: "match" | "mismatch" | "unknown";
  evidence?: Evidence;
};
export type PropertyEnrichmentItem = {
  address: string;
  municipality: string;
  askingPriceEur: null;
  floorAreaSqm: number | null;
  energyLabel: null;
  wozValueEur: null;
  buildYear: number | null;
  usePurposes: string[];
  buildingStatus: string | null;
  evidence: Record<string, Evidence>;
  criteria: Criterion[];
  score: { positivePoints: number; knownCriteria: number; totalCriteria: 11 };
};
export type PropertyEnrichmentResponse = {
  status: "matched" | "multiple" | "empty" | "unavailable" | "unsupported";
  message: string;
  sourceStates: {
    provider: string;
    status: "active" | "empty" | "unavailable" | "partial" | "not_checked";
    message: string;
  }[];
  results: PropertyEnrichmentItem[];
};

type Fetcher = typeof fetch;
type Now = () => Date;
type CachedResponse = { expiresAt: number; result: PropertyEnrichmentResponse };

const criterionLabels: Record<CriterionKey, string> = {
  energy_label: "Energielabel bij voorkeur A",
  a1_location: "Uitstekende of A1-locatie",
  transformation: "Splitsen of transformeren",
  permit_renovation: "Gemeentelijke vergunningbereidheid",
  apartment_rental_sale: "Appartementen verhuurbaar of verkoopbaar",
  parking: "Parkeergelegenheid",
  floor_area: "Circa 250 m² of meer",
  use_restrictions: "Geen gebruiksbeperking of bijzondere regels",
  historic: "Historisch of monumentaal",
  waterfront: "Aan zee, water of gracht",
  view: "Uitzicht",
};

function normalizedQuery(query: string): string {
  return query.normalize("NFKC").trim().toLocaleLowerCase("nl-NL").replace(/\s+/gu, " ");
}

function normalizedAddress(value: string): string {
  return value.normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("nl-NL")
    .replace(/\b\d{4}\s?[a-z]{2}\b/gu, " ")
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .trim()
    .replace(/\s+/gu, " ");
}

function cacheKey(query: string): string {
  return createHash("sha256").update(normalizedQuery(query)).digest("hex");
}

function isWebUrl(query: string): boolean {
  try {
    const parsed = new URL(query);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function evidence(
  value: string,
  sourceName: string,
  sourceUrl: string,
  retrievedAt: string,
  citationExcerpt: string,
): Evidence {
  return { value, sourceName, sourceUrl, retrievedAt, citationExcerpt };
}

function locationRecordUrl(id: string | undefined): string {
  if (!id || !/^[A-Za-z0-9_-]{1,100}$/u.test(id)) return LOCATIONSERVER_DOCUMENTATION;
  const url = new URL("https://api.pdok.nl/bzk/locatieserver/search/v3_1/lookup");
  url.searchParams.set("id", id);
  return url.toString();
}

async function readJson(fetcher: Fetcher, url: URL, signal: AbortSignal): Promise<unknown> {
  const response = await fetcher(url, { method: "GET", signal, redirect: "error" });
  if (!response.ok) throw new Error("public_source_unavailable");
  return response.json();
}

function unknownCriterion(key: CriterionKey): Criterion {
  return { key, label: criterionLabels[key], status: "unknown" };
}

function buildCriteria(
  floorAreaSqm: number | null,
  floorAreaEvidence?: Evidence,
  wholeResidentialBuilding = false,
): Criterion[] {
  const criteria: Criterion[] = [
    unknownCriterion("energy_label"),
    unknownCriterion("a1_location"),
    unknownCriterion("transformation"),
    unknownCriterion("permit_renovation"),
    unknownCriterion("apartment_rental_sale"),
    unknownCriterion("parking"),
  ];
  if (floorAreaSqm === null || !floorAreaEvidence || !wholeResidentialBuilding) {
    criteria.push(unknownCriterion("floor_area"));
  } else {
    criteria.push({
      key: "floor_area",
      label: criterionLabels.floor_area,
      status: floorAreaSqm >= 250 ? "match" : "mismatch",
      evidence: floorAreaEvidence,
    });
  }
  criteria.push(
    unknownCriterion("use_restrictions"),
    unknownCriterion("historic"),
    unknownCriterion("waterfront"),
    unknownCriterion("view"),
  );
  return criteria;
}

function itemFromLocation(
  location: z.infer<typeof locationResponseSchema>["response"]["docs"][number],
  retrievedAt: string,
): PropertyEnrichmentItem {
  const sourceUrl = locationRecordUrl(location.id);
  const addressEvidence = evidence(
    location.weergavenaam,
    "PDOK Locatieserver",
    sourceUrl,
    retrievedAt,
    `PDOK Locatieserver geeft het adres weer als: ${location.weergavenaam}.`,
  );
  const municipalityEvidence = evidence(
    location.gemeentenaam,
    "PDOK Locatieserver",
    sourceUrl,
    retrievedAt,
    `PDOK Locatieserver noemt de gemeente ${location.gemeentenaam}.`,
  );
  return {
    address: location.weergavenaam,
    municipality: location.gemeentenaam,
    askingPriceEur: null,
    floorAreaSqm: null,
    energyLabel: null,
    wozValueEur: null,
    buildYear: null,
    usePurposes: [],
    buildingStatus: null,
    evidence: { address: addressEvidence, municipality: municipalityEvidence },
    criteria: buildCriteria(null),
    score: { positivePoints: 0, knownCriteria: 0, totalCriteria: 11 },
  };
}

function safeBagItemUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol !== "https:" ||
      parsed.hostname !== BAG_ROOT.hostname ||
      !parsed.pathname.startsWith(`${BAG_ROOT.pathname}collections/`)
    ) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function addBagEvidence(
  item: PropertyEnrichmentItem,
  addressId: string,
  retrievedAt: string,
  fetcher: Fetcher,
): Promise<"active" | "empty" | "unavailable" | "partial"> {
  const vboUrl = new URL(`${BAG_COLLECTIONS}/verblijfsobject/items`);
  vboUrl.searchParams.set("filter", `identificatie='${addressId}'`);
  vboUrl.searchParams.set("filter-lang", "cql2-text");
  vboUrl.searchParams.set("f", "json");

  let vbo: z.infer<typeof bagFeatureCollectionSchema>;
  try {
    const body = await readJson(fetcher, vboUrl, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS));
    vbo = bagFeatureCollectionSchema.parse(body);
  } catch {
    return "unavailable";
  }
  const properties = vbo.features[0]?.properties;
  if (!properties) return "empty";

  const vboEvidenceUrl = vboUrl.toString();
  if (typeof properties.oppervlakte === "number") {
    item.floorAreaSqm = properties.oppervlakte;
    item.evidence.floorAreaSqm = evidence(
      `${properties.oppervlakte} m²`,
      "BAG · PDOK OGC API",
      vboEvidenceUrl,
      retrievedAt,
      `BAG-verblijfsobject ${properties.identificatie ?? addressId} heeft een oppervlakte van ${properties.oppervlakte} m².`,
    );
  }
  const usePurposes = typeof properties.gebruiksdoel === "string"
    ? properties.gebruiksdoel.split(",").map((value) => value.trim()).filter(Boolean)
    : [];
  item.usePurposes = usePurposes;
  let wholeResidentialBuilding = false;
  if (usePurposes.length > 0) {
    item.evidence.usePurposes = evidence(
      usePurposes.join(", "),
      "BAG · PDOK OGC API",
      vboEvidenceUrl,
      retrievedAt,
      `BAG-verblijfsobject ${properties.identificatie ?? addressId} noemt gebruiksdoel: ${usePurposes.join(", ")}.`,
    );
  }

  let bagState: "active" | "partial" = "active";
  const pandHref = properties["pand.href"]?.[0];
  const pandUrl = pandHref ? safeBagItemUrl(pandHref) : null;
  if (pandUrl) {
    try {
      const pand = bagPandSchema.parse(await readJson(fetcher, pandUrl, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)));
      const pandProperties = pand.properties;
      wholeResidentialBuilding =
        usePurposes.includes("woonfunctie") &&
        pandProperties.aantal_verblijfsobjecten === 1;
      if (typeof pandProperties.bouwjaar === "number") {
        item.buildYear = pandProperties.bouwjaar;
        item.evidence.buildYear = evidence(
          String(pandProperties.bouwjaar),
          "BAG · PDOK OGC API",
          pandUrl.toString(),
          retrievedAt,
          `BAG-pand ${pandProperties.bouwjaar} is geregistreerd als bouwjaar.`,
        );
      }
      if (typeof pandProperties.status === "string" && pandProperties.status.length > 0) {
        item.buildingStatus = pandProperties.status;
        item.evidence.buildingStatus = evidence(
          pandProperties.status,
          "BAG · PDOK OGC API",
          pandUrl.toString(),
          retrievedAt,
          `BAG-pandstatus: ${pandProperties.status}.`,
        );
      }
    } catch {
      bagState = "partial";
    }
  } else {
    bagState = "partial";
  }

  const floorAreaEvidence = item.evidence.floorAreaSqm;
  item.criteria = buildCriteria(item.floorAreaSqm, floorAreaEvidence, wholeResidentialBuilding);
  const knownCriteria = item.criteria.filter((criterion) => criterion.status !== "unknown").length;
  const positivePoints = item.criteria.filter((criterion) => criterion.status === "match").length;
  item.score = { positivePoints, knownCriteria, totalCriteria: 11 };
  return bagState;
}

function buildUnsupportedResult(): PropertyEnrichmentResponse {
  return {
    status: "unsupported",
    message: "Links worden niet opgehaald. Vul een Nederlands adres of plaats in; er wordt geen aanbodpagina bezocht.",
    sourceStates: [
      { provider: "PDOK Locatieserver", status: "not_checked", message: "Niet aangeroepen voor een webadres." },
      { provider: "BAG · PDOK OGC API", status: "not_checked", message: "Niet aangeroepen zonder gevonden BAG-adres." },
    ],
    results: [],
  };
}

async function fetchEnrichment(
  query: string,
  fetcher: Fetcher,
  now: Now,
): Promise<PropertyEnrichmentResponse> {
  if (isWebUrl(query.trim())) return buildUnsupportedResult();

  const searchUrl = new URL(LOCATIONSERVER_DOCUMENTATION);
  searchUrl.searchParams.set("q", query.trim());
  searchUrl.searchParams.set("fq", "type:adres");
  searchUrl.searchParams.set("rows", String(MAX_RESULTS));

  let locations: z.infer<typeof locationResponseSchema>;
  try {
    locations = locationResponseSchema.parse(
      await readJson(fetcher, searchUrl, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)),
    );
  } catch {
    return {
      status: "unavailable",
      message: "PDOK Locatieserver is tijdelijk niet bereikbaar. Dit is geen lege zoekuitkomst; probeer later opnieuw.",
      sourceStates: [
        { provider: "PDOK Locatieserver", status: "unavailable", message: "Openbare adresdienst gaf geen bruikbaar antwoord." },
        { provider: "BAG · PDOK OGC API", status: "not_checked", message: "Niet aangeroepen omdat adresresolutie niet lukte." },
      ],
      results: [],
    };
  }

  const queryAddress = normalizedAddress(query);
  const exactAddressMatches = locations.response.docs.filter(
    (doc) => normalizedAddress(doc.weergavenaam) === queryAddress,
  );
  const docs = (exactAddressMatches.length === 1 ? exactAddressMatches : locations.response.docs)
    .slice(0, MAX_RESULTS);
  if (docs.length === 0) {
    return {
      status: "empty",
      message: "PDOK vond geen adresresultaat. Er is geen aanbod gezocht of bevestigd.",
      sourceStates: [
        { provider: "PDOK Locatieserver", status: "empty", message: "De openbare adresdienst gaf geen adressen terug." },
        { provider: "BAG · PDOK OGC API", status: "not_checked", message: "Niet aangeroepen omdat geen adres is gevonden." },
      ],
      results: [],
    };
  }

  const retrievedAt = now().toISOString();
  const results = docs.map((doc) => itemFromLocation(doc, retrievedAt));
  const bagStates: ("active" | "empty" | "unavailable" | "partial")[] = [];
  for (const [index, doc] of docs.entries()) {
    bagStates.push(await addBagEvidence(results[index]!, doc.adresseerbaarobject_id, retrievedAt, fetcher));
  }
  const activeBagCount = bagStates.filter((state) => state === "active").length;
  const emptyBagCount = bagStates.filter((state) => state === "empty").length;
  const bagStatus = activeBagCount === bagStates.length
    ? "active"
    : activeBagCount > 0 || bagStates.includes("partial")
      ? "partial"
      : emptyBagCount === bagStates.length
        ? "empty"
        : "unavailable";

  return {
    status: results.length === 1 ? "matched" : "multiple",
    message: results.length === 1
      ? "BAG-adresgegevens gevonden. Dit zijn geen te-koop- of verhuurmeldingen; onbekende gegevens tellen niet mee."
      : "Meerdere BAG-adressen gevonden. Kies een adres; dit zijn geen te-koop- of verhuurmeldingen.",
    sourceStates: [
      { provider: "PDOK Locatieserver", status: "active", message: "Adres en gemeente zijn uit de openbare PDOK-adresdienst gelezen." },
      {
        provider: "BAG · PDOK OGC API",
        status: bagStatus,
        message: bagStatus === "active"
          ? "BAG-oppervlakte, gebruiksdoel en pandgegevens zijn beschikbaar waar de registratie ze bevat."
          : bagStatus === "partial"
            ? "Een deel van de BAG-gegevens ontbreekt of is tijdelijk niet bereikbaar; ontbrekende velden blijven onbekend."
            : bagStatus === "empty"
              ? "De BAG-dienst gaf geen verblijfsobject terug voor de gevonden adressen."
              : "BAG-detailgegevens zijn tijdelijk niet beschikbaar; adresgegevens blijven apart zichtbaar.",
      },
    ],
    results,
  };
}

export function createPropertyEnrichmentLookup(options: {
  fetcher?: Fetcher;
  now?: Now;
  cacheTtlMs?: number;
} = {}) {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => new Date());
  const cacheTtlMs = options.cacheTtlMs ?? CACHE_TTL_MS;
  const cache = new Map<string, CachedResponse>();

  return async (query: string): Promise<PropertyEnrichmentResponse> => {
    const key = cacheKey(query);
    const nowMs = now().getTime();
    const existing = cache.get(key);
    if (existing && existing.expiresAt > nowMs) return existing.result;
    if (existing) cache.delete(key);

    const result = await fetchEnrichment(query, fetcher, now);
    const effectiveTtl = result.status === "unavailable"
      ? Math.min(cacheTtlMs, 30_000)
      : cacheTtlMs;
    cache.set(key, { expiresAt: nowMs + effectiveTtl, result });
    if (cache.size > MAX_CACHE_ENTRIES) {
      for (const [entryKey, value] of cache) {
        if (value.expiresAt <= nowMs || cache.size > MAX_CACHE_ENTRIES) cache.delete(entryKey);
        if (cache.size <= MAX_CACHE_ENTRIES) break;
      }
    }
    return result;
  };
}

export const lookupPropertyEnrichment = createPropertyEnrichmentLookup();
