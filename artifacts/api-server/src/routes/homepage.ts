import { createHash } from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, count, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import {
  businessSettingsTable,
  catchScanSourcesTable,
  communityPostsTable,
  DEFAULT_TENANT_ID,
  homepageCatchTable,
  newsfeedPostsTable,
  requireDb,
} from "@workspace/db";
import {
  CreateCommunityPostBody,
  CreateHomepageCatchOfTheDayBody,
  CreateHomepageNewsfeedPostBody,
  ModerateCommunityPostBody,
  UpdateHomepageCatchOfTheDayParams,
  UpdateBusinessSettingsBody,
  UpdateHomepageCatchOfTheDayBody,
  UpdateHomepageNewsfeedPostBody,
} from "@workspace/api-zod";
import { adminAccessIdentity, isAdminAccessSession } from "../lib/admin-access";
import {
  buildHomepageCatchDraft,
  buildHomepageCatchPublicationPatch,
  canKeepHomepageCatchPublished,
  canPublishHomepageCatch,
  isValidHomepageCatchSource,
  MAX_PUBLISHED_HOMEPAGE_CATCHES,
  getAmsterdamCatchDayKey,
  selectDailyPublishedHomepageCatch,
} from "../lib/homepage-catch";
import {
  isCitationFromPermittedSource,
  isValidPublicNewsCitation,
  validateCatchFeatureEvidence,
} from "../lib/catch-scanner";

const router: IRouter = Router();
const SETTINGS_ID = "manual-invoice";
const communityRateWindows = new Map<string, { startedAt: number; count: number }>();
const catchResponseFields = {
  id: homepageCatchTable.id,
  title: homepageCatchTable.title,
  address: homepageCatchTable.address,
  summary: homepageCatchTable.summary,
  location: homepageCatchTable.location,
  searchRing: homepageCatchTable.searchRing,
  ring3Region: homepageCatchTable.ring3Region,
  ownerEntered: sql<boolean>`coalesce(${homepageCatchTable.createdBy} = 'admin-access', false)`,
  propertyType: homepageCatchTable.propertyType,
  transformationPotential: homepageCatchTable.transformationPotential,
  observedAt: homepageCatchTable.observedAt,
  remainderUse: homepageCatchTable.remainderUse,
  askingPrice: homepageCatchTable.askingPrice,
  grossYieldPercent: homepageCatchTable.grossYieldPercent,
  energyLabel: homepageCatchTable.energyLabel,
  offeringType: homepageCatchTable.offeringType,
  floorAreaSqm: homepageCatchTable.floorAreaSqm,
  unitCount: homepageCatchTable.unitCount,
  ownerUseAreaSqm: homepageCatchTable.ownerUseAreaSqm,
  monthlyRent: homepageCatchTable.monthlyRent,
  wwsPoints: homepageCatchTable.wwsPoints,
  permitStatus: homepageCatchTable.permitStatus,
  renovationCost: homepageCatchTable.renovationCost,
  monumentStatus: homepageCatchTable.monumentStatus,
  vacancyStatus: homepageCatchTable.vacancyStatus,
  availabilityTiming: homepageCatchTable.availabilityTiming,
  sourceLabel: homepageCatchTable.sourceLabel,
  sourceUrl: homepageCatchTable.sourceUrl,
  featureEvidence: homepageCatchTable.featureEvidence,
  detailUrl: homepageCatchTable.detailUrl,
  isActive: homepageCatchTable.isActive,
  publishedAt: homepageCatchTable.publishedAt,
  createdAt: homepageCatchTable.createdAt,
  updatedAt: homepageCatchTable.updatedAt,
};
const newsResponseFields = {
  id: newsfeedPostsTable.id,
  title: newsfeedPostsTable.title,
  summary: newsfeedPostsTable.summary,
  content: newsfeedPostsTable.content,
  sourceLabel: newsfeedPostsTable.sourceLabel,
  sourceUrl: newsfeedPostsTable.sourceUrl,
  sourceTopic: newsfeedPostsTable.sourceTopic,
  whyRelevant: newsfeedPostsTable.whyRelevant,
  actionLabel: newsfeedPostsTable.actionLabel,
  isAutomated: newsfeedPostsTable.isAutomated,
  isPublished: newsfeedPostsTable.isPublished,
  publishedAt: newsfeedPostsTable.publishedAt,
  archivedAt: newsfeedPostsTable.archivedAt,
  restoredAt: newsfeedPostsTable.restoredAt,
  createdAt: newsfeedPostsTable.createdAt,
  updatedAt: newsfeedPostsTable.updatedAt,
};

