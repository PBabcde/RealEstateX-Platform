import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { db, DEFAULT_TENANT_ID } from "@workspace/db";
import {
  auditEventsTable,
  chatMessagesTable,
  chatSessionsTable,
  energyxSyncsTable,
  moduleDataTable,
  propertiesTable,
  usersTable,
} from "@workspace/db/schema";
import { appendAuditEvent, registerTrustMetadata } from "./enterprise-core";
import { propertyOwnerIdsForTenant } from "./realestatex-owner-scope";
import { and, asc, eq, inArray, sql } from "drizzle-orm";

export type PropertyRecord = {
  propertyId: string;
  ownerId: string;
  naam?: string | null;
  postcode?: string | null;
  plaats?: string | null;
  huurprijs?: number | null;
  marktwaarde?: number | null;
  createdAt?: string;
  updatedAt?: string;
  adres: string;
  type: string;
  bouwjaar: number;
  woonoppervlak: number;
  perceel?: number | null;
  energielabel: string;
  kenmerken?: Record<string, string>;
};

export type ChatMessageRecord = {
  role: "user" | "assistant";
  content: string;
  at: string;
};

export type ChatSessionRecord = {
  sessionId: string;
  userId: string;
  createdAt: string;
  messages: ChatMessageRecord[];
};

export type AuditEventRecord = {
  eventId: string;
  tenantId: string;
  action: string;
  entityType: string;
  entityId?: string;
  actorId?: string;
  metadata: Record<string, unknown>;
  at: string;
};

const storagePath = path.join(process.cwd(), "storage", "realestateX");
const postgresEnabled = Boolean(db);
export const storageMode: "postgres" | "json" = postgresEnabled
  ? "postgres"
  : "json";

const initialProperties: Record<string, PropertyRecord> = {};

const defaultMarket = {
  status: "ok",
  trend: "Stijgende markt in stedelijke gebieden",
  change: 3.7,
  period: "Q3 2026",
};
let initialisationPromise: Promise<void> | undefined;

function ensureStorage(): void {
  fs.mkdirSync(storagePath, { recursive: true });
}

function filePath(filename: string): string {
  if (filename.includes("/") || filename.includes("\\") || filename.includes("..")) {
    throw new Error(`Invalid storage filename: "${filename}"`);
  }
  ensureStorage();
  return path.join(storagePath, filename);
}

export function readJson<T>(filename: string, fallback: T): T {
  const target = filePath(filename);
  if (!fs.existsSync(target)) {
    writeJson(filename, fallback);
    return fallback;
  }

  try {
    return JSON.parse(fs.readFileSync(target, "utf8")) as T;
  } catch (error) {
    throw new Error(
      `Storage file "${filename}" is unreadable or contains invalid JSON`,
      { cause: error },
    );
  }
}

export function writeJson<T>(filename: string, data: T): void {
  const target = filePath(filename);
  const temporary = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(temporary, target);
}

function requirePostgres() {
  if (!db) {
    throw new Error(
      "PostgreSQL storage is not configured. Set DATABASE_URL or explicitly run one API instance with JSON storage.",
    );
  }
  return db;
}

function propertyFromRow(row: typeof propertiesTable.$inferSelect): PropertyRecord {
  return {
    propertyId: row.propertyId,
    ownerId: row.ownerId,
    naam: row.naam,
    postcode: row.postcode,
    plaats: row.plaats,
    huurprijs: row.huurprijs,
    marktwaarde: row.marktwaarde,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    adres: row.adres,
    type: row.type,
    bouwjaar: row.bouwjaar,
    woonoppervlak: row.woonoppervlak,
    ...(row.perceel == null ? {} : { perceel: row.perceel }),
    energielabel: row.energielabel,
    kenmerken: row.kenmerken,
  };
}

function auditEvent(
  action: string,
  entityType: string,
  entityId: string | undefined,
  metadata: Record<string, unknown>,
  actorId?: string,
  tenantId = DEFAULT_TENANT_ID,
): AuditEventRecord {
  return {
    eventId: randomUUID(),
    tenantId,
    action,
    entityType,
    ...(entityId ? { entityId } : {}),
    ...(actorId ? { actorId } : {}),
    metadata,
    at: new Date().toISOString(),
  };
}

type AuditExecutor = Pick<
  NonNullable<typeof db>,
  "execute" | "insert" | "select"
>;

