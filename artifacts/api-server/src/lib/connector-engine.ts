import { z } from "zod";
import {
  canonicalScannerUrl,
  isVerifiedPublicConnectorCitation,
  isVerifiedPublicConnectorRegistration,
  isVerifiedPublicConnectorUrl,
  parseCleanHttpsUrl,
  type CatchFeatureEvidenceMap,
} from "./catch-scanner";

const MAX_FEED_BYTES = 1_500_000;
const MAX_FEED_ITEMS = 50;
const CONNECTOR_TIMEOUT_MS = 10_000;

const evidenceSchema = z.record(z.string(), z.object({
  value: z.string().min(1).max(300),
  sourceUrl: z.string().url(),
  citationExcerpt: z.string().min(20).max(1000),
  sourceName: z.string().max(120).optional(),
  retrievedAt: z.string().datetime().optional(),
}));

const propertyItemSchema = z.object({
  kind: z.literal("property"),
  externalId: z.string().trim().min(1).max(240),
  title: z.string().trim().min(3).max(180),
  sourceUrl: z.string().url(),
  excerpt: z.string().trim().min(20).max(2000),
  address: z.string().trim().max(240).nullable().optional(),
  location: z.string().trim().max(160).nullable().optional(),
  askingPrice: z.number().finite().nonnegative().nullable().optional(),
  featureEvidence: evidenceSchema.optional(),
});

const newsItemSchema = z.object({
  kind: z.literal("news"),
  externalId: z.string().trim().min(1).max(240),
  title: z.string().trim().min(3).max(180),
  sourceUrl: z.string().url(),
  excerpt: z.string().trim().min(10).max(1200),
  sourceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u).optional(),
  sourceDateLabel: z.enum(["Publicatiedatum", "Bron bijgewerkt", "Bron aangemaakt"]).optional(),
});

const normalizedFeedSchema = z.object({
  items: z.array(z.discriminatedUnion("kind", [propertyItemSchema, newsItemSchema])).max(MAX_FEED_ITEMS),
});

export type NormalizedPropertyItem = z.infer<typeof propertyItemSchema>;
export type NormalizedNewsItem = z.infer<typeof newsItemSchema>;
export type NormalizedConnectorItem = NormalizedPropertyItem | NormalizedNewsItem;
export type ConnectorKind = "manual" | "rss" | "json_api" | "realworks_json";
export type ConnectorStatus =
  | "completed"
  | "empty"
  | "permission_needed"
  | "credential_missing"
  | "connector_unavailable"
  | "failed";

export type EngineSource = {
  id: string;
  name: string;
  url: string;
  sourceType: string;
  connectorKind: string;
  permissionStatus: string;
  permissionEvidenceUrl: string | null;
  credentialEnvName: string | null;
  licenseTermsUrl: string | null;
};

export type ConnectorFetchResult = {
  status: ConnectorStatus;
  items: NormalizedConnectorItem[];
  errorCategory: string | null;
};

export type ClassifiedConnectorNews = {
  topic: "splitting_rules" | "energy_prices" | "municipal_policy" | "subsidies";
  whyRelevant: string;
  riskNote: string;
  actionLabel: string;
};

const NEWS_TOPICS: Array<{
  topic: ClassifiedConnectorNews["topic"];
  label: string;
  actionLabel: string;
  keywords: RegExp;
}> = [
  {
    topic: "splitting_rules",
    label: "splits- en transformatieregels",
    actionLabel: "Bekijk de regelbron",
    keywords: /\b(woningsplits(?:ing|en)|splitsingsvergunning|transformatiebeleid|omgevingsplan.{0,30}splits)\b/iu,
  },
  {
    topic: "energy_prices",
    label: "energieprijzen",
    actionLabel: "Controleer de prijsbron",
    keywords: /\b(energieprijzen?|gasprijs|stroomprijs|energietarief|energiebelasting)\b/iu,
  },
  {
    topic: "municipal_policy",
    label: "gemeentelijk transformatiebeleid",
    actionLabel: "Controleer de gemeentelijke bekendmaking",
    keywords: /\b(gemeente.{0,50}(transformatie|herbestemming|woningbouw|omgevingsplan)|transformatie.{0,50}gemeente|omgevingsvergunning|omgevingsplan)\b/iu,
  },
  {
    topic: "subsidies",
    label: "subsidies",
    actionLabel: "Controleer voorwaarden en looptijd",
    keywords: /\b(subsidie|ISDE|duurzaamheidslening|stimuleringsregeling|subsidieaanvraag)\b/iu,
  },
];