function formatNewsPost<T extends { archivedAt: Date | null; restoredAt: Date | null }>(post: T) {
  return {
    ...post,
    archiveStatus: post.archivedAt
      ? ("archived" as const)
      : post.restoredAt
        ? ("restored" as const)
        : ("active" as const),
  };
}

function safeUrl(value: string | null | undefined): boolean {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function validRingAssignment(input: {
  searchRing?: string | null;
  ring3Region?: string | null;
}): boolean {
  return !input.ring3Region || input.searchRing === "ring3";
}

export function isValidIban(value: string): boolean {
  const normalized = value.replace(/\s+/gu, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/u.test(normalized) || normalized.length < 15 || normalized.length > 34) {
    return false;
  }
  const rearranged = `${normalized.slice(4)}${normalized.slice(0, 4)}`;
  let remainder = 0;
  for (const character of rearranged) {
    const digits = character >= "A" && character <= "Z"
      ? String(character.charCodeAt(0) - 55)
      : character;
    for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

function requestAddressKey(req: Request): string {
  const address = req.ip || req.socket?.remoteAddress || "unknown";
  return createHash("sha256").update(address).digest("hex");
}

function allowCommunityPost(addressKey: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const current = communityRateWindows.get(addressKey);
  if (!current || now - current.startedAt >= windowMs) {
    communityRateWindows.set(addressKey, { startedAt: now, count: 1 });
    if (communityRateWindows.size > 5_000) {
      for (const [key, value] of communityRateWindows) {
        if (now - value.startedAt >= windowMs) communityRateWindows.delete(key);
      }
    }
    return true;
  }
  current.count += 1;
  return current.count <= 3;
}

function adminActor(req: Request, res: Response): string | undefined {
  if (isAdminAccessSession(req)) return adminAccessIdentity().actorId;
  if (req.dbUser?.role === "admin") return req.dbUser.id;
  res.status(403).json({ error: "Alleen beheerders hebben toegang." });
  return undefined;
}

function invalid(res: Response, message: string): void {
  res.status(400).json({ error: message });
}

function unavailable(req: Request, res: Response, error: unknown): void {
  req.log?.error({ err: error }, "Homepage PostgreSQL operation failed");
  res.status(503).json({
    error: "De databasebewerking is mislukt. Controleer de PostgreSQL-verbinding en de tabellen bij het opstarten.",
    code: "DATABASE_OPERATION_FAILED",
  });
}

function validId(value: string): boolean {
  return UpdateHomepageCatchOfTheDayParams.safeParse({ id: value }).success;
}

function observedDateValue(value: Date | null | undefined): string | null | undefined {
  if (value === undefined || value === null) return value;
  return value.toISOString().slice(0, 10);
}

async function permittedSourceRecords(db: ReturnType<typeof requireDb>["db"]) {
  return db.select({
    url: catchScanSourcesTable.url,
    permissionStatus: catchScanSourcesTable.permissionStatus,
  }).from(catchScanSourcesTable).where(eq(catchScanSourcesTable.tenantId, DEFAULT_TENANT_ID));
}

router.get("/homepage/catch-of-the-day", async (req, res): Promise<void> => {
  try {
    const { db } = requireDb();
    const [items, sources] = await Promise.all([db
      .select(catchResponseFields)
      .from(homepageCatchTable)
      .where(eq(homepageCatchTable.isActive, true))
      .orderBy(desc(homepageCatchTable.publishedAt), desc(homepageCatchTable.updatedAt))
      .limit(MAX_PUBLISHED_HOMEPAGE_CATCHES * 2), permittedSourceRecords(db)]);
    res.setHeader("Cache-Control", "no-store");
    const permittedItems = items.filter((item) =>
      isCitationFromPermittedSource(item.sourceLabel, item.sourceUrl, sources),
    );
    res.json(selectDailyPublishedHomepageCatch(permittedItems, getAmsterdamCatchDayKey()));
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.get("/homepage/catches", async (req, res): Promise<void> => {
  try {
    const { db } = requireDb();
    const [items, sources] = await Promise.all([db
      .select(catchResponseFields)
      .from(homepageCatchTable)
      .where(eq(homepageCatchTable.isActive, true))
      .orderBy(desc(homepageCatchTable.publishedAt), desc(homepageCatchTable.updatedAt))
      .limit(MAX_PUBLISHED_HOMEPAGE_CATCHES * 2), permittedSourceRecords(db)]);
    res.setHeader("Cache-Control", "no-store");
    res.json(items.filter((item) => isCitationFromPermittedSource(item.sourceLabel, item.sourceUrl, sources)).slice(0, MAX_PUBLISHED_HOMEPAGE_CATCHES));
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.get("/homepage/catches/archive", async (req, res): Promise<void> => {
  try {
    const { db } = requireDb();
    const [items, sources] = await Promise.all([db
      .select(catchResponseFields)
      .from(homepageCatchTable)
      .where(and(eq(homepageCatchTable.isActive, false), isNotNull(homepageCatchTable.publishedAt)))
      .orderBy(desc(homepageCatchTable.publishedAt), desc(homepageCatchTable.updatedAt))
      .limit(500), permittedSourceRecords(db)]);
    res.setHeader("Cache-Control", "no-store");
    res.json(items.filter((item) => isCitationFromPermittedSource(item.sourceLabel, item.sourceUrl, sources)));
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.get("/homepage/newsfeed", async (req, res): Promise<void> => {
  try {
    const { db } = requireDb();
    const [posts, permittedSources] = await Promise.all([
      db
      .select(newsResponseFields)
      .from(newsfeedPostsTable)
      .where(and(eq(newsfeedPostsTable.isPublished, true), isNull(newsfeedPostsTable.archivedAt)))
      .orderBy(desc(newsfeedPostsTable.publishedAt), desc(newsfeedPostsTable.createdAt))
      .limit(24),
      permittedSourceRecords(db),
    ]);
    res.setHeader("Cache-Control", "no-store");
    res.json(posts
      .filter((post) => isCitationFromPermittedSource(post.sourceLabel, post.sourceUrl, permittedSources))
      .slice(0, 8)
      .map(formatNewsPost));
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.get("/community/posts", async (req, res): Promise<void> => {
  try {
    const { db } = requireDb();
    const posts = await db
      .select()
      .from(communityPostsTable)
      .where(eq(communityPostsTable.status, "published"))
      .orderBy(desc(communityPostsTable.createdAt))
      .limit(30);
    res.setHeader("Cache-Control", "no-store");
    res.json(posts);
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.post("/community/posts", async (req, res): Promise<void> => {
  const parsed = CreateCommunityPostBody.safeParse(req.body);
  if (!parsed.success) {
    invalid(res, "Vul een naam en bericht in (maximaal 1.200 tekens).");
    return;
  }
  const addressKey = requestAddressKey(req);
  if (!allowCommunityPost(addressKey)) {
    res.status(429).json({ error: "Je hebt zojuist al berichten geplaatst. Probeer het later opnieuw." });
    return;
  }
  try {
    const { db } = requireDb();
    const [post] = await db
      .insert(communityPostsTable)
      .values({
        authorName: parsed.data.authorName?.trim() || "Bezoeker",
        message: parsed.data.message.trim(),
      })
      .returning();
    res.status(201).json(post);
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.get("/public/manual-invoice-details", async (req, res): Promise<void> => {
  try {
    const { db } = requireDb();
    const [settings] = await db
      .select()
      .from(businessSettingsTable)
      .where(eq(businessSettingsTable.id, SETTINGS_ID))
      .limit(1);
    const visible = Boolean(
      settings?.showIbanOnManualInvoices &&
      settings.iban &&
      isValidIban(settings.iban),
    );
    res.setHeader("Cache-Control", "no-store");
    res.json(visible ? { enabled: true, iban: settings!.iban } : { enabled: false });
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.post("/admin/homepage/catch-of-the-day", async (req, res): Promise<void> => {
  const actorId = adminActor(req, res);
  if (!actorId) return;
  const parsed = CreateHomepageCatchOfTheDayBody.safeParse(req.body);
  if (!parsed.success) {
    invalid(res, "Vul titel, adres, plaats, korte toelichting en bronverwijzing in en controleer de bedragen.");
    return;
  }
  if (!safeUrl(parsed.data.sourceUrl) || !safeUrl(parsed.data.detailUrl)) {
    invalid(res, "Bron- en detaillinks moeten geldige HTTPS-links zonder inloggegevens zijn.");
    return;
  }
  if (!isValidHomepageCatchSource(parsed.data.sourceLabel, parsed.data.sourceUrl)) {
    invalid(res, "Een Catch-concept vereist een bronnaam en geldige HTTPS-bronlink.");
    return;
  }
  if (!validateCatchFeatureEvidence(parsed.data.featureEvidence, parsed.data.sourceUrl)) {
    invalid(res, "Een kenmerk vereist een HTTPS-bronlink van dezelfde bron en een letterlijk broncitaat.");
    return;
  }
  if (!validRingAssignment(parsed.data)) {
    invalid(res, "Kies Ring 3 voordat je een regio van Ring 3 invult.");
    return;
  }
  try {
    const { db } = requireDb();
    const item = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(homepageCatchTable)
      .values(buildHomepageCatchDraft({
        ...parsed.data,
        observedAt: observedDateValue(parsed.data.observedAt),
      }, actorId))
        .returning(catchResponseFields);
      return created;
    });
    res.status(201).json(item);
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.get("/admin/homepage/catch-of-the-day", async (req, res): Promise<void> => {
  if (!adminActor(req, res)) return;
  try {
    const { db } = requireDb();
    res.json(await db.select(catchResponseFields).from(homepageCatchTable).orderBy(desc(homepageCatchTable.updatedAt)).limit(100));
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.patch("/admin/homepage/catch-of-the-day/:id", async (req, res): Promise<void> => {
  if (!adminActor(req, res)) return;
  if (!validId(req.params.id)) {
    res.status(400).json({ error: "Ongeldig item-ID." });
    return;
  }
  const parsed = UpdateHomepageCatchOfTheDayBody.safeParse(req.body);
  if (!parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
    invalid(res, "Er zijn geen geldige wijzigingen ingevuld.");
    return;
  }
  if ((parsed.data.detailUrl !== undefined && !safeUrl(parsed.data.detailUrl)) ||
      (parsed.data.sourceUrl !== undefined && !safeUrl(parsed.data.sourceUrl))) {
    invalid(res, "Bron- en detaillinks moeten geldige HTTPS-links zonder inloggegevens zijn.");
    return;
  }
  if (!validRingAssignment(parsed.data)) {
    invalid(res, "Kies Ring 3 voordat je een regio van Ring 3 invult.");
    return;
  }
  if (parsed.data.isActive !== undefined && !isAdminAccessSession(req)) {
    res.status(403).json({ error: "Alleen de eigenaar via de bestaande PIN-sessie kan een Catch publiceren of intrekken." });
    return;
  }
  try {
    const { db } = requireDb();
    const updated = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('realestatex.homepage-catch'))`);
      const [existing] = await tx
        .select({
          id: homepageCatchTable.id,
          isActive: homepageCatchTable.isActive,
          sourceLabel: homepageCatchTable.sourceLabel,
          sourceUrl: homepageCatchTable.sourceUrl,
        })
        .from(homepageCatchTable)
        .where(eq(homepageCatchTable.id, req.params.id))
        .limit(1);
      if (!existing) return undefined;
      if (
        parsed.data.featureEvidence !== undefined &&
        !validateCatchFeatureEvidence(
          parsed.data.featureEvidence,
          parsed.data.sourceUrl !== undefined ? parsed.data.sourceUrl : existing.sourceUrl,
        )
      ) return { evidenceInvalid: true as const };
      if (!canKeepHomepageCatchPublished(existing, parsed.data)) {
        return { sourceInvalid: true as const };
      }
      if (parsed.data.isActive === true) {
        const sources = await tx.select({
          url: catchScanSourcesTable.url,
          permissionStatus: catchScanSourcesTable.permissionStatus,
        }).from(catchScanSourcesTable).where(eq(catchScanSourcesTable.tenantId, DEFAULT_TENANT_ID));
        if (!isCitationFromPermittedSource(
          parsed.data.sourceLabel !== undefined ? parsed.data.sourceLabel : existing.sourceLabel,
          parsed.data.sourceUrl !== undefined ? parsed.data.sourceUrl : existing.sourceUrl,
          sources,
        )) {
          return { sourceNotPermitted: true as const };
        }
        const [active] = await tx
          .select({ activeCount: count() })
          .from(homepageCatchTable)
          .where(eq(homepageCatchTable.isActive, true));
        if (!canPublishHomepageCatch(active?.activeCount ?? 0, existing.isActive)) {
          return { limitReached: true as const };
        }
      }
      const publicationPatch = buildHomepageCatchPublicationPatch(parsed.data.isActive, new Date());
      const [item] = await tx
        .update(homepageCatchTable)
        .set({
          ...parsed.data,
          observedAt: observedDateValue(parsed.data.observedAt),
          ...publicationPatch,
          updatedAt: new Date(),
        })
        .where(eq(homepageCatchTable.id, req.params.id))
        .returning(catchResponseFields);
      return { item };
    });
    if (!updated) {
      res.status(404).json({ error: "Catch of the Day niet gevonden." });
      return;
    }
    if ("sourceInvalid" in updated) {
      res.status(400).json({
        error: "Publiceren kan alleen met een bronnaam en geldige HTTPS-bronlink.",
        code: "CATCH_SOURCE_REQUIRED",
      });
      return;
    }
    if ("sourceNotPermitted" in updated) {
      invalid(res, "Publiceren vereist een door de eigenaar bevestigde bron uit het bronregister.");
      return;
    }
    if ("evidenceInvalid" in updated) {
      res.status(400).json({
        error: "Een kenmerk vereist een HTTPS-bronlink van dezelfde bron en een letterlijk broncitaat.",
        code: "CATCH_FEATURE_EVIDENCE_REQUIRED",
      });
      return;
    }
    if ("limitReached" in updated) {
      res.status(409).json({
        error: "Er kunnen maximaal drie gepubliceerde catches tegelijk actief zijn.",
        code: "MAX_PUBLISHED_CATCHES",
      });
      return;
    }
    if (!updated.item) {
      res.status(404).json({ error: "Catch of the Day niet gevonden." });
      return;
    }
    res.json(updated.item);
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.delete("/admin/homepage/catch-of-the-day/:id", async (req, res): Promise<void> => {
  if (!adminActor(req, res)) return;
  if (!validId(req.params.id)) {
    res.status(400).json({ error: "Ongeldig item-ID." });
    return;
  }
  try {
    const { db } = requireDb();
    const [deleted] = await db
      .delete(homepageCatchTable)
      .where(eq(homepageCatchTable.id, req.params.id))
      .returning({ id: homepageCatchTable.id });
    if (!deleted) {
      res.status(404).json({ error: "Catch of the Day niet gevonden." });
      return;
    }
    res.sendStatus(204);
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.get("/admin/homepage/newsfeed", async (req, res): Promise<void> => {
  if (!adminActor(req, res)) return;
  try {
    const { db } = requireDb();
    const posts = await db
      .select(newsResponseFields)
      .from(newsfeedPostsTable)
      .orderBy(desc(newsfeedPostsTable.updatedAt))
      .limit(100);
    res.json(posts.map(formatNewsPost));
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.post("/admin/homepage/newsfeed", async (req, res): Promise<void> => {
  const actorId = adminActor(req, res);
  if (!actorId) return;
  const parsed = CreateHomepageNewsfeedPostBody.safeParse(req.body);
  if (!parsed.success) {
    invalid(res, "Controleer titel, samenvatting en berichttekst.");
    return;
  }
  if (!safeUrl(parsed.data.sourceUrl)) {
    invalid(res, "Een bronlink moet een geldige HTTPS-link zijn.");
    return;
  }
  if (parsed.data.isPublished && !isValidPublicNewsCitation(parsed.data.sourceLabel ?? null, parsed.data.sourceUrl ?? null)) {
    invalid(res, "Publiceren kan alleen met een bronnaam en HTTPS-bronlink.");
    return;
  }
  try {
    const { db } = requireDb();
    if (parsed.data.isPublished) {
      const permittedSources = await db.select({
        url: catchScanSourcesTable.url,
        permissionStatus: catchScanSourcesTable.permissionStatus,
      }).from(catchScanSourcesTable).where(and(
        eq(catchScanSourcesTable.tenantId, DEFAULT_TENANT_ID),
        eq(catchScanSourcesTable.permissionStatus, "owner_confirmed"),
      ));
      if (!isCitationFromPermittedSource(parsed.data.sourceLabel ?? null, parsed.data.sourceUrl ?? null, permittedSources)) {
        invalid(res, "Publiceren vereist een bronnaam en een door de eigenaar bevestigde bron uit het bronregister.");
        return;
      }
    }
    const now = new Date();
    const [post] = await db
      .insert(newsfeedPostsTable)
      .values({
        ...parsed.data,
        publishedAt: parsed.data.isPublished ? now : null,
        createdBy: actorId,
      })
      .returning(newsResponseFields);
    res.status(201).json(formatNewsPost(post!));
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.patch("/admin/homepage/newsfeed/:id", async (req, res): Promise<void> => {
  if (!adminActor(req, res)) return;
  if (!validId(req.params.id)) {
    res.status(400).json({ error: "Ongeldig bericht-ID." });
    return;
  }
  const parsed = UpdateHomepageNewsfeedPostBody.safeParse(req.body);
  if (!parsed.success || Object.keys(parsed.data ?? {}).length === 0) {
    invalid(res, "Er zijn geen geldige wijzigingen ingevuld.");
    return;
  }
  if (parsed.data.sourceUrl !== undefined && !safeUrl(parsed.data.sourceUrl)) {
    invalid(res, "Een bronlink moet een geldige HTTPS-link zijn.");
    return;
  }
  try {
    const { db } = requireDb();
    const [existing] = await db
      .select(newsResponseFields)
      .from(newsfeedPostsTable)
      .where(eq(newsfeedPostsTable.id, req.params.id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: "Nieuwsbericht niet gevonden." });
      return;
    }
    const now = new Date();
    const isPublished = existing.archivedAt ? false : (parsed.data.isPublished ?? existing.isPublished);
    if (
      isPublished &&
      !isValidPublicNewsCitation(
        parsed.data.sourceLabel ?? existing.sourceLabel,
        parsed.data.sourceUrl ?? existing.sourceUrl,
      )
    ) {
      invalid(res, "Publiceren kan alleen met een bronnaam en HTTPS-bronlink.");
      return;
    }
    if (isPublished) {
      const permittedSources = await db.select({
        url: catchScanSourcesTable.url,
        permissionStatus: catchScanSourcesTable.permissionStatus,
      }).from(catchScanSourcesTable).where(and(
        eq(catchScanSourcesTable.tenantId, DEFAULT_TENANT_ID),
        eq(catchScanSourcesTable.permissionStatus, "owner_confirmed"),
      ));
      if (!isCitationFromPermittedSource(
        parsed.data.sourceLabel ?? existing.sourceLabel,
        parsed.data.sourceUrl ?? existing.sourceUrl,
        permittedSources,
      )) {
        invalid(res, "Publiceren vereist een bronnaam en een door de eigenaar bevestigde bron uit het bronregister.");
        return;
      }
    }
    const [updated] = await db
      .update(newsfeedPostsTable)
      .set({
        ...parsed.data,
        isPublished,
        publishedAt: isPublished ? existing.publishedAt ?? now : (existing.archivedAt ? existing.publishedAt : null),
        updatedAt: now,
      })
      .where(eq(newsfeedPostsTable.id, req.params.id))
      .returning(newsResponseFields);
    res.json(formatNewsPost(updated!));
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.post("/admin/homepage/newsfeed/:id/archive", async (req, res): Promise<void> => {
  if (!adminActor(req, res)) return;
  if (!validId(req.params.id)) {
    res.status(400).json({ error: "Ongeldig bericht-ID." });
    return;
  }
  try {
    const { db } = requireDb();
    const [existing] = await db
      .select(newsResponseFields)
      .from(newsfeedPostsTable)
      .where(eq(newsfeedPostsTable.id, req.params.id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: "Nieuwsbericht niet gevonden." });
      return;
    }
    if (existing.archivedAt) {
      res.json(formatNewsPost(existing));
      return;
    }
    const now = new Date();
    const [archived] = await db
      .update(newsfeedPostsTable)
      .set({
        archivedAt: now,
        isPublished: false,
        updatedAt: now,
      })
      .where(eq(newsfeedPostsTable.id, req.params.id))
      .returning(newsResponseFields);
    res.json(formatNewsPost(archived!));
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.post("/admin/homepage/newsfeed/:id/restore", async (req, res): Promise<void> => {
  if (!adminActor(req, res)) return;
  if (!validId(req.params.id)) {
    res.status(400).json({ error: "Ongeldig bericht-ID." });
    return;
  }
  try {
    const { db } = requireDb();
    const [existing] = await db
      .select(newsResponseFields)
      .from(newsfeedPostsTable)
      .where(eq(newsfeedPostsTable.id, req.params.id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: "Nieuwsbericht niet gevonden." });
      return;
    }
    if (!existing.archivedAt) {
      res.json(formatNewsPost(existing));
      return;
    }
    const now = new Date();
    const [restored] = await db
      .update(newsfeedPostsTable)
      .set({
        archivedAt: null,
        restoredAt: now,
        isPublished: existing.publishedAt !== null,
        updatedAt: now,
      })
      .where(eq(newsfeedPostsTable.id, req.params.id))
      .returning(newsResponseFields);
    res.json(formatNewsPost(restored!));
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.delete("/admin/homepage/newsfeed/:id", async (req, res): Promise<void> => {
  if (!adminActor(req, res)) return;
  if (!validId(req.params.id)) {
    res.status(400).json({ error: "Ongeldig bericht-ID." });
    return;
  }
  try {
    const { db } = requireDb();
    const [deleted] = await db
      .delete(newsfeedPostsTable)
      .where(eq(newsfeedPostsTable.id, req.params.id))
      .returning({ id: newsfeedPostsTable.id });
    if (!deleted) {
      res.status(404).json({ error: "Nieuwsbericht niet gevonden." });
      return;
    }
    res.sendStatus(204);
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.get("/admin/community/posts", async (req, res): Promise<void> => {
  if (!adminActor(req, res)) return;
  try {
    const { db } = requireDb();
    res.json(await db.select().from(communityPostsTable).orderBy(desc(communityPostsTable.createdAt)).limit(100));
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.patch("/admin/community/posts/:id", async (req, res): Promise<void> => {
  if (!adminActor(req, res)) return;
  if (!validId(req.params.id)) {
    res.status(400).json({ error: "Ongeldig bericht-ID." });
    return;
  }
  const parsed = ModerateCommunityPostBody.safeParse(req.body);
  if (!parsed.success) {
    invalid(res, "Kies publiceren of verbergen.");
    return;
  }
  try {
    const { db } = requireDb();
    const [updated] = await db
      .update(communityPostsTable)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(eq(communityPostsTable.id, req.params.id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: "Communitybericht niet gevonden." });
      return;
    }
    res.json(updated);
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.delete("/admin/community/posts/:id", async (req, res): Promise<void> => {
  if (!adminActor(req, res)) return;
  if (!validId(req.params.id)) {
    res.status(400).json({ error: "Ongeldig bericht-ID." });
    return;
  }
  try {
    const { db } = requireDb();
    const [deleted] = await db
      .delete(communityPostsTable)
      .where(eq(communityPostsTable.id, req.params.id))
      .returning({ id: communityPostsTable.id });
    if (!deleted) {
      res.status(404).json({ error: "Communitybericht niet gevonden." });
      return;
    }
    res.sendStatus(204);
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.get("/admin/business-settings", async (req, res): Promise<void> => {
  if (!adminActor(req, res)) return;
  try {
    const { db } = requireDb();
    const [settings] = await db
      .select()
      .from(businessSettingsTable)
      .where(eq(businessSettingsTable.id, SETTINGS_ID))
      .limit(1);
    res.json(settings ?? {
      id: SETTINGS_ID,
      iban: null,
      showIbanOnManualInvoices: false,
      updatedAt: null,
      updatedBy: null,
    });
  } catch (error) {
    unavailable(req, res, error);
  }
});

router.put("/admin/business-settings", async (req, res): Promise<void> => {
  const actorId = adminActor(req, res);
  if (!actorId) return;
  const parsed = UpdateBusinessSettingsBody.safeParse(req.body);
  if (!parsed.success) {
    invalid(res, "Controleer de IBAN-instelling.");
    return;
  }
  const iban = parsed.data.iban?.replace(/\s+/gu, "").toUpperCase() || null;
  if (parsed.data.showIbanOnManualInvoices && (!iban || !isValidIban(iban))) {
    invalid(res, "Vul een geldige IBAN in voordat je deze op handmatige facturen toont.");
    return;
  }
  if (iban && !isValidIban(iban)) {
    invalid(res, "De IBAN is ongeldig. Controleer het rekeningnummer.");
    return;
  }
  try {
    const { db } = requireDb();
    const [settings] = await db
      .insert(businessSettingsTable)
      .values({
        id: SETTINGS_ID,
        iban,
        showIbanOnManualInvoices: parsed.data.showIbanOnManualInvoices,
        updatedAt: new Date(),
        updatedBy: actorId,
      })
      .onConflictDoUpdate({
        target: businessSettingsTable.id,
        set: {
          iban,
          showIbanOnManualInvoices: parsed.data.showIbanOnManualInvoices,
          updatedAt: new Date(),
          updatedBy: actorId,
        },
      })
      .returning();
    res.json(settings);
  } catch (error) {
    unavailable(req, res, error);
  }
});

export default router;