async function recordAudit(
  event: AuditEventRecord,
  transaction?: AuditExecutor,
): Promise<void> {
  if (postgresEnabled) {
    const database = transaction ?? requirePostgres();
    await appendAuditEvent(database, {
      eventId: event.eventId,
      tenantId: event.tenantId,
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId,
      actorId: event.actorId,
      metadata: event.metadata,
      createdAt: new Date(event.at),
    });
    return;
  }

  const events = readJson<AuditEventRecord[]>("audit.json", []);
  events.push(event);
  writeJson("audit.json", events);
}

export function initialiseRealEstateStorage(): Promise<void> {
  if (!initialisationPromise) {
    initialisationPromise = (async () => {
      if (postgresEnabled) {
        await requirePostgres().execute(sql`select 1`);
        return;
      }

      ensureStorage();
      await loadProperties();
      readJson("valuations.json", {});
      readJson("rentals.json", {});
      readJson("mortgages.json", {});
      readJson("market.json", defaultMarket);
      readJson("audit.json", []);
    })().catch((error: unknown) => {
      initialisationPromise = undefined;
      throw error;
    });
  }
  return initialisationPromise;
}

export async function loadProperties(
  ownerId?: string,
): Promise<Record<string, PropertyRecord>> {
  if (postgresEnabled) {
    const rows = await requirePostgres()
      .select()
      .from(propertiesTable)
      .where(ownerId ? eq(propertiesTable.ownerId, ownerId) : undefined);
    return Object.fromEntries(rows.map((row) => [row.propertyId, propertyFromRow(row)]));
  }
  const properties = readJson("properties.json", initialProperties);
  return ownerId
    ? Object.fromEntries(
        Object.entries(properties).filter(([, property]) => property.ownerId === ownerId),
      )
    : properties;
}

/**
 * PIN access is a tenant-level owner session, not a Clerk user ID.
 * Properties have no tenant_id column, so resolve their owner IDs through
 * users. The synthetic admin-access owner is included only in the default
 * tenant where the PIN session is defined.
 */
export async function loadPropertiesForTenant(
  tenantId: string,
): Promise<Record<string, PropertyRecord>> {
  if (postgresEnabled) {
    const database = requirePostgres();
    const owners = await database
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.tenantId, tenantId));
    const ownerIds = propertyOwnerIdsForTenant(
      owners.map((owner) => owner.id),
      tenantId,
      DEFAULT_TENANT_ID,
    );
    if (ownerIds.length === 0) return {};
    const rows = await database
      .select()
      .from(propertiesTable)
      .where(inArray(propertiesTable.ownerId, ownerIds));
    return Object.fromEntries(rows.map((row) => [row.propertyId, propertyFromRow(row)]));
  }

  // Local JSON storage is a single-tenant development fallback; PostgreSQL is
  // the production source of truth and always uses the tenant owner mapping.
  return tenantId === DEFAULT_TENANT_ID
    ? readJson("properties.json", initialProperties)
    : {};
}

export async function getProperty(
  propertyId: string,
  ownerId?: string,
): Promise<PropertyRecord | undefined> {
  if (postgresEnabled) {
    const [row] = await requirePostgres()
      .select()
      .from(propertiesTable)
      .where(
        ownerId
          ? and(
              eq(propertiesTable.propertyId, propertyId),
              eq(propertiesTable.ownerId, ownerId),
            )
          : eq(propertiesTable.propertyId, propertyId),
      )
      .limit(1);
    return row ? propertyFromRow(row) : undefined;
  }
  return (await loadProperties(ownerId))[propertyId];
}

export async function getPropertyForTenant(
  propertyId: string,
  tenantId: string,
): Promise<PropertyRecord | undefined> {
  return (await loadPropertiesForTenant(tenantId))[propertyId];
}

