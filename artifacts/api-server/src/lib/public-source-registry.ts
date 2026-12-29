import { DEFAULT_TENANT_ID, pool } from "@workspace/db";
import {
  OFFICIAL_PUBLIC_CONNECTOR_SOURCES,
} from "./catch-scanner";

export const PUBLIC_CONNECTOR_SOURCES = OFFICIAL_PUBLIC_CONNECTOR_SOURCES;

export type PublicSourceSeedResult = {
  status: "seeded" | "no-database";
  inserted: number;
};

export async function seedOfficialPublicConnectorSources(
  databasePool: typeof pool = pool,
): Promise<PublicSourceSeedResult> {
  if (!databasePool) return { status: "no-database", inserted: 0 };

  const client = await databasePool.connect();
  let transactionStarted = false;
  try {
    await client.query("BEGIN");
    transactionStarted = true;
    await client.query("SELECT pg_advisory_xact_lock(hashtext('realestatex.public-source-catalog'))");
    let inserted = 0;
    for (const source of PUBLIC_CONNECTOR_SOURCES) {
      const result = await client.query(
        `INSERT INTO catch_scan_sources (
           id, tenant_id, name, url, source_type, connector_kind, permission_status,
           permission_evidence_url, license_terms_url, photo_rights_status,
           target_ids, created_by, updated_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6, 'open_public_data',
           $7, $8, 'no', $9::text[], 'official-public-source-catalog', now()
         )
         ON CONFLICT (tenant_id, (lower(btrim(url)))) DO NOTHING
         RETURNING id`,
        [
          source.id,
          DEFAULT_TENANT_ID,
          source.name,
          source.url,
          source.sourceType,
          source.connectorKind,
          source.permissionEvidenceUrl,
          source.licenseTermsUrl,
          [...source.targetIds],
        ],
      );
      inserted += result.rowCount ?? 0;
    }
    await client.query("COMMIT");
    transactionStarted = false;
    return { status: "seeded", inserted };
  } catch (error) {
    if (transactionStarted) await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
