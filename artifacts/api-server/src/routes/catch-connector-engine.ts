import { randomUUID, timingSafeEqual } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { Router, type IRouter, type Request, type Response } from "express";
import {
  DEFAULT_TENANT_ID,
  catchConnectorRunsTable,
  catchConnectorSourceRunsTable,
  catchScanCandidatesTable,
  catchScanSourcesTable,
  newsfeedPostsTable,
  requireDb,
} from "@workspace/db";
import { adminAccessIdentity, isAdminAccessSession } from "../lib/admin-access";
import {
  createPropertyEnrichmentLookup,
  lookupPropertyEnrichment,
} from "../lib/property-enrichment";
import {
  asCatchFeatureEvidence,
  classifyConnectorNews,
  fetchConnectorItems,
  type ConnectorFetchResult,
  type EngineSource,
  type NormalizedPropertyItem,
} from "../lib/connector-engine";
import {
  canonicalScannerUrl,
  getAmsterdamDayKey,
  isVerifiedPublicConnectorUrl,
  scoreCatchScannerCandidate,
  validateCatchFeatureEvidence,
  validateScannerCandidate,
} from "../lib/catch-scanner";
import { prepareDailyCatchApproval } from "../lib/catch-approval-queue";
import { getConnectorSchedulerStatus } from "../lib/connector-scheduler";

const router: IRouter = Router();
const MAX_SOURCES_PER_RUN = 40;

type Trigger = "pin" | "cron";