export async function createProperty(
  property: PropertyRecord,
  actorId?: string,
  tenantId = DEFAULT_TENANT_ID,
): Promise<PropertyRecord> {
  if (postgresEnabled) {
    const database = requirePostgres();
    const created = await database.transaction(async (transaction) => {
      const [row] = await transaction
        .insert(propertiesTable)
        .values({
          propertyId: property.propertyId,
          ownerId: property.ownerId,
          naam: property.naam,
          postcode: property.postcode,
          plaats: property.plaats,
          huurprijs: property.huurprijs,
          marktwaarde: property.marktwaarde,
          adres: property.adres,
          type: property.type,
          bouwjaar: property.bouwjaar,
          woonoppervlak: property.woonoppervlak,
          perceel: property.perceel,
          energielabel: property.energielabel,
          kenmerken: property.kenmerken ?? {},
        })
        .returning();
      await recordAudit(
        auditEvent(
          "property.created",
          "property",
          property.propertyId,
          { property },
          actorId,
          tenantId,
        ),
        transaction,
      );
      return propertyFromRow(row);
    });
    await registerTrustMetadata({
      tenantId,
      entityType: "property",
      entityId: created.propertyId,
      sourceClass: "CANONICAL",
      sourceBoundary: "property",
      content: created,
    });
    return created;
  }

  const properties = await loadProperties();
  const now = new Date().toISOString();
  property = { ...property, createdAt: now, updatedAt: now };
  properties[property.propertyId] = property;
  writeJson("properties.json", properties);
  await recordAudit(
    auditEvent(
      "property.created",
      "property",
      property.propertyId,
      { property },
      actorId,
      tenantId,
    ),
  );
  return property;
}

export async function updateProperty(
  propertyId: string,
  changes: Partial<Omit<PropertyRecord, "propertyId" | "ownerId" | "createdAt" | "updatedAt">>,
  actorId?: string,
  ownerId?: string,
  tenantId = DEFAULT_TENANT_ID,
): Promise<PropertyRecord | undefined> {
  if (postgresEnabled) {
    const database = requirePostgres();
    const updated = await database.transaction(async (transaction) => {
      const [existing] = await transaction
        .select()
        .from(propertiesTable)
        .where(
          ownerId
            ? and(
                eq(propertiesTable.propertyId, propertyId),
                eq(propertiesTable.ownerId, ownerId),
              )
            : eq(propertiesTable.propertyId, propertyId),
        )
        .limit(1);
      if (!existing) {
        return undefined;
      }
      const [row] = await transaction
        .update(propertiesTable)
        .set({
          ...changes,
          updatedAt: new Date(),
        })
        .where(
          ownerId
            ? and(
                eq(propertiesTable.propertyId, propertyId),
                eq(propertiesTable.ownerId, ownerId),
              )
            : eq(propertiesTable.propertyId, propertyId),
        )
        .returning();
      await recordAudit(
        auditEvent(
          "property.updated",
          "property",
          propertyId,
          { changes },
          actorId,
          tenantId,
        ),
        transaction,
      );
      return propertyFromRow(row);
    });
    if (updated) {
      await registerTrustMetadata({
        tenantId,
        entityType: "property",
        entityId: updated.propertyId,
        sourceClass: "CANONICAL",
        sourceBoundary: "property",
        content: updated,
      });
    }
    return updated;
  }

  const properties = await loadProperties(ownerId);
  const existing = properties[propertyId];
  if (!existing) {
    return undefined;
  }
  const updated = { ...existing, ...changes, updatedAt: new Date().toISOString() };
  properties[propertyId] = updated;
  writeJson("properties.json", properties);
  await recordAudit(
    auditEvent(
      "property.updated",
      "property",
      propertyId,
      { changes },
      actorId,
      tenantId,
    ),
  );
  return updated;
}

export async function deleteProperty(
  propertyId: string,
  actorId?: string,
  ownerId?: string,
  tenantId = DEFAULT_TENANT_ID,
): Promise<boolean> {
  if (postgresEnabled) {
    const database = requirePostgres();
    return database.transaction(async (transaction) => {
      const deleted = await transaction
        .delete(propertiesTable)
        .where(
          ownerId
            ? and(
                eq(propertiesTable.propertyId, propertyId),
                eq(propertiesTable.ownerId, ownerId),
              )
            : eq(propertiesTable.propertyId, propertyId),
        )
        .returning({ propertyId: propertiesTable.propertyId });
      if (!deleted.length) {
        return false;
      }
      await transaction.delete(energyxSyncsTable).where(eq(energyxSyncsTable.propertyId, propertyId));
      await recordAudit(
        auditEvent(
          "property.deleted",
          "property",
          propertyId,
          {},
          actorId,
          tenantId,
        ),
        transaction,
      );
      return true;
    });
  }

  const properties = await loadProperties(ownerId);
  if (!properties[propertyId]) {
    return false;
  }
  delete properties[propertyId];
  writeJson("properties.json", properties);
  await recordAudit(
    auditEvent(
      "property.deleted",
      "property",
      propertyId,
      {},
      actorId,
      tenantId,
    ),
  );
  return true;
}

