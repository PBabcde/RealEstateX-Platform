import { safeErrorDiagnosticFields } from "./safe-error-diagnostics";

export type SalesAnalyticsSourceName =
  | "last24h"
  | "activeSessions"
  | "eventCounts"
  | "topPages"
  | "recent";

type SourceResult<T> =
  | { status: "available"; value: T }
  | { status: "unavailable"; value: null };

export type SalesAnalyticsQueries<EventCount, Page, Recent> = {
  last24h: () => Promise<{ pageViews: number; sessions: number }>;
  activeSessions: () => Promise<number>;
  eventCounts: () => Promise<EventCount[]>;
  topPages: () => Promise<Page[]>;
  recent: () => Promise<Recent[]>;
};

export type SalesAnalyticsResult<EventCount, Page, Recent> = {
  last24h: { pageViews: number; sessions: number } | null;
  activeSessions: number | null;
  eventCounts: EventCount[] | null;
  contributionClicks: number | null;
  topPages: Page[] | null;
  tools: Array<{ tool: string; views: number }> | null;
  recent: Recent[] | null;
  sourceStatus: Record<
    "last24h" | "activeSessions" | "eventCounts" | "contributionClicks" | "topPages" | "tools" | "recent",
    "available" | "unavailable"
  >;
};

const TOOL_LABELS: Array<[string, string]> = [
  ["/property-transformer", "Property Transformer"],
  ["/calculators", "Rekentools (WWS)"],
  ["/suite", "Suite / EnergyX-modules"],
  ["/dealing-room", "Dealing Room"],
  ["/training-room", "Training Room"],
  ["/market", "Markt"],
  ["/properties", "Objecten"],
  ["/dashboard", "Overzicht"],
];

export async function loadSalesAnalytics<EventCount extends {
  eventType: string;
  platform: string | null;
  count: number;
}, Page extends { page: string; views: number }, Recent>(
  queries: SalesAnalyticsQueries<EventCount, Page, Recent>,
  options: {
    tenantPresent: boolean;
    logFailure?: (fields: ReturnType<typeof safeErrorDiagnosticFields>) => void;
  },
): Promise<SalesAnalyticsResult<EventCount, Page, Recent>> {
  const loadSource = async <T>(
    stage: SalesAnalyticsSourceName,
    query: () => Promise<T>,
  ): Promise<SourceResult<T>> => {
    const startedAt = performance.now();
    try {
      return { status: "available", value: await query() };
    } catch (error) {
      options.logFailure?.(safeErrorDiagnosticFields(error, {
        stage: `sales_analytics.${stage}`,
        durationMs: performance.now() - startedAt,
        tenantPresent: options.tenantPresent,
      }));
      return { status: "unavailable", value: null };
    }
  };

  const [last24h, activeSessions, eventCounts, topPages, recent] = await Promise.all([
    loadSource("last24h", queries.last24h),
    loadSource("activeSessions", queries.activeSessions),
    loadSource("eventCounts", queries.eventCounts),
    loadSource("topPages", queries.topPages),
    loadSource("recent", queries.recent),
  ]);

  const eventRows = eventCounts.value;
  const pages = topPages.value;
  const tools = pages === null
    ? null
    : TOOL_LABELS.map(([prefix, label]) => ({
        tool: label,
        views: pages
          .filter((row) => row.page.startsWith(prefix))
          .reduce((sum, row) => sum + row.views, 0),
      }))
        .filter((row) => row.views > 0)
        .sort((left, right) => right.views - left.views);

  return {
    last24h: last24h.value,
    activeSessions: activeSessions.value,
    eventCounts: eventRows,
    contributionClicks: eventRows === null
      ? null
      : eventRows
          .filter((row) => row.eventType === "contribution_click" && row.platform === "realestatex")
          .reduce((total, row) => total + row.count, 0),
    topPages: pages,
    tools,
    recent: recent.value,
    sourceStatus: {
      last24h: last24h.status,
      activeSessions: activeSessions.status,
      eventCounts: eventCounts.status,
      contributionClicks: eventCounts.status,
      topPages: topPages.status,
      tools: topPages.status,
      recent: recent.status,
    },
  };
}