function hasCronAuthorization(req: Request, expected = process.env.CATCH_CONNECTOR_CRON_TOKEN): boolean {
  if (!expected?.trim()) return false;
  const match = req.get("authorization")?.match(/^Bearer\s+(.+)$/iu);
  if (!match?.[1]) return false;
  const expectedBytes = Buffer.from(expected.trim());
  const suppliedBytes = Buffer.from(match[1].trim());
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

function runResponse(
  run: typeof catchConnectorRunsTable.$inferSelect,
  sourceResults: Array<typeof catchConnectorSourceRunsTable.$inferSelect>,
) {
  return {
    id: run.id,
    runKey: run.runKey,
    trigger: run.trigger === "cron" ? "cron" as const : "pin" as const,
    status: run.status as "running" | "completed" | "partial" | "empty" | "failed",
    sourceCount: run.sourceCount,
    candidateCount: run.candidateCount,
    newsCount: run.newsCount,
    failureCount: run.failureCount,
    safeSummary: run.safeSummary,
    startedAt: run.startedAt.toISOString(),
    completedAt: run.completedAt?.toISOString() ?? null,
    sourceResults: sourceResults.map((result) => ({
      sourceId: result.sourceId ?? null,
      status: result.status as ConnectorFetchResult["status"],
      candidateCount: result.candidateCount,
      newsCount: result.newsCount,
      errorCategory: result.errorCategory ?? null,
      durationMs: result.durationMs,
    })),
  };
}

async function readRunResults(
  database: ReturnType<typeof requireDb>["db"],
  runIds: string[],
) {
  if (!database || runIds.length === 0) return [];
  return database
    .select()
    .from(catchConnectorSourceRunsTable)
    .where(and(
      eq(catchConnectorSourceRunsTable.tenantId, DEFAULT_TENANT_ID),
      inArray(catchConnectorSourceRunsTable.runId, runIds),
    ))
    .orderBy(desc(catchConnectorSourceRunsTable.createdAt));
}

function itemEvidence(item: NormalizedPropertyItem): NormalizedPropertyItem["featureEvidence"] {
  if (!validateCatchFeatureEvidence(item.featureEvidence, item.sourceUrl)) return undefined;
  return item.featureEvidence;
}

async function enrichProperty(
  item: NormalizedPropertyItem,
  propertyLookup: typeof lookupPropertyEnrichment,
) {
  if (!item.address?.trim()) return { municipality: null, evidence: {} };
  try {
    const result = await propertyLookup(item.address);
    const match = result.status === "matched" && result.results.length === 1
      ? result.results[0]
      : undefined;
    if (!match) return { municipality: null, evidence: {} };
    return {
      municipality: match.municipality || null,
      evidence: match.evidence,
    };
  } catch {
    return { municipality: null, evidence: {} };
  }
}

async function runOneSource(
  database: NonNullable<ReturnType<typeof requireDb>["db"]>,
  source: EngineSource & { targetIds: string[] },
  runId: string,
  actorId: string,
  now: Date,
  env: NodeJS.ProcessEnv,
  fetcher: typeof fetch,
  propertyLookup: typeof lookupPropertyEnrichment,
): Promise<typeof catchConnectorSourceRunsTable.$inferSelect> {
  const startedAt = performance.now();
  let candidateCount = 0;
  let newsCount = 0;
  let result = await fetchConnectorItems(source, { fetcher, env, now });

  if (result.status === "completed") {
    for (const entry of result.items) {
      let stage = "candidate_prepare";
      try {
        if (entry.kind === "news") {
          stage = "news_insert";
          const classified = classifyConnectorNews(entry.title, entry.excerpt);
          if (!classified) continue;
          const sourceDateNote = entry.sourceDate
            ? `${entry.sourceDateLabel ?? "Bron datum"}: ${entry.sourceDate}. `
            : "";
          const citedSummary = `${sourceDateNote}${entry.excerpt}`.slice(0, 1200);
          const [inserted] = await database.insert(newsfeedPostsTable).values({
            title: entry.title,
            summary: citedSummary,
            content: citedSummary,
            sourceLabel: source.name,
            sourceUrl: entry.sourceUrl,
            sourceId: source.id,
            sourceExternalId: entry.externalId,
            sourceTopic: classified.topic,
            whyRelevant: `${classified.whyRelevant} Risico: ${classified.riskNote}`,
            actionLabel: classified.actionLabel,
            isAutomated: true,
            isPublished: false,
            publishedAt: null,
            createdBy: "connector-engine",
          }).onConflictDoNothing().returning({ id: newsfeedPostsTable.id });
          if (inserted) newsCount += 1;
          continue;
        }

        const targetId = source.targetIds[0];
        if (!targetId) continue;
        stage = "property_enrichment";
        const sourceFeatureEvidence = itemEvidence(entry) ?? {};
        const evidencedPrice = sourceFeatureEvidence.asking_price?.value.trim() === String(entry.askingPrice)
          ? entry.askingPrice
          : null;
        const enrichment = await enrichProperty(entry, propertyLookup);
        const enrichmentEvidence = enrichment.evidence;
        const mappedEvidence = asCatchFeatureEvidence(enrichmentEvidence);
        const featureEvidence = {
          ...sourceFeatureEvidence,
          ...(sourceFeatureEvidence.floor_area ? {} : mappedEvidence.floor_area ? { floor_area: mappedEvidence.floor_area } : {}),
          ...(sourceFeatureEvidence.energy_label ? {} : mappedEvidence.energy_label ? { energy_label: mappedEvidence.energy_label } : {}),
          ...(mappedEvidence.build_year ? { build_year: mappedEvidence.build_year } : {}),
        };
        stage = "candidate_validate";
        const checked = validateScannerCandidate({
          targetId,
          title: entry.title,
          sourceUrl: entry.sourceUrl,
          citationExcerpt: entry.excerpt,
          address: entry.address ?? enrichment.evidence.address?.value ?? null,
          location: entry.location ?? enrichment.municipality,
          askingPrice: evidencedPrice,
          featureEvidence,
        }, {
          id: source.id,
          name: source.name,
          url: source.url,
          permissionStatus: source.permissionStatus,
          targetIds: source.targetIds,
          publicDataVerified: source.permissionStatus === "open_public_data" &&
            isVerifiedPublicConnectorUrl(source.url),
        });
        if (!checked.ok) {
          result = { ...result, errorCategory: "candidate_validation_failed" };
          continue;
        }
        stage = "candidate_score";
        const score = scoreCatchScannerCandidate({
          sourceUrl: checked.sourceUrl,
          location: entry.location ?? enrichment.municipality ?? undefined,
          askingPrice: evidencedPrice,
          featureEvidence,
        });
        stage = "candidate_insert";
        const [inserted] = await database.insert(catchScanCandidatesTable).values({
          tenantId: DEFAULT_TENANT_ID,
          sourceId: source.id,
          runId: null,
          connectorRunId: runId,
          targetId,
          dayKey: getAmsterdamDayKey(now),
          sourceName: source.name,
          sourceUrl: checked.sourceUrl,
          sourceUrlKey: checked.sourceUrlKey,
          externalId: entry.externalId,
          title: entry.title,
          address: entry.address ?? enrichment.evidence.address?.value ?? null,
          normalizedAddress: checked.normalizedAddress,
          location: entry.location ?? enrichment.municipality ?? null,
          askingPrice: evidencedPrice,
          citationExcerpt: entry.excerpt,
          featureEvidence,
          enrichmentEvidence,
          matchScore: score.matchScore,
          scoreCap: score.scoreCap,
          scoreCapReason: score.scoreCapReason,
          scoreExplanation: score.scoreExplanation,
          scoreVersion: score.scoreVersion,
          status: "concept",
          intakeType: "permitted_feed",
          createdBy: actorId,
        }).onConflictDoNothing().returning({ id: catchScanCandidatesTable.id });
        if (inserted) candidateCount += 1;
      } catch (error) {
        const rawCode = error && typeof error === "object" &&
          "code" in error && typeof error.code === "string" &&
          /^[0-9A-Z_]{1,32}$/u.test(error.code)
          ? error.code
          : undefined;
        const cause = error && typeof error === "object" && "cause" in error ? error.cause : undefined;
        const causeCode = cause && typeof cause === "object" &&
          "code" in cause && typeof cause.code === "string" &&
          /^[0-9A-Z_]{1,32}$/u.test(cause.code)
          ? cause.code
          : undefined;
        const dbCode = rawCode ?? causeCode;
        const code = dbCode
          ? `database_${dbCode}`
          : `${stage}_failed`;
        result = { ...result, errorCategory: code };
      }
    }
  }

  const status = result.status === "failed" ||
      (result.status === "completed" && Boolean(result.errorCategory))
    ? "failed"
    : result.status === "completed" && candidateCount === 0 && newsCount === 0
      ? "empty"
      : result.status;
  const [saved] = await database.insert(catchConnectorSourceRunsTable).values({
    tenantId: DEFAULT_TENANT_ID,
    runId,
    sourceId: source.id,
    status,
    candidateCount,
    newsCount,
    errorCategory: result.errorCategory,
    durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
    createdAt: now,
  }).returning();
  await database.update(catchScanSourcesTable).set({
    lastRunAt: now,
    lastRunStatus: status,
    lastResultCount: candidateCount + newsCount,
    lastErrorCategory: result.errorCategory,
    updatedAt: now,
  }).where(and(
    eq(catchScanSourcesTable.id, source.id),
    eq(catchScanSourcesTable.tenantId, DEFAULT_TENANT_ID),
  ));
  if (!saved) throw new Error("Connector source run was not stored.");
  return saved;
}

export async function executeCatchConnectorRun(options: {
  trigger: Trigger;
  actorId: string;
  now?: Date;
  env?: NodeJS.ProcessEnv;
  fetcher?: typeof fetch;
  propertyLookup?: typeof lookupPropertyEnrichment;
  sourceIds?: string[];
}): Promise<ReturnType<typeof runResponse>> {
  const { db: database } = requireDb();
  if (!database) throw new Error("Connector engine requires PostgreSQL.");
  const now = options.now ?? new Date();
  const env = options.env ?? process.env;
  const fetcher = options.fetcher ?? fetch;
  const propertyLookup = options.propertyLookup ??
    createPropertyEnrichmentLookup({ fetcher, now: () => now, epOnlineApiKey: env.EP_ONLINE_API_KEY ?? null });
  const dayKey = getAmsterdamDayKey(now);
  const runKey = options.trigger === "cron" ? `nightly:${dayKey}` : `pin:${dayKey}:${randomUUID()}`;

  const [created] = await database.insert(catchConnectorRunsTable).values({
    tenantId: DEFAULT_TENANT_ID,
    runKey,
    trigger: options.trigger,
    status: "running",
    startedAt: now,
    createdBy: options.actorId,
  }).onConflictDoNothing().returning();
  if (!created) {
    const [existing] = await database.select().from(catchConnectorRunsTable).where(and(
      eq(catchConnectorRunsTable.tenantId, DEFAULT_TENANT_ID),
      eq(catchConnectorRunsTable.runKey, runKey),
    )).limit(1);
    if (!existing) throw new Error("Existing connector run could not be read.");
    await prepareDailyCatchApproval(dayKey);
    const results = await readRunResults(database, [existing.id]);
    return runResponse(existing, results);
  }

  let candidateCount = 0;
  let newsCount = 0;
  let failureCount = 0;
  let selectionPrepared = true;
  let eligibleSourceCount = 0;
  const sourceConditions = [eq(catchScanSourcesTable.tenantId, DEFAULT_TENANT_ID)];
  if (options.sourceIds) sourceConditions.push(inArray(catchScanSourcesTable.id, options.sourceIds));
  const sourceRows = await database.select().from(catchScanSourcesTable)
    .where(and(...sourceConditions))
    .orderBy(desc(catchScanSourcesTable.createdAt))
    .limit(MAX_SOURCES_PER_RUN);
  for (const row of sourceRows) {
    const source: EngineSource & { targetIds: string[] } = {
      id: row.id,
      name: row.name,
      url: row.url,
      sourceType: row.sourceType,
      connectorKind: row.connectorKind,
      permissionStatus: row.permissionStatus,
      permissionEvidenceUrl: row.permissionEvidenceUrl,
      credentialEnvName: row.credentialEnvName,
      licenseTermsUrl: row.licenseTermsUrl,
      targetIds: row.targetIds ?? [],
    };
    if (source.connectorKind !== "manual") eligibleSourceCount += 1;
    try {
      const result = await runOneSource(
        database,
        source,
        created.id,
        options.actorId,
        now,
        env,
        fetcher,
        propertyLookup,
      );
      candidateCount += result.candidateCount;
      newsCount += result.newsCount;
      if (result.status === "failed") failureCount += 1;
    } catch {
      failureCount += 1;
      await database.insert(catchConnectorSourceRunsTable).values({
        tenantId: DEFAULT_TENANT_ID,
        runId: created.id,
        sourceId: source.id,
        status: "failed",
        candidateCount: 0,
        newsCount: 0,
        errorCategory: "source_processing_failed",
        durationMs: 0,
        createdAt: now,
      }).onConflictDoNothing();
    }
  }
  try {
    await prepareDailyCatchApproval(dayKey);
  } catch {
    selectionPrepared = false;
    failureCount += 1;
  }
  const status = failureCount > 0
    ? (candidateCount + newsCount > 0 ? "partial" : "failed")
    : candidateCount + newsCount > 0
      ? "completed"
      : "empty";
  const baseSummary = sourceRows.length === 0
    ? "Er zijn geen geregistreerde bronnen; er is niets opgehaald."
    : eligibleSourceCount === 0
      ? "Er zijn geen actieve connectors met toestemming; er is niets opgehaald."
      : failureCount > 0
        ? `${failureCount} bron(nen) faalden geïsoleerd; overige bronnen zijn verwerkt.`
        : candidateCount + newsCount > 0
          ? `${candidateCount} concept(en) en ${newsCount} relevante nieuwsitems verwerkt; Catches zijn niet gepubliceerd.`
          : "De toegestane bronnen leverden geen nieuwe relevante items op.";
  const safeSummary = selectionPrepared
    ? baseSummary
    : `${baseSummary} De dagelijkse goedkeurselectie kon niet worden klaargezet.`;
  const [completed] = await database.update(catchConnectorRunsTable).set({
    status,
    sourceCount: sourceRows.length,
    candidateCount,
    newsCount,
    failureCount,
    safeSummary,
    completedAt: now,
  }).where(and(
    eq(catchConnectorRunsTable.id, created.id),
    eq(catchConnectorRunsTable.tenantId, DEFAULT_TENANT_ID),
  )).returning();
  if (!completed) throw new Error("Connector run was not finalized.");
  const sourceResults = await readRunResults(database, [completed.id]);
  return runResponse(completed, sourceResults);
}

router.get("/admin/catch-scanner/engine/runs", async (req, res): Promise<void> => {
  if (!isAdminAccessSession(req)) {
    res.status(403).json({ error: "PIN-beheerdersessie vereist." });
    return;
  }
  try {
    const { db: database } = requireDb();
    const runs = await database.select().from(catchConnectorRunsTable)
      .where(eq(catchConnectorRunsTable.tenantId, DEFAULT_TENANT_ID))
      .orderBy(desc(catchConnectorRunsTable.startedAt))
      .limit(20);
    const results = await readRunResults(database, runs.map((run) => run.id));
    res.json(runs.map((run) => runResponse(
      run,
      results.filter((result) => result.runId === run.id),
    )));
  } catch {
    req.log?.error({ stage: "connector-engine.history" }, "Connector run history unavailable");
    res.status(503).json({ error: "De connector-rungeschiedenis is tijdelijk niet beschikbaar." });
  }
});

router.post("/admin/catch-scanner/engine/run", async (req: Request, res: Response): Promise<void> => {
  const isPin = isAdminAccessSession(req);
  const scheduler = getConnectorSchedulerStatus();
  if (!isPin && scheduler.state !== "ready") {
    req.log?.warn({
      stage: "connector-engine.cron-disabled",
      schedulerState: scheduler.state,
    }, "Catch connector cron request refused because scheduling is not ready");
    res.status(503).json({
      error: scheduler.reason,
      code: "CONNECTOR_CRON_NOT_READY",
    });
    return;
  }
  const isCron = !isPin && hasCronAuthorization(req);
  if (!isPin && !isCron) {
    res.status(403).json({ error: "PIN-beheerdersessie of ingestelde cron-autorisatie vereist." });
    return;
  }
  const actorId = isPin ? adminAccessIdentity().actorId : "external-cron";
  try {
    const result = await executeCatchConnectorRun({
      trigger: isPin ? "pin" : "cron",
      actorId,
    });
    req.log?.info({
      runId: result.id,
      status: result.status,
      sourceCount: result.sourceCount,
      candidateCount: result.candidateCount,
      newsCount: result.newsCount,
      failureCount: result.failureCount,
    }, "Catch connector engine run finished");
    res.json(result);
  } catch {
    req.log?.error({ stage: "connector-engine.run" }, "Catch connector engine failed");
    res.status(503).json({ error: "De connector-run kon niet worden voltooid. Er is niets gepubliceerd." });
  }
});

export default router;