export async function saveProperties(
  properties: Record<string, PropertyRecord>,
): Promise<void> {
  if (postgresEnabled) {
    const database = requirePostgres();
    await database.transaction(async (transaction) => {
      for (const property of Object.values(properties)) {
        await transaction
          .insert(propertiesTable)
          .values({
            ...property,
            createdAt: property.createdAt ? new Date(property.createdAt) : undefined,
            updatedAt: property.updatedAt ? new Date(property.updatedAt) : undefined,
            kenmerken: property.kenmerken ?? {},
          })
          .onConflictDoUpdate({
            target: propertiesTable.propertyId,
            set: {
              naam: property.naam,
              postcode: property.postcode,
              plaats: property.plaats,
              huurprijs: property.huurprijs,
              marktwaarde: property.marktwaarde,
              adres: property.adres,
              type: property.type,
              bouwjaar: property.bouwjaar,
              woonoppervlak: property.woonoppervlak,
              perceel: property.perceel,
              energielabel: property.energielabel,
              kenmerken: property.kenmerken ?? {},
              updatedAt: new Date(),
            },
          });
      }
    });
    return;
  }
  writeJson("properties.json", properties);
}

function moduleParts(filename: string): { moduleName: string; dataKey: string } {
  const basename = path.basename(filename, ".json");
  if (basename === "properties") {
    return { moduleName: "RealEstateX", dataKey: "properties" };
  }
  if (basename === "chatBoxX") {
    return { moduleName: "ChatBoxX", dataKey: "sessions" };
  }
  if (basename === "coreX") {
    return { moduleName: "CoreX", dataKey: "default" };
  }
  return { moduleName: "RealEstateX", dataKey: basename };
}

function tenantScopedModuleFilename(filename: string, tenantId: string): string {
  if (tenantId === DEFAULT_TENANT_ID) {
    return filename;
  }
  const extension = path.extname(filename);
  const basename = path.basename(filename, extension);
  const tenantHash = createHash("sha256")
    .update(tenantId)
    .digest("hex")
    .slice(0, 24);
  return `${basename}.tenant-${tenantHash}${extension}`;
}

export async function readModuleData<T>(
  filename: string,
  fallback: T,
  tenantId: string,
): Promise<T> {
  const { moduleName, dataKey } = moduleParts(filename);
  if (postgresEnabled) {
    const [row] = await requirePostgres()
      .select({ data: moduleDataTable.data })
      .from(moduleDataTable)
      .where(
        and(
          eq(moduleDataTable.tenantId, tenantId),
          eq(moduleDataTable.moduleName, moduleName),
          eq(moduleDataTable.dataKey, dataKey),
        ),
      )
      .limit(1);
    return (row?.data as T | undefined) ?? fallback;
  }
  return readJson(tenantScopedModuleFilename(filename, tenantId), fallback);
}

export async function writeModuleData<T>(
  filename: string,
  data: T,
  tenantId: string,
): Promise<void> {
  const { moduleName, dataKey } = moduleParts(filename);
  if (postgresEnabled) {
    await requirePostgres()
      .insert(moduleDataTable)
      .values({
        tenantId,
        moduleName,
        dataKey,
        data,
        sourceFile: filename,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [
          moduleDataTable.tenantId,
          moduleDataTable.moduleName,
          moduleDataTable.dataKey,
        ],
        set: { data, sourceFile: filename, updatedAt: new Date() },
      });
    await registerTrustMetadata({
      tenantId,
      entityType: "module_data",
      entityId: `${moduleName}:${dataKey}`,
      sourceClass: "CANONICAL",
      sourceBoundary: `module:${moduleName}`,
      sourceReference: filename,
      content: data,
    });
    return;
  }
  writeJson(tenantScopedModuleFilename(filename, tenantId), data);
}