export function classifyConnectorNews(
  title: string,
  excerpt: string,
): ClassifiedConnectorNews | null {
  const text = `${title}\n${excerpt}`.normalize("NFKC");
  for (const topic of NEWS_TOPICS) {
    const match = text.match(topic.keywords);
    if (match?.[0]) {
      return {
        topic: topic.topic,
        whyRelevant: `Regelgebaseerd geselecteerd: de bron noemt “${match[0].trim()}”, relevant voor ${topic.label}.`,
        riskNote: "Dit is broninformatie, geen oordeel over een individueel pand of een verleende vergunning.",
        actionLabel: topic.actionLabel,
      };
    }
  }
  return null;
}

function isAllowedConnectorHost(source: EngineSource, env: NodeJS.ProcessEnv): boolean {
  const url = parseCleanHttpsUrl(source.url);
  if (
    !url ||
    url.port ||
    url.hostname.includes(":") ||
    url.hostname === "localhost" ||
    url.hostname.endsWith(".localhost") ||
    url.hostname.endsWith(".local") ||
    url.hostname.endsWith(".internal") ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/u.test(url.hostname)
  ) return false;
  const host = url.hostname.toLowerCase();
  if (host === "funda.nl" || host.endsWith(".funda.nl")) return false;
  if (host === "realworks.nl" || host.endsWith(".realworks.nl")) return true;
  if (source.permissionStatus === "open_public_data" && isVerifiedPublicConnectorUrl(source.url)) return true;
  const allowed = (env.CATCH_CONNECTOR_ALLOWED_HOSTS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(host);
}

function cleanText(value: string): string {
  return value
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/giu, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/giu, " ")
    .replace(/<[^>]+>/gu, " ")
    .replace(/&nbsp;|&#160;/giu, " ")
    .replace(/&amp;/giu, "&")
    .replace(/&lt;/giu, "<")
    .replace(/&gt;/giu, ">")
    .replace(/&quot;/giu, "\"")
    .replace(/&#39;|&apos;/giu, "'")
    .replace(/\s+/gu, " ")
    .trim();
}

export function plainText(value: string): string {
  return cleanText(value);
}

function xmlTag(block: string, name: string): string {
  const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, "iu"));
  return match?.[1]
    ? cleanText(match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/giu, "$1"))
    : "";
}

export function parseRssNews(xml: string, sourceUrl: string): NormalizedNewsItem[] {
  if (xml.length > MAX_FEED_BYTES || /<!DOCTYPE|<!ENTITY/iu.test(xml)) return [];
  const source = parseCleanHttpsUrl(sourceUrl);
  if (!source) return [];
  const entries = [...xml.matchAll(/<(?:item|entry)\b[^>]*>([\s\S]*?)<\/(?:item|entry)>/giu)]
    .slice(0, MAX_FEED_ITEMS);
  return entries.flatMap((match) => {
    const block = match[1] ?? "";
    const title = xmlTag(block, "title");
    const excerpt = xmlTag(block, "description") || xmlTag(block, "summary") || xmlTag(block, "content");
    const rawLink = xmlTag(block, "link") || block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/iu)?.[1] || "";
    const link = canonicalScannerUrl(rawLink);
    const parsedLink = link ? parseCleanHttpsUrl(link) : null;
    const id = xmlTag(block, "guid") || xmlTag(block, "id") || link;
    const rawDate = xmlTag(block, "pubDate") || xmlTag(block, "published") || xmlTag(block, "updated");
    const parsedDate = rawDate ? new Date(rawDate) : null;
    const sourceDateLabel = xmlTag(block, "pubDate") || xmlTag(block, "published")
      ? "Publicatiedatum" as const
      : "Bron bijgewerkt" as const;
    if (
      !title || title.length > 180 || excerpt.length < 10 || excerpt.length > 1200 ||
      !id || id.length > 240 || !link || parsedLink?.hostname.toLowerCase() !== source.hostname.toLowerCase()
    ) return [];
    return [{
      kind: "news" as const,
      externalId: id,
      title,
      sourceUrl: link,
      excerpt,
      ...(parsedDate && Number.isFinite(parsedDate.getTime())
        ? { sourceDate: parsedDate.toISOString().slice(0, 10), sourceDateLabel }
        : {}),
    }];
  });
}

