import {
  aggregateTrafficInsights,
  type TrafficEventCount,
} from "./traffic-events";

export type ControlRoomInsights = {
  pageViews: number | null;
  calculatorCompletions: number | null;
  coachOpened: number | null;
  coachMessages: number | null;
  contributionClicks: number | null;
  newAccounts: number | null;
  publishedNews: number | null;
  draftNews: number | null;
  promotionDrafts: number | null;
  approvedPromotions: number | null;
  archivedPromotions: number | null;
};

export type ControlRoomInsightSources = {
  eventCounts: readonly TrafficEventCount[] | null;
  newAccounts: number | null;
  newsCounts: { published: number; drafts: number } | null;
  promotionCounts: readonly { status: string; count: number }[] | null;
};

export function countValue(
  rows: readonly { count: number }[] | null,
): number | null {
  const count = rows?.[0]?.count;
  return typeof count === "number" && Number.isFinite(count) ? count : null;
}

export function aggregateControlRoomInsights(
  sources: ControlRoomInsightSources,
): ControlRoomInsights {
  const traffic = sources.eventCounts === null
    ? null
    : aggregateTrafficInsights(sources.eventCounts);
  const promotionCount = (status: string) =>
    sources.promotionCounts?.find((row) => row.status === status)?.count ?? 0;

  return {
    pageViews: traffic?.pageViews ?? null,
    calculatorCompletions: traffic?.calculatorCompletions ?? null,
    coachOpened: traffic?.coachOpened ?? null,
    coachMessages: traffic?.coachMessages ?? null,
    contributionClicks: traffic?.contributionClicks ?? null,
    newAccounts: sources.newAccounts,
    publishedNews: sources.newsCounts?.published ?? null,
    draftNews: sources.newsCounts?.drafts ?? null,
    promotionDrafts: sources.promotionCounts === null ? null : promotionCount("draft"),
    approvedPromotions: sources.promotionCounts === null ? null : promotionCount("approved"),
    archivedPromotions: sources.promotionCounts === null ? null : promotionCount("archived"),
  };
}