export async function createChatSession(
  session: ChatSessionRecord,
  tenantId = DEFAULT_TENANT_ID,
): Promise<void> {
  if (postgresEnabled) {
    await requirePostgres()
      .insert(chatSessionsTable)
      .values({
        sessionId: session.sessionId,
        userId: session.userId,
        createdAt: new Date(session.createdAt),
        updatedAt: new Date(session.createdAt),
      })
      .onConflictDoNothing();
    await recordAudit(
      auditEvent("chat.created", "chat_session", session.sessionId, {
        userId: session.userId,
      }, undefined, tenantId),
    );
    return;
  }
  const sessions = await readModuleData<Record<string, ChatSessionRecord>>(
    "chatBoxX.json",
    {},
    tenantId,
  );
  sessions[session.sessionId] = session;
  await writeModuleData("chatBoxX.json", sessions, tenantId);
  await recordAudit(auditEvent("chat.created", "chat_session", session.sessionId, {
    userId: session.userId,
  }, undefined, tenantId));
}

export async function getChatSession(
  sessionId: string,
  ownerId: string | undefined,
  tenantId: string,
): Promise<ChatSessionRecord | undefined> {
  if (postgresEnabled) {
    const [session] = await requirePostgres()
      .select()
      .from(chatSessionsTable)
      .where(
        ownerId
          ? and(
              eq(chatSessionsTable.sessionId, sessionId),
              eq(chatSessionsTable.userId, ownerId),
            )
          : eq(chatSessionsTable.sessionId, sessionId),
      )
      .limit(1);
    if (!session) {
      return undefined;
    }
    const messages = await requirePostgres()
      .select()
      .from(chatMessagesTable)
      .where(eq(chatMessagesTable.sessionId, sessionId))
      .orderBy(asc(chatMessagesTable.createdAt), asc(chatMessagesTable.messageId));
    return {
      sessionId: session.sessionId,
      userId: session.userId,
      createdAt: session.createdAt.toISOString(),
      messages: messages.map((message) => ({
        role: message.role as ChatMessageRecord["role"],
        content: message.content,
        at: message.createdAt.toISOString(),
      })),
    };
  }
  const sessions = await readModuleData<Record<string, ChatSessionRecord>>(
    "chatBoxX.json",
    {},
    tenantId,
  );
  const session = sessions[sessionId];
  return ownerId && session?.userId !== ownerId ? undefined : session;
}

export async function appendChatMessages(
  sessionId: string,
  messages: ChatMessageRecord[],
  ownerId?: string,
  tenantId = DEFAULT_TENANT_ID,
): Promise<ChatSessionRecord | undefined> {
  if (postgresEnabled) {
    const database = requirePostgres();
    return database.transaction(async (transaction) => {
      const [session] = await transaction
        .select()
        .from(chatSessionsTable)
        .where(
          ownerId
            ? and(
                eq(chatSessionsTable.sessionId, sessionId),
                eq(chatSessionsTable.userId, ownerId),
              )
            : eq(chatSessionsTable.sessionId, sessionId),
        )
        .limit(1);
      if (!session) {
        return undefined;
      }
      const createdAt = new Date();
      await transaction.insert(chatMessagesTable).values(
        messages.map((message, index) => ({
          messageId: `${sessionId}:${createdAt.getTime()}:${index}:${randomUUID()}`,
          sessionId,
          role: message.role,
          content: message.content,
          createdAt: new Date(message.at),
        })),
      );
      await transaction
        .update(chatSessionsTable)
        .set({ updatedAt: createdAt })
        .where(eq(chatSessionsTable.sessionId, sessionId));
      await recordAudit(
        auditEvent("chat.message_added", "chat_session", sessionId, {
          messageCount: messages.length,
        }, undefined, tenantId),
        transaction,
      );
      const currentMessages = await transaction
        .select()
        .from(chatMessagesTable)
        .where(eq(chatMessagesTable.sessionId, sessionId))
        .orderBy(asc(chatMessagesTable.createdAt), asc(chatMessagesTable.messageId));
      return {
        sessionId,
        userId: session.userId,
        createdAt: session.createdAt.toISOString(),
        messages: currentMessages.map((message) => ({
          role: message.role as ChatMessageRecord["role"],
          content: message.content,
          at: message.createdAt.toISOString(),
        })),
      };
    });
  }

  const session = await getChatSession(sessionId, ownerId, tenantId);
  if (!session) {
    return undefined;
  }
  session.messages.push(...messages);
  const sessions = await readModuleData<Record<string, ChatSessionRecord>>(
    "chatBoxX.json",
    {},
    tenantId,
  );
  sessions[sessionId] = session;
  await writeModuleData("chatBoxX.json", sessions, tenantId);
  await recordAudit(auditEvent("chat.message_added", "chat_session", sessionId, {
    messageCount: messages.length,
  }, undefined, tenantId));
  return session;
}