function sourcePermissionIsReady(source: EngineSource): boolean {
  const ownerPermission = source.permissionStatus === "owner_confirmed" &&
    Boolean(parseCleanHttpsUrl(source.permissionEvidenceUrl));
  const verifiedOpenData = source.permissionStatus === "open_public_data" &&
    isVerifiedPublicConnectorRegistration({
      url: source.url,
      permissionEvidenceUrl: source.permissionEvidenceUrl,
      licenseTermsUrl: source.licenseTermsUrl,
    });
  return ownerPermission || verifiedOpenData;
}

function dateOnly(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const match = /^(\d{4}-\d{2}-\d{2})(?:T.*)?$/u.exec(value.trim());
  if (!match?.[1]) return undefined;
  const parsed = new Date(`${match[1]}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === match[1]
    ? match[1]
    : undefined;
}

function officialMetadataDate(xml: string): string | undefined {
  if (xml.length > 100_000 || /<!DOCTYPE|<!ENTITY/iu.test(xml)) return undefined;
  const metadata = xml.match(/<metadata\b[^>]*name=["']DCTERMS\.available["'][^>]*>/iu)?.[0];
  const content = metadata?.match(/\bcontent=["']([^"']+)["']/iu)?.[1];
  return dateOnly(content);
}

function isDutchPropertySubsidy(record: Record<string, unknown>): boolean {
  if (typeof record.type !== "string" || !/subsid/iu.test(record.type)) return false;
  const countries = Array.isArray(record.countries) ? record.countries : [];
  const appliesToNetherlands = countries.some((value) =>
    Boolean(value && typeof value === "object" &&
      "isoalpha2" in value &&
      (value.isoalpha2 === "NL" || value.isoalpha2 === "BQ")),
  );
  if (!appliesToNetherlands) return false;
  const searchable = [record.title, record.intro, ...(Array.isArray(record.sectors) ? record.sectors : []),
    ...(Array.isArray(record.subjects) ? record.subjects : []), ...(Array.isArray(record.tags) ? record.tags : [])]
    .filter((value): value is string => typeof value === "string")
    .join(" ");
  return /\b(gebouw|woning|vastgoed|verduurzam|isolatie|warmtepomp|zonnepaneel|energiebespar|renovatie|monument|isde|duurzaam|bouw en infrastructuur)\b/iu.test(searchable);
}

export function parseRvoSubsidies(body: unknown): NormalizedNewsItem[] {
  const records = Array.isArray(body) ? body : [];
  return records.flatMap((entry): NormalizedNewsItem[] => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
    const record = entry as Record<string, unknown>;
    if (!isDutchPropertySubsidy(record)) return [];
    const id = typeof record.id === "string" ? record.id.trim() : "";
    const title = plainText(typeof record.title === "string" ? record.title : "");
    const excerpt = plainText(typeof record.intro === "string" ? record.intro : "").slice(0, 1100);
    const relative = typeof record.url === "string" ? record.url.trim() : "";
    if (!/^[a-f0-9-]{16,80}$/iu.test(id) || title.length < 3 || title.length > 180 ||
      excerpt.length < 10 || excerpt.length > 1200 || !relative.startsWith("/") || relative.startsWith("//")) {
      return [];
    }
    const changedDate = dateOnly(record.changed);
    const createdDate = dateOnly(record.created);
    const sourceDate = changedDate ?? createdDate;
    if (!sourceDate) return [];
    return [{
      kind: "news",
      externalId: `rvo:${id}`,
      title,
      sourceUrl: `https://www.rvo.nl${relative}`,
      excerpt: `Officiële RVO-subsidieregeling. ${excerpt}`,
      sourceDate,
      sourceDateLabel: changedDate ? "Bron bijgewerkt" : "Bron aangemaakt",
    }];
  }).slice(0, MAX_FEED_ITEMS);
}

