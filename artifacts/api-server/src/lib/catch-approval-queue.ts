import { and, count, desc, eq, lte, sql } from "drizzle-orm";
import {
  DEFAULT_TENANT_ID,
  catchScanCandidatesTable,
  catchScanSourcesTable,
  homepageCatchTable,
  newsfeedPostsTable,
  requireDb,
} from "@workspace/db";
import {
  CATCH_SCORE_VERSION,
  buildUnpublishedCatchDraft,
  getAmsterdamDayKey,
  isCatchScannerTargetId,
  isCitationFromPermittedSource,
  parseCleanHttpsUrl,
  scoreCatchScannerCandidate,
  validateCatchFeatureEvidence,
} from "./catch-scanner";
import { canPublishHomepageCatch } from "./homepage-catch";

type ScoreExplanationItem = {
  label?: unknown;
  status?: unknown;
  explanation?: unknown;
};

function explanationItems(value: unknown): ScoreExplanationItem[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is ScoreExplanationItem => Boolean(entry) && typeof entry === "object")
    : [];
}

export async function prepareDailyCatchApproval(
  dayKey = getAmsterdamDayKey(),
): Promise<typeof catchScanCandidatesTable.$inferSelect | null> {
  const { db } = requireDb();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('realestatex.daily-catch-approval'), hashtext(${dayKey}))`);

    const [existing] = await tx.select().from(catchScanCandidatesTable).where(and(
      eq(catchScanCandidatesTable.tenantId, DEFAULT_TENANT_ID),
      eq(catchScanCandidatesTable.dailySelectionDayKey, dayKey),
    )).limit(1);
    if (existing) return existing;

    const eligibleRows = await tx.select({
      candidate: catchScanCandidatesTable,
      sourceName: catchScanSourcesTable.name,
      sourceUrl: catchScanSourcesTable.url,
      permissionEvidenceUrl: catchScanSourcesTable.permissionEvidenceUrl,
    }).from(catchScanCandidatesTable).innerJoin(
      catchScanSourcesTable,
      eq(catchScanCandidatesTable.sourceId, catchScanSourcesTable.id),
    ).where(and(
      eq(catchScanCandidatesTable.tenantId, DEFAULT_TENANT_ID),
      lte(catchScanCandidatesTable.dayKey, dayKey),
      eq(catchScanCandidatesTable.status, "concept"),
      eq(catchScanCandidatesTable.reviewStatus, "not_selected"),
      eq(catchScanSourcesTable.tenantId, DEFAULT_TENANT_ID),
      eq(catchScanSourcesTable.permissionStatus, "owner_confirmed"),
    )).orderBy(
      desc(catchScanCandidatesTable.createdAt),
    ).limit(500);
    const scoredCandidates: Array<typeof catchScanCandidatesTable.$inferSelect> = [];
    for (const row of eligibleRows) {
      const candidate = row.candidate;
      if (
        !parseCleanHttpsUrl(row.permissionEvidenceUrl) ||
        !row.sourceName ||
        !isCitationFromPermittedSource(candidate.sourceName, candidate.sourceUrl, [{
          url: row.sourceUrl,
          permissionStatus: "owner_confirmed",
        }]) ||
        !validateCatchFeatureEvidence(candidate.featureEvidence, candidate.sourceUrl)
      ) continue;

      if (candidate.scoreVersion !== CATCH_SCORE_VERSION) {
        const score = scoreCatchScannerCandidate({
          sourceUrl: candidate.sourceUrl,
          location: candidate.location ?? undefined,
          askingPrice: candidate.askingPrice == null ? undefined : Number(candidate.askingPrice),
          featureEvidence: candidate.featureEvidence && typeof candidate.featureEvidence === "object"
            ? candidate.featureEvidence
            : {},
        });
        const [updated] = await tx.update(catchScanCandidatesTable).set({
          matchScore: score.matchScore,
          scoreCap: score.scoreCap,
          scoreCapReason: score.scoreCapReason,
          scoreExplanation: score.scoreExplanation,
          scoreVersion: score.scoreVersion,
        }).where(and(
          eq(catchScanCandidatesTable.id, candidate.id),
          eq(catchScanCandidatesTable.tenantId, DEFAULT_TENANT_ID),
          eq(catchScanCandidatesTable.reviewStatus, "not_selected"),
        )).returning();
        if (updated) scoredCandidates.push(updated);
      } else {
        scoredCandidates.push(candidate);
      }
    }
    const selected = scoredCandidates
      .filter((candidate) => candidate.matchScore !== null && candidate.matchScore > 0)
      .sort((a, b) =>
        (b.matchScore ?? -1) - (a.matchScore ?? -1) ||
        b.createdAt.getTime() - a.createdAt.getTime()
      )[0];
    if (!selected) return null;

    const details = explanationItems(selected.scoreExplanation);
    const matches = details.filter((item) => item.status === "match");
    const riskNotes = details
      .filter((item) => item.status !== "match")
      .slice(0, 16)
      .map((item) => {
        const label = typeof item.label === "string" ? item.label : "Criterium";
        const explanation = typeof item.explanation === "string" ? item.explanation : "Geen onderbouwde match.";
        return `${label}: ${explanation}`.slice(0, 280);
      });
    const selectionWhy =
      `Hoogste positieve, brongebonden Eli-score van ${dayKey}: ${selected.matchScore}/100; ` +
      `${matches.length} criteria voldaan. Scoreversie ${CATCH_SCORE_VERSION}.` +
      (selected.scoreCapReason ? ` ${selected.scoreCapReason}` : "");
    const nextStep =
      "Controleer broncitaten, risico’s en ontbrekende gegevens; alleen Elis PIN-goedkeuring publiceert deze Catch.";
    const [updated] = await tx.update(catchScanCandidatesTable).set({
      dailySelectionDayKey: dayKey,
      selectionWhy,
      riskNotes,
      nextStep,
      reviewStatus: "pending_approval",
    }).where(and(
      eq(catchScanCandidatesTable.id, selected.id),
      eq(catchScanCandidatesTable.tenantId, DEFAULT_TENANT_ID),
      eq(catchScanCandidatesTable.reviewStatus, "not_selected"),
    )).returning();
    return updated ?? selected;
  });
}

export type DailyCatchReviewDecision = "approve" | "reject" | "skip";
export type DailyCatchReviewResult =
  | { state: "missing" }
  | { state: "not_pending" }
  | { state: "score_invalid" }
  | { state: "source_invalid" }
  | { state: "limit_reached" }
  | { state: "create_failed" }
  | { state: "reviewed" | "published"; candidate: typeof catchScanCandidatesTable.$inferSelect };

export async function reviewDailyCatchCandidate(input: {
  id: string;
  decision: DailyCatchReviewDecision;
  actorId: string;
  now?: Date;
}): Promise<DailyCatchReviewResult> {
  const { db } = requireDb();
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('realestatex.homepage-catch'))`);
    const [candidate] = await tx.select().from(catchScanCandidatesTable).where(and(
      eq(catchScanCandidatesTable.id, input.id),
      eq(catchScanCandidatesTable.tenantId, DEFAULT_TENANT_ID),
    )).limit(1).for("update");
    if (!candidate) return { state: "missing" };
    if (
      candidate.reviewStatus !== "pending_approval" ||
      candidate.dailySelectionDayKey !== getAmsterdamDayKey(now) ||
      candidate.status !== "concept"
    ) return { state: "not_pending" };

    if (input.decision !== "approve") {
      const reviewStatus = input.decision === "reject" ? "rejected" : "skipped";
      const [updated] = await tx.update(catchScanCandidatesTable).set({
        reviewStatus,
        reviewedAt: now,
        reviewedBy: input.actorId,
      }).where(and(
        eq(catchScanCandidatesTable.id, candidate.id),
        eq(catchScanCandidatesTable.tenantId, DEFAULT_TENANT_ID),
        eq(catchScanCandidatesTable.reviewStatus, "pending_approval"),
      )).returning();
      return updated ? { state: "reviewed", candidate: updated } : { state: "not_pending" };
    }

    if (
      candidate.matchScore === null ||
      candidate.matchScore <= 0 ||
      candidate.scoreVersion !== CATCH_SCORE_VERSION ||
      !isCatchScannerTargetId(candidate.targetId) ||
      !candidate.sourceId
    ) return { state: "score_invalid" };
    const [source] = await tx.select().from(catchScanSourcesTable).where(and(
      eq(catchScanSourcesTable.id, candidate.sourceId),
      eq(catchScanSourcesTable.tenantId, DEFAULT_TENANT_ID),
    )).limit(1);
    if (
      !source ||
      source.permissionStatus !== "owner_confirmed" ||
      !parseCleanHttpsUrl(source.permissionEvidenceUrl) ||
      !isCitationFromPermittedSource(candidate.sourceName, candidate.sourceUrl, [source]) ||
      !validateCatchFeatureEvidence(candidate.featureEvidence, candidate.sourceUrl)
    ) return { state: "source_invalid" };

    const [active] = await tx.select({ activeCount: count() }).from(homepageCatchTable)
      .where(eq(homepageCatchTable.isActive, true));
    if (!canPublishHomepageCatch(active?.activeCount ?? 0, false)) {
      return { state: "limit_reached" };
    }

    const draft = buildUnpublishedCatchDraft({
      candidate: {
        targetId: candidate.targetId,
        title: candidate.title,
        address: candidate.address,
        location: candidate.location,
        askingPrice: candidate.askingPrice,
        citationExcerpt: candidate.citationExcerpt,
        featureEvidence: candidate.featureEvidence && typeof candidate.featureEvidence === "object"
          ? candidate.featureEvidence
          : {},
        sourceName: candidate.sourceName,
        sourceUrl: candidate.sourceUrl,
      },
      actorId: input.actorId,
    });
    const summary = [
      `Eli-score ${candidate.matchScore}/100 (${candidate.scoreVersion}).`,
      candidate.selectionWhy ?? "Geselecteerd als hoogste positieve, brongebonden score van vandaag.",
      draft.summary,
    ].join("\n\n").slice(0, 1200);
    const [createdCatch] = await tx.insert(homepageCatchTable).values({
      title: draft.title,
      address: draft.address,
      summary,
      location: draft.location,
      searchRing: draft.searchRing,
      ring3Region: draft.ring3Region,
      askingPrice: draft.askingPrice,
      featureEvidence: draft.featureEvidence,
      sourceLabel: draft.sourceLabel,
      sourceUrl: draft.sourceUrl,
      detailUrl: draft.detailUrl,
      isActive: true,
      publishedAt: now,
      createdBy: input.actorId,
    }).returning({ id: homepageCatchTable.id });
    if (!createdCatch) return { state: "create_failed" };

    const criteria = Array.isArray(candidate.scoreExplanation) ? candidate.scoreExplanation : [];
    const scoreBreakdown = criteria
      .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object")
      .map((entry) => {
        const label = typeof entry.label === "string" ? entry.label : "Criterium";
        const explanation = typeof entry.explanation === "string" ? entry.explanation : "Geen brononderbouwing.";
        return `${label}: ${explanation}`;
      })
      .join("\n");
    const newsContent = [
      `Waarom geselecteerd: ${candidate.selectionWhy ?? "hoogste positieve score van vandaag"}`,
      `Score: ${candidate.matchScore}/100 (${candidate.scoreVersion})`,
      candidate.scoreCapReason ?? "",
      scoreBreakdown,
      `Risico's en onbekenden: ${(candidate.riskNotes ?? []).join("; ") || "geen aparte risiconotities vastgelegd"}`,
      `Volgende stap: ${candidate.nextStep ?? "controleer bron en ontbrekende gegevens"}`,
    ].join("\n\n").slice(0, 5000);
    await tx.insert(newsfeedPostsTable).values({
      title: `Catch of the Day: ${candidate.title}`.slice(0, 180),
      summary: (candidate.selectionWhy ?? "Eli heeft deze brongebonden Catch goedgekeurd.").slice(0, 1200),
      content: newsContent,
      sourceLabel: candidate.sourceName,
      sourceUrl: candidate.sourceUrl,
      sourceId: source.id,
      sourceExternalId: `catch-selection:${candidate.id}`,
      sourceTopic: "catch_selection",
      whyRelevant: candidate.selectionWhy,
      actionLabel: "Bekijk Catch of the Day",
      isAutomated: true,
      isPublished: true,
      publishedAt: now,
      createdBy: "connector-engine",
    }).onConflictDoNothing();

    const [updated] = await tx.update(catchScanCandidatesTable).set({
      reviewStatus: "approved",
      reviewedAt: now,
      reviewedBy: input.actorId,
      status: "published",
      catchId: createdCatch.id,
    }).where(and(
      eq(catchScanCandidatesTable.id, candidate.id),
      eq(catchScanCandidatesTable.tenantId, DEFAULT_TENANT_ID),
      eq(catchScanCandidatesTable.reviewStatus, "pending_approval"),
    )).returning();
    if (!updated) throw new Error("Daily Catch candidate changed during approval.");
    return { state: "published", candidate: updated };
  });
}
