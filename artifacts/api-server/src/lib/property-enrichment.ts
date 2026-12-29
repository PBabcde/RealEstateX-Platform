import { createHash } from "node:crypto";
import { z } from "zod";

const LOCATIONSERVER_DOCUMENTATION =
  "https://api.pdok.nl/bzk/locatieserver/search/v3_1/free";
const BAG_COLLECTIONS =
  "https://api.pdok.nl/kadaster/bag/ogc/v2/collections";
const BAG_ROOT = new URL("https://api.pdok.nl/kadaster/bag/ogc/v2/");
const EP_ONLINE_ROOT = "https://public.ep-online.nl/api/v5/PandEnergielabel/AdresseerbaarObject";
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
      buurtcode: z.string().regex(/^BU\d{8}$/u).nullable().optional(),
      id: z.string().optional(),
    }).passthrough()),
  }),
});
const areaLocationResponseSchema = z.object({
  response: z.object({
    docs: z.array(z.object({
      weergavenaam: z.string().min(1),
      id: z.string().optional(),
      woonplaatsnaam: z.string().nullable().optional(),
      gemeentenaam: z.string().nullable().optional(),
      provincienaam: z.string().nullable().optional(),
      straatnaam: z.string().nullable().optional(),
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
const epOnlineResponseSchema = z.array(z.object({
  Energieklasse: z.string().trim().min(1).nullable().optional(),
  Geldig_tot: z.string().nullable().optional(),
}).passthrough());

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
  | "use_restrictions";
type Criterion = {
  key: CriterionKey;
  label: string;
  status: "match" | "mismatch" | "unknown";
  evidence?: Evidence;
};

const cbsAreaResponseSchema = z.object({
  value: z.array(z.object({
    WijkenEnBuurten: z.string(),
    SoortRegio_2: z.string().nullable().optional(),
    Gemeentenaam_1: z.string().nullable().optional(),
    AantalInwoners_5: z.number().int().nullable().optional(),
    Woningvoorraad_35: z.number().int().nullable().optional(),
    GemiddeldeWOZWaardeVanWoningen_39: z.number().finite().nullable().optional(),
    PercentageMeergezinswoning_45: z.number().finite().nullable().optional(),
    MateVanStedelijkheid_120: z.number().int().nullable().optional(),
  }).passthrough()),
});
export type PropertyEnrichmentItem = {
  address: string;
  municipality: string;
  askingPriceEur: null;
  floorAreaSqm: number | null;
  energyLabel: string | null;
  wozValueEur: null;
  buildYear: number | null;
  usePurposes: string[];
  buildingStatus: string | null;
  evidence: Record<string, Evidence>;
  criteria: Criterion[];
  score: { positivePoints: number; knownCriteria: number; totalCriteria: 8 };
};
export type PropertyEnrichmentResponse = {
  status: "matched" | "multiple" | "empty" | "unavailable" | "unsupported";
  message: string;
  searchScope: "address" | "street" | "area" | "unsupported";
  areaSummaries: {
    kind: "street" | "place" | "municipality" | "province";
    name: string;
    municipality: string | null;
    province: string | null;
    sourceName: string;
    sourceUrl: string;
    retrievedAt: string;
    citationExcerpt: string;
  }[];
  sourceStates: {
    provider: string;
      status: "active" | "empty" | "unavailable" | "partial" | "not_checked" | "not_configured";
    message: string;
  }[];
  results: PropertyEnrichmentItem[];
};

type Fetcher = typeof fetch;
type Now = () => Date;
type CachedResponse = { expiresAt: number; result: PropertyEnrichmentResponse };
type AreaLookupKind = "street" | "place" | "municipality" | "province";

const AREA_LOOKUPS: Array<{ kind: AreaLookupKind; pdokType: string }> = [
  { kind: "street", pdokType: "weg" },
  { kind: "place", pdokType: "woonplaats" },
  { kind: "municipality", pdokType: "gemeente" },
  { kind: "province", pdokType: "provincie" },
];
const NON_DUTCH_OR_CUSTOM_REGIONS = new Set([
  "het gooi",
  "vlaanderen",
  "spanje",
  "spain",
  "portugal",
  "panama",
]);

const criterionLabels: Record<CriterionKey, string> = {
  energy_label: "Energielabel bij voorkeur A",
  a1_location: "Uitstekende of A1-locatie",
  transformation: "Splitsen of transformeren",
  permit_renovation: "Gemeentelijke vergunningbereidheid",
  apartment_rental_sale: "Appartementen verhuurbaar of verkoopbaar",
  parking: "Parkeergelegenheid",
  floor_area: "Circa 250 m² of meer",
  use_restrictions: "Geen gebruiksbeperking of bijzondere regels",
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

function looksLikeSpecificAddress(query: string): boolean {
  return /\b\d{1,6}[a-z]{0,2}(?:[-/]\w+)?\b/iu.test(query);
}

function normalizedAreaQuery(query: string): string {
  return query
    .replace(/\b(?:in\s+de\s+)?(?:omgeving(?:\s+van)?|centrum(?:\s+van)?|binnenstad|stad(?:\s+van)?|streek(?:\s+van)?|regio|gemeente|provincie)\b/giu, " ")
    .replace(/[,\s]+/gu, " ")
    .trim() || query.trim();
}

function areaName(doc: z.infer<typeof areaLocationResponseSchema>["response"]["docs"][number], kind: AreaLookupKind): string {
  if (kind === "street") return doc.straatnaam?.trim() || doc.weergavenaam;
  if (kind === "place") return doc.woonplaatsnaam?.trim() || doc.weergavenaam;
  if (kind === "municipality") return doc.gemeentenaam?.trim() || doc.weergavenaam.replace(/^gemeente\s+/iu, "");
  return doc.provincienaam?.trim() || doc.weergavenaam.replace(/^provincie\s+/iu, "");
}

function areaDocMatchesQuery(
  doc: z.infer<typeof areaLocationResponseSchema>["response"]["docs"][number],
  kind: AreaLookupKind,
  query: string,
): boolean {
  const name = areaName(doc, kind);
  const candidates = kind === "street"
    ? [
        name,
        doc.weergavenaam,
        doc.gemeentenaam && `${name} ${doc.gemeentenaam}`,
        doc.gemeentenaam && `${doc.gemeentenaam} ${name}`,
      ]
    : [
        name,
        doc.weergavenaam,
        doc.gemeentenaam && `${name} ${doc.gemeentenaam}`,
        doc.provincienaam && `${name} ${doc.provincienaam}`,
        doc.gemeentenaam && doc.provincienaam && `${doc.gemeentenaam} ${doc.provincienaam}`,
      ];
  const normalized = normalizedAddress(query);
  return candidates.some((candidate) => candidate && normalizedAddress(candidate) === normalized);
}

function areaSummaryFromDoc(
  doc: z.infer<typeof areaLocationResponseSchema>["response"]["docs"][number],
  kind: AreaLookupKind,
  retrievedAt: string,
): PropertyEnrichmentResponse["areaSummaries"][number] {
  const name = areaName(doc, kind);
  return {
    kind,
    name,
    municipality: doc.gemeentenaam ?? (kind === "municipality" ? name : null),
    province: doc.provincienaam ?? (kind === "province" ? name : null),
    sourceName: "PDOK Locatieserver",
    sourceUrl: locationRecordUrl(doc.id),
    retrievedAt,
    citationExcerpt: `PDOK Locatieserver geeft ${kind === "street" ? "de straat" : kind === "place" ? "de woonplaats" : kind === "municipality" ? "de gemeente" : "de provincie"} weer als: ${doc.weergavenaam}.`,
  };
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
  energyLabel: string | null = null,
  energyLabelEvidence?: Evidence,
): Criterion[] {
  const criteria: Criterion[] = [
    energyLabel === null || !energyLabelEvidence
      ? unknownCriterion("energy_label")
      : {
          key: "energy_label",
          label: criterionLabels.energy_label,
          status: /^a(?:\+{1,3})?$/iu.test(energyLabel) ? "match" : /^[b-g]$/iu.test(energyLabel) ? "mismatch" : "unknown",
          evidence: energyLabelEvidence,
        },
    unknownCriterion("a1_location"),
    unknownCriterion("transformation"),
    unknownCriterion("permit_renovation"),
    unknownCriterion("apartment_rental_sale"),
    unknownCriterion("parking"),
  ];
  if (floorAreaSqm === null || !floorAreaEvidence) {
    criteria.push(unknownCriterion("floor_area"));
  } else {
    criteria.push({
      key: "floor_area",
      label: criterionLabels.floor_area,
      status: floorAreaSqm >= 250 ? "match" : "mismatch",
      evidence: floorAreaEvidence,
    });
  }
  criteria.push(unknownCriterion("use_restrictions"));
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
    score: { positivePoints: 0, knownCriteria: 0, totalCriteria: 8 },
  };
}

async function addCbsAreaEvidence(
  item: PropertyEnrichmentItem,
  buurtcode: string | null | undefined,
  retrievedAt: string,
  fetcher: Fetcher,
): Promise<"active" | "empty" | "unavailable" | "not_checked"> {
  if (!buurtcode || !/^BU\d{8}$/u.test(buurtcode)) return "not_checked";
  const url = new URL("https://opendata.cbs.nl/ODataApi/OData/86165NED/TypedDataSet");
  url.searchParams.set("$filter", `WijkenEnBuurten eq '${buurtcode}'`);
  url.searchParams.set("$select", [
    "WijkenEnBuurten",
    "SoortRegio_2",
    "Gemeentenaam_1",
    "AantalInwoners_5",
    "Woningvoorraad_35",
    "GemiddeldeWOZWaardeVanWoningen_39",
    "PercentageMeergezinswoning_45",
    "MateVanStedelijkheid_120",
  ].join(","));
  url.searchParams.set("$top", "1");
  try {
    const body = cbsAreaResponseSchema.parse(
      await readJson(fetcher, url, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)),
    );
    const row = body.value.find((entry) => entry.WijkenEnBuurten.trim() === buurtcode);
    if (!row) return "empty";
    const municipality = row.Gemeentenaam_1?.trim() || item.municipality;
    const facts = [
      `gemeente ${municipality}`,
      row.AantalInwoners_5 == null ? null : `${row.AantalInwoners_5} inwoners`,
      row.Woningvoorraad_35 == null ? null : `${row.Woningvoorraad_35} woningen`,
      row.GemiddeldeWOZWaardeVanWoningen_39 == null
        ? null
        : `CBS-buurtgemiddelde WOZ €${Math.round(row.GemiddeldeWOZWaardeVanWoningen_39 * 1_000).toLocaleString("nl-NL")} (geen individuele WOZ-waarde)`,
      row.PercentageMeergezinswoning_45 == null
        ? null
        : `${row.PercentageMeergezinswoning_45}% meergezinswoningen`,
      row.MateVanStedelijkheid_120 == null
        ? null
        : `stedelijkheidscategorie ${row.MateVanStedelijkheid_120}`,
    ].filter((value): value is string => Boolean(value));
    if (facts.length <= 1) return "empty";
    item.evidence.cbsAreaContext = evidence(
      facts.slice(1).join(" · "),
      "CBS StatLine · Kerncijfers wijken en buurten 2025",
      url.toString(),
      retrievedAt,
      `CBS StatLine tabel 86165NED koppelt buurt ${buurtcode} aan ${facts.join("; ")}. Gebiedsstatistiek voor 2025; de gemiddelde WOZ is geen taxatie of individuele objectwaarde.`,
    );
    return "active";
  } catch {
    return "unavailable";
  }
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
  item.criteria = buildCriteria(item.floorAreaSqm, floorAreaEvidence, item.energyLabel, item.evidence.energyLabel);
  const knownCriteria = item.criteria.filter((criterion) => criterion.status !== "unknown").length;
  const positivePoints = item.criteria.filter((criterion) => criterion.status === "match").length;
  item.score = { positivePoints, knownCriteria, totalCriteria: 8 };
  return bagState;
}

async function addEpOnlineEvidence(
  item: PropertyEnrichmentItem,
  addressableObjectId: string,
  retrievedAt: string,
  fetcher: Fetcher,
  apiKey: string | null,
  now: Now,
): Promise<{ status: PropertyEnrichmentResponse["sourceStates"][number]["status"]; message: string }> {
  if (!apiKey?.trim()) {
    return {
      status: "not_configured",
      message: "EP-Online is niet aangeroepen: EP_ONLINE_API_KEY ontbreekt. Het energielabel blijft onbekend.",
    };
  }
  if (!/^\d{16}$/u.test(addressableObjectId)) {
    return { status: "not_checked", message: "Er is geen geldig BAG-adresseerbaar-object-ID voor EP-Online." };
  }
  try {
    const url = new URL(`${EP_ONLINE_ROOT}/${encodeURIComponent(addressableObjectId)}`);
    const response = await fetcher(url, {
      method: "GET",
      headers: { Authorization: apiKey },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      redirect: "error",
    });
    if (!response.ok) {
      return {
        status: "unavailable",
        message: `EP-Online gaf HTTP ${response.status}; het energielabel blijft onbekend.`,
      };
    }
    const parsed = epOnlineResponseSchema.safeParse(await response.json());
    if (!parsed.success) {
      return { status: "unavailable", message: "EP-Online gaf geen herkenbaar energielabelantwoord; het label blijft onbekend." };
    }
    const first = parsed.data.find((record) => record.Energieklasse?.trim());
    if (!first?.Energieklasse) {
      return { status: "empty", message: "EP-Online heeft voor dit BAG-object geen energielabel teruggegeven." };
    }
    if (first.Geldig_tot) {
      const expiresAt = Date.parse(first.Geldig_tot);
      if (Number.isFinite(expiresAt) && expiresAt < now().getTime()) {
        return { status: "empty", message: "EP-Online-record is verlopen; het huidige energielabel blijft onbekend." };
      }
    }
    const sourceUrl = url.toString();
    const validity = first.Geldig_tot ? ` Geldig tot ${first.Geldig_tot}.` : "";
    item.energyLabel = first.Energieklasse.trim().toUpperCase();
    item.evidence.energyLabel = evidence(
      item.energyLabel,
      "EP-Online",
      sourceUrl,
      retrievedAt,
      `EP-Online registreert energielabel ${item.energyLabel}.${validity}`,
    );
    item.criteria = buildCriteria(item.floorAreaSqm, item.evidence.floorAreaSqm, item.energyLabel, item.evidence.energyLabel);
    const knownCriteria = item.criteria.filter((criterion) => criterion.status !== "unknown").length;
    const positivePoints = item.criteria.filter((criterion) => criterion.status === "match").length;
    item.score = { positivePoints, knownCriteria, totalCriteria: 8 };
    return { status: "active", message: "EP-Online heeft een energielabel met bronbewijs teruggegeven." };
  } catch {
    return { status: "unavailable", message: "EP-Online is niet bereikbaar of liep vast; het energielabel blijft onbekend." };
  }
}

function buildUnsupportedResult(): PropertyEnrichmentResponse {
  return {
    status: "unsupported",
    message: "Links worden niet opgehaald. Vul een Nederlands adres of plaats in; er wordt geen aanbodpagina bezocht.",
    searchScope: "unsupported",
    areaSummaries: [],
    sourceStates: [
      { provider: "PDOK Locatieserver", status: "not_checked", message: "Niet aangeroepen voor een webadres." },
      { provider: "BAG · PDOK OGC API", status: "not_checked", message: "Niet aangeroepen zonder gevonden BAG-adres." },
      { provider: "EP-Online", status: "not_checked", message: "Niet aangeroepen voor een webadres; er is geen adresobject gekozen." },
      { provider: "CBS StatLine", status: "not_checked", message: "Niet aangeroepen zonder vastgesteld BAG-buurtnummer." },
    ],
    results: [],
  };
}

async function fetchAreaSummary(
  query: string,
  fetcher: Fetcher,
  now: Now,
): Promise<PropertyEnrichmentResponse> {
  const areaQuery = normalizedAreaQuery(query);
  const lookups = await Promise.allSettled(AREA_LOOKUPS.map(async ({ kind, pdokType }) => {
    const url = new URL(LOCATIONSERVER_DOCUMENTATION);
    url.searchParams.set("q", areaQuery);
    url.searchParams.set("fq", `type:${pdokType}`);
    url.searchParams.set("rows", String(MAX_RESULTS));
    const body = areaLocationResponseSchema.parse(
      await readJson(fetcher, url, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)),
    );
    return { kind, docs: body.response.docs };
  }));
  const successful = lookups.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
  const failedCount = lookups.length - successful.length;
  const exactAreaMatches = successful.flatMap(({ kind, docs }) => kind === "street"
    ? []
    : docs.filter((doc) => areaDocMatchesQuery(doc, kind, areaQuery)).map((doc) => ({ kind, doc })));

  let matched: Array<{ kind: AreaLookupKind; doc: z.infer<typeof areaLocationResponseSchema>["response"]["docs"][number] }> = [];
  if (exactAreaMatches.length > 0) {
    const priority: Record<AreaLookupKind, number> = { place: 0, municipality: 1, province: 2, street: 3 };
    const bestPriority = Math.min(...exactAreaMatches.map(({ kind }) => priority[kind]));
    matched = exactAreaMatches.filter(({ kind }) => priority[kind] === bestPriority);
  } else if (!NON_DUTCH_OR_CUSTOM_REGIONS.has(normalizedAddress(areaQuery))) {
    matched = successful.flatMap(({ kind, docs }) => kind !== "street"
      ? []
      : docs.filter((doc) => areaDocMatchesQuery(doc, kind, areaQuery)).map((doc) => ({ kind, doc })));
  }

  const summaries = matched.slice(0, MAX_RESULTS).map(({ kind, doc }) => areaSummaryFromDoc(doc, kind, now().toISOString()));
  const searchScope = summaries[0]?.kind === "street" ? "street" : "area";
  const successfulQueries = successful.length > 0;
  const pdokStatus = failedCount === 0 ? "active" : successfulQueries ? "partial" : "unavailable";
  if (summaries.length > 0) {
    return {
      status: summaries.length === 1 ? "matched" : "multiple",
      message: searchScope === "street"
        ? "PDOK heeft straatregistraties gevonden. Er zijn geen panden, aanbiedingen of gebouwtotalen voor de straat opgehaald."
        : "PDOK heeft een officiële woonplaats-, gemeente- of provincievermelding gevonden. Dit is geen volledig gebiedsrapport of vastgoedaanbod.",
      searchScope,
      areaSummaries: summaries,
      sourceStates: [
        {
          provider: "PDOK Locatieserver",
          status: pdokStatus,
          message: failedCount === 0
            ? "De exacte straat- of gebiedsvermelding komt uit de openbare PDOK-adresdienst."
            : "Er is een PDOK-match, maar niet alle gebiedstypen konden worden gecontroleerd.",
        },
        {
          provider: "BAG · PDOK OGC API",
          status: "not_checked",
          message: "Bij een straat-, plaats- of streekzoekopdracht is BAG niet geraadpleegd; er zijn geen voorbeeldpanden als gebiedssamenvatting getoond.",
        },
        {
          provider: "EP-Online",
          status: "not_checked",
          message: "EP-Online is niet geraadpleegd omdat een gebiedsnaam geen gekozen BAG-adresseerbaar object is.",
        },
        {
          provider: "CBS StatLine",
          status: "not_checked",
          message: "CBS-buurtcijfers zijn niet geraadpleegd omdat geen exact BAG-adres met buurtcode is gekozen.",
        },
      ],
      results: [],
    };
  }

  const completelyUnavailable = !successfulQueries;
  return {
    status: completelyUnavailable || failedCount > 0 ? "unavailable" : "empty",
    message: completelyUnavailable
      ? "PDOK kon de straat- en gebiedsregisters niet raadplegen. Dit is geen lege zoekuitkomst."
      : failedCount > 0
        ? "PDOK gaf geen exacte gebiedsmatch terug en een deel van de registers was onbereikbaar; probeer later opnieuw."
        : "PDOK vond geen exacte Nederlandse straat, woonplaats, gemeente of provincie. Er zijn geen voorbeeldobjecten of aanbiedingen verzonnen.",
    searchScope: "area",
    areaSummaries: [],
    sourceStates: [
      {
        provider: "PDOK Locatieserver",
        status: completelyUnavailable ? "unavailable" : failedCount > 0 ? "partial" : "empty",
        message: completelyUnavailable
          ? "Geen van de PDOK-registertypen kon worden geraadpleegd."
          : failedCount > 0
            ? "Niet alle PDOK-registertypen konden worden geraadpleegd; een lege uitkomst is niet bevestigd."
            : "De beschikbare registertypen leverden geen exacte straat- of gebiedsmatch op.",
      },
      {
        provider: "BAG · PDOK OGC API",
        status: "not_checked",
        message: "Geen BAG-adres is bevestigd; BAG is daarom niet geraadpleegd.",
      },
      {
        provider: "EP-Online",
        status: "not_checked",
        message: "EP-Online is niet geraadpleegd omdat geen BAG-adresseerbaar object is vastgesteld.",
      },
      {
        provider: "CBS StatLine",
        status: "not_checked",
        message: "CBS-buurtcijfers zijn niet geraadpleegd omdat geen exact BAG-adres met buurtcode is gekozen.",
      },
    ],
    results: [],
  };
}

async function fetchEnrichment(
  query: string,
  fetcher: Fetcher,
  now: Now,
  epOnlineApiKey: string | null,
): Promise<PropertyEnrichmentResponse> {
  if (isWebUrl(query.trim())) return buildUnsupportedResult();
  if (!looksLikeSpecificAddress(query)) return fetchAreaSummary(query, fetcher, now);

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
      searchScope: "address",
      areaSummaries: [],
      sourceStates: [
        { provider: "PDOK Locatieserver", status: "unavailable", message: "Openbare adresdienst gaf geen bruikbaar antwoord." },
        { provider: "BAG · PDOK OGC API", status: "not_checked", message: "Niet aangeroepen omdat adresresolutie niet lukte." },
        { provider: "EP-Online", status: "not_checked", message: "Niet aangeroepen omdat adresresolutie niet lukte." },
        { provider: "CBS StatLine", status: "not_checked", message: "Niet aangeroepen omdat PDOK geen BAG-buurtcode kon bevestigen." },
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
      searchScope: "address",
      areaSummaries: [],
      sourceStates: [
        { provider: "PDOK Locatieserver", status: "empty", message: "De openbare adresdienst gaf geen adressen terug." },
        { provider: "BAG · PDOK OGC API", status: "not_checked", message: "Niet aangeroepen omdat geen adres is gevonden." },
        { provider: "EP-Online", status: "not_checked", message: "Niet aangeroepen omdat geen BAG-adresseerbaar object is gevonden." },
        { provider: "CBS StatLine", status: "not_checked", message: "Niet aangeroepen omdat geen exact adres met BAG-buurtcode is gevonden." },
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
  const epStates: Array<Awaited<ReturnType<typeof addEpOnlineEvidence>>> = [];
  for (const [index, doc] of docs.entries()) {
    epStates.push(await addEpOnlineEvidence(
      results[index]!,
      doc.adresseerbaarobject_id,
      retrievedAt,
      fetcher,
      epOnlineApiKey,
      now,
    ));
  }
  const cbsStates: Array<Awaited<ReturnType<typeof addCbsAreaEvidence>>> = [];
  for (const [index, doc] of docs.entries()) {
    cbsStates.push(await addCbsAreaEvidence(results[index]!, doc.buurtcode, retrievedAt, fetcher));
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
  const epStatus = epStates.every((state) => state.status === "active")
    ? "active"
    : epStates.some((state) => state.status === "active")
      ? "partial"
      : epStates[0]?.status ?? "not_checked";
  const cbsStatus = cbsStates.length === 0 || cbsStates.every((state) => state === "not_checked")
    ? "not_checked"
    : cbsStates.every((state) => state === "active")
      ? "active"
      : cbsStates.some((state) => state === "active")
        ? "partial"
        : cbsStates.every((state) => state === "empty")
          ? "empty"
          : "unavailable";

  return {
    status: results.length === 1 ? "matched" : "multiple",
    message: results.length === 1
      ? "BAG-adresgegevens gevonden. Dit zijn geen te-koop- of verhuurmeldingen; onbekende gegevens tellen niet mee."
      : "Meerdere BAG-adressen gevonden. Kies een adres; dit zijn geen te-koop- of verhuurmeldingen.",
    searchScope: "address",
    areaSummaries: [],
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
      {
        provider: "EP-Online",
        status: epStatus,
        message: epStates.length === 1
          ? epStates[0]!.message
          : epStatus === "active"
            ? "EP-Online heeft voor alle gekozen BAG-objecten labelgegevens met bronbewijs teruggegeven."
            : epStatus === "partial"
              ? "EP-Online heeft slechts voor een deel van de gekozen BAG-objecten labelgegevens; overige labels blijven onbekend."
              : epStates[0]?.message ?? "EP-Online is niet geraadpleegd; energielabels blijven onbekend.",
      },
      {
        provider: "CBS StatLine",
        status: cbsStatus,
        message: cbsStatus === "active"
          ? "CBS buurtcijfers zijn gekoppeld via de BAG-buurtcode; gemiddelde WOZ blijft een gebiedsgemiddelde, geen individuele objectwaarde."
          : cbsStatus === "partial"
            ? "CBS heeft buurtcijfers voor een deel van de adressen teruggegeven; overige gebiedsgegevens blijven onbekend."
            : cbsStatus === "empty"
              ? "CBS gaf voor deze buurtcode geen cijfers terug."
              : cbsStatus === "not_checked"
                ? "CBS is niet aangeroepen omdat PDOK geen buurtcode gaf."
                : "CBS buurtcijfers zijn tijdelijk niet beschikbaar; deze gebiedsgegevens blijven onbekend.",
      },
    ],
    results,
  };
}

export function createPropertyEnrichmentLookup(options: {
  fetcher?: Fetcher;
  now?: Now;
  cacheTtlMs?: number;
  epOnlineApiKey?: string | null;
} = {}) {
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => new Date());
  const cacheTtlMs = options.cacheTtlMs ?? CACHE_TTL_MS;
  const epOnlineApiKey = options.epOnlineApiKey === undefined
    ? process.env.EP_ONLINE_API_KEY ?? null
    : options.epOnlineApiKey;
  const cache = new Map<string, CachedResponse>();

  return async (query: string): Promise<PropertyEnrichmentResponse> => {
    const key = cacheKey(query);
    const nowMs = now().getTime();
    const existing = cache.get(key);
    if (existing && existing.expiresAt > nowMs) return existing.result;
    if (existing) cache.delete(key);

    const result = await fetchEnrichment(query, fetcher, now, epOnlineApiKey);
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