async function fetchOfficialNotices(
  source: EngineSource,
  fetcher: typeof fetch,
  now: Date,
): Promise<NormalizedNewsItem[]> {
  const since = new Date(now.getTime() - 30 * 86_400_000).toISOString().slice(0, 10);
  const query = new URL(source.url);
  query.searchParams.set("version", "2.0");
  query.searchParams.set("operation", "searchRetrieve");
  query.searchParams.set("query", `c.product-area==officielepublicaties AND dt.date>=${since} AND dt.title=omgevingsvergunning`);
  query.searchParams.set("maximumRecords", "20");
  query.searchParams.set("recordSchema", "http://standaarden.overheid.nl/short");
  const response = await fetcher(query, {
    headers: { Accept: "application/xml, text/xml" },
    redirect: "error",
    signal: AbortSignal.timeout(CONNECTOR_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`upstream_http_${response.status}`);
  const body = await response.text();
  if (body.length > MAX_FEED_BYTES || /<!DOCTYPE|<!ENTITY/iu.test(body)) throw new Error("feed_too_large");
  const records = [...body.matchAll(/<(?:sru:)?record\b[^>]*>([\s\S]*?)<\/(?:sru:)?record>/giu)]
    .slice(0, 8);
  const recordsWithIds = records.flatMap((match) => {
    const data = match[1] ?? "";
    const id = xmlTag(data, "dcterms:identifier");
    const title = plainText(xmlTag(data, "dcterms:title"));
    if (!/^(?:gmb|stcrt|wsb|prb|blg|kst|trb|bgr)-\d{4}-\d+$/u.test(id) ||
      title.length < 3 || title.length > 180) return [];
    return [{ id, title }];
  });
  const items = await Promise.all(recordsWithIds.map(async ({ id, title }): Promise<NormalizedNewsItem | null> => {
    try {
      const metadataUrl = new URL(`/${id}/metadata.xml`, "https://zoek.officielebekendmakingen.nl");
      const metadataResponse = await fetcher(metadataUrl, {
        headers: { Accept: "application/xml, text/xml" },
        redirect: "error",
        signal: AbortSignal.timeout(CONNECTOR_TIMEOUT_MS),
      });
      if (!metadataResponse.ok) return null;
      const metadata = await metadataResponse.text();
      const sourceDate = officialMetadataDate(metadata);
      if (!sourceDate) return null;
      const sourceUrl = `https://zoek.officielebekendmakingen.nl/${id}.html`;
      const excerpt = `Officiële bekendmaking, gepubliceerd op ${sourceDate}. ${title}`;
      return {
        kind: "news",
        externalId: `officiele-bekendmaking:${id}`,
        title,
        sourceUrl,
        excerpt: excerpt.slice(0, 1200),
        sourceDate,
        sourceDateLabel: "Publicatiedatum",
      };
    } catch {
      return null;
    }
  }));
  return items.filter((item): item is NormalizedNewsItem => item !== null);
}

export async function fetchConnectorItems(
  source: EngineSource,
  options: {
    fetcher?: typeof fetch;
    env?: NodeJS.ProcessEnv;
    now?: Date;
  } = {},
): Promise<ConnectorFetchResult> {
  const fetcher = options.fetcher ?? fetch;
  const env = options.env ?? process.env;
  const now = options.now ?? new Date();
  if (!sourcePermissionIsReady(source)) {
    return { status: "permission_needed", items: [], errorCategory: "permission_unconfirmed" };
  }
  if (source.connectorKind === "manual") {
    return { status: "connector_unavailable", items: [], errorCategory: "manual_review_only" };
  }
  if (
    !["rss", "json_api", "realworks_json"].includes(source.connectorKind) ||
    (source.connectorKind === "rss" && source.sourceType !== "rss") ||
    (source.connectorKind === "json_api" && !["api", "open_data"].includes(source.sourceType)) ||
    (source.connectorKind === "realworks_json" && source.sourceType !== "api")
  ) {
    return { status: "connector_unavailable", items: [], errorCategory: "connector_type_mismatch" };
  }
  const url = parseCleanHttpsUrl(source.url);
  if (!url) return { status: "connector_unavailable", items: [], errorCategory: "invalid_source_url" };

  const envName = source.credentialEnvName;
  if (envName && !/^[A-Z_][A-Z0-9_]{0,127}$/u.test(envName)) {
    return { status: "connector_unavailable", items: [], errorCategory: "credential_env_name_invalid" };
  }
  if (source.sourceType === "api" && !envName) {
    return { status: "credential_missing", items: [], errorCategory: "credential_env_name_missing" };
  }
  const credential = envName ? env[envName]?.trim() : undefined;
  if (source.sourceType === "api" && !credential) {
    return { status: "credential_missing", items: [], errorCategory: "credential_missing" };
  }
  if (!isAllowedConnectorHost(source, env)) {
    return { status: "connector_unavailable", items: [], errorCategory: "host_not_allowlisted" };
  }

  if (
    source.permissionStatus === "open_public_data" &&
    isVerifiedPublicConnectorUrl(source.url) &&
    new URL(source.url).hostname === "repository.overheid.nl"
  ) {
    try {
      const items = await fetchOfficialNotices(source, fetcher, now);
      return {
        status: items.length ? "completed" : "empty",
        items,
        errorCategory: null,
      };
    } catch {
      return { status: "failed", items: [], errorCategory: "official_notices_unavailable" };
    }
  }

  try {
    const response = await fetcher(url, {
      method: "GET",
      headers: {
        Accept: source.connectorKind === "rss"
          ? "application/rss+xml, application/atom+xml, application/xml, text/xml"
          : isVerifiedPublicConnectorUrl(source.url) &&
            new URL(source.url).hostname === "repository.overheid.nl"
            ? "application/xml, text/xml"
            : "application/json",
        ...(credential ? { Authorization: `Bearer ${credential}` } : {}),
      },
      redirect: "error",
      signal: AbortSignal.timeout(CONNECTOR_TIMEOUT_MS),
    });
    if (!response.ok) {
      return { status: "failed", items: [], errorCategory: `upstream_http_${response.status}` };
    }
    const body = await response.text();
    if (body.length > MAX_FEED_BYTES) {
      return { status: "failed", items: [], errorCategory: "feed_too_large" };
    }
    let items: NormalizedConnectorItem[];
    if (source.connectorKind === "rss") {
      items = parseRssNews(body, source.url);
    } else if (source.permissionStatus === "open_public_data" &&
      new URL(source.url).hostname === "www.rvo.nl") {
      items = parseRvoSubsidies(JSON.parse(body));
    } else {
      const parsedBody: unknown = JSON.parse(body);
      const parsed = normalizedFeedSchema.safeParse(parsedBody);
      if (!parsed.success) {
        return { status: "failed", items: [], errorCategory: "feed_contract_invalid" };
      }
      const sourceHost = url.hostname.toLowerCase();
      items = parsed.data.items.flatMap<NormalizedConnectorItem>((item): NormalizedConnectorItem[] => {
        const itemUrl = canonicalScannerUrl(item.sourceUrl);
        const itemHost = itemUrl ? parseCleanHttpsUrl(itemUrl)?.hostname.toLowerCase() : undefined;
        const title = plainText(item.title);
        const excerpt = plainText(item.excerpt);
        const sourceCitationAllowed = itemHost === sourceHost ||
          (source.permissionStatus === "open_public_data" &&
            isVerifiedPublicConnectorCitation(source.url, itemUrl));
        if (
          !sourceCitationAllowed || title.length < 3 || title.length > 180 ||
          excerpt.length < (item.kind === "news" ? 10 : 20) ||
          excerpt.length > (item.kind === "news" ? 1200 : 2000)
        ) return [];
        if (item.kind === "news") {
          return [{ ...item, title, excerpt, sourceUrl: itemUrl! }];
        }
        const featureEvidence = item.featureEvidence
          ? Object.fromEntries(Object.entries(item.featureEvidence).map(([key, evidence]) => {
              const { sourceName, ...rest } = evidence;
              return [key, {
                ...rest,
                value: plainText(evidence.value),
                citationExcerpt: plainText(evidence.citationExcerpt),
                ...(sourceName ? { sourceName: plainText(sourceName) } : {}),
              }];
            }))
          : undefined;
        return [{
          ...item,
          title,
          excerpt,
          sourceUrl: itemUrl!,
          address: item.address ? plainText(item.address) : item.address,
          location: item.location ? plainText(item.location) : item.location,
          featureEvidence,
        }];
      });
    }
    return {
      status: items.length ? "completed" : "empty",
      items,
      errorCategory: null,
    };
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    return {
      status: "failed",
      items: [],
      errorCategory: name === "TimeoutError" || name === "AbortError"
        ? "upstream_timeout"
        : "upstream_unavailable",
    };
  }
}

export function asCatchFeatureEvidence(
  values: Record<string, {
    value: string;
    sourceName: string;
    sourceUrl: string;
    retrievedAt: string;
    citationExcerpt: string;
  }>,
): CatchFeatureEvidenceMap {
  const map: CatchFeatureEvidenceMap = {};
  const mappings = [
    ["energyLabel", "energy_label"],
    ["floorAreaSqm", "floor_area"],
    ["buildYear", "build_year"],
  ] as const;
  for (const [from, to] of mappings) {
    const evidence = values[from];
    if (evidence) {
      map[to] = {
        value: evidence.value,
        sourceName: evidence.sourceName,
        sourceUrl: evidence.sourceUrl,
        retrievedAt: evidence.retrievedAt,
        citationExcerpt: evidence.citationExcerpt,
      };
    }
  }
  return map;
}
