import { DEFAULT_TENANT_ID, pool } from "@workspace/db";
import { MAX_PUBLISHED_HOMEPAGE_CATCHES } from "./homepage-catch";

const FUNDA_URL = "https://www.funda.nl/detail/koop/gorinchem/huis-langendijk-15/80056722/";
const SOURCE_LABEL = "Funda · handmatig door Eli aangeleverd; pagina niet opgehaald";
const ADDRESS = "Langendijk 15";
const LOCATION = "Gorinchem";
const TITLE = "Langendijk 15, Gorinchem";
const SOURCE_ACTOR = "approved-first-catch-startup-seed";

const BAG_AREA_URL =
  "https://api.pdok.nl/kadaster/bag/ogc/v2/collections/verblijfsobject/items?filter=identificatie%3D%270512010000016648%27&filter-lang=cql2-text&f=json";
const BAG_PAND_URL =
  "https://api.pdok.nl/kadaster/bag/ogc/v2/collections/pand/items/53089870-4fde-5ab0-8bc5-64ba36984175";
const PDOK_ADDRESS_URL =
  "https://api.pdok.nl/bzk/locatieserver/search/v3_1/lookup?id=adr-0e88b49238102118c82928fe1bcd0681";

export const BOERENSTRAAT_24_CONCEPT_ID =
  "b0242026-1228-4d24-9240-000000000001";

type SeedResult =
  | "created"
  | "already-exists"
  | "no-database"
  | "source-revoked"
  | "source-not-manual"
  | "published-limit";

const FEATURE_EVIDENCE = {
  asking_price: {
    value: "€525.000 (door Eli opgegeven; Funda-pagina niet opgehaald)",
    sourceUrl: FUNDA_URL,
    citationExcerpt: "Vraagprijs €525.000 is door Eli opgegeven voor deze Catch. De Funda-pagina is niet door de app opgehaald.",
  },
  energy_label: {
    value: "F (door Eli opgegeven; niet via EP-Online geverifieerd)",
    sourceUrl: FUNDA_URL,
    citationExcerpt: "Energielabel F is door Eli opgegeven. De Funda-pagina en EP-Online zijn niet door de app opgehaald.",
  },
  floor_area: {
    value: "BAG: 133 m² woon-/winkel; listing: 147 m² (door Eli opgegeven)",
    sourceUrl: BAG_AREA_URL,
    citationExcerpt: "BAG-verblijfsobject 0512010000016648 vermeldt 133 m² met woonfunctie en winkelfunctie. De listingoppervlakte 147 m² is afzonderlijk door Eli opgegeven.",
  },
  build_year: {
    value: "1915 (BAG)",
    sourceUrl: BAG_PAND_URL,
    citationExcerpt: "Het BAG-pandrecord vermeldt 1915 als bouwjaar.",
  },
  ring_region: {
    value: "Ring 1 · Gorinchem e.o.",
    sourceUrl: PDOK_ADDRESS_URL,
    citationExcerpt: "PDOK Locatieserver resolveert Langendijk 15 naar Gorinchem.",
  },
} as const;

const SUMMARY =
  "Eerste, door Eli goedgekeurde Catch. De Funda-pagina is niet door de app opgehaald en er is geen Funda-foto gebruikt. Listinggegevens, door Eli aangeleverd: vraagprijs €525.000, listingoppervlak 147 m² en energielabel F. BAG/PDOK: 133 m² met woonfunctie en winkelfunctie, bouwjaar 1915, pand in gebruik. WOZ €473.000 per 1 januari 2025 (door Eli aangeleverd; niet onafhankelijk geverifieerd). Huur, WWS, vergunning/splitsing, verbouwkosten en rendement zijn onbekend en krijgen geen punten. Geen top-Catch-claim.";

export async function seedApprovedLangendijkFirstCatch(
  databasePool: typeof pool = pool,
): Promise<SeedResult> {
  if (!databasePool) return "no-database";

  const client = await databasePool.connect();
  let transactionStarted = false;
  try {
    await client.query("BEGIN");
    transactionStarted = true;
    await client.query("SELECT pg_advisory_xact_lock(hashtext('realestatex.homepage-catch'))");

    const existingCatch = await client.query<{ id: string }>(
      `SELECT id
       FROM homepage_catch_of_the_day
       WHERE lower(btrim(source_url)) = lower(btrim($1))
          OR (
            lower(btrim(address)) = lower(btrim($2))
            AND lower(source_label) LIKE 'funda%'
          )
       ORDER BY is_active DESC, published_at DESC NULLS LAST, created_at ASC
       LIMIT 1
       FOR UPDATE`,
      [FUNDA_URL, ADDRESS],
    );
    if (existingCatch.rowCount) {
      await client.query("COMMIT");
      transactionStarted = false;
      return "already-exists";
    }

    const activeCountResult = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM homepage_catch_of_the_day WHERE is_active = true",
    );
    if ((activeCountResult.rows[0]?.count ?? 0) >= MAX_PUBLISHED_HOMEPAGE_CATCHES) {
      await client.query("COMMIT");
      transactionStarted = false;
      return "published-limit";
    }

    let source = await client.query<{
      id: string;
      source_type: string;
      permission_status: string;
      target_ids: string[] | null;
    }>(
      `SELECT id, source_type, permission_status, target_ids
       FROM catch_scan_sources
       WHERE tenant_id = $1
         AND lower(btrim(url)) = lower(btrim($2))
       LIMIT 1
       FOR UPDATE`,
      [DEFAULT_TENANT_ID, FUNDA_URL],
    );
    if (!source.rowCount) {
      source = await client.query<{
        id: string;
        source_type: string;
        permission_status: string;
        target_ids: string[] | null;
      }>(
        `INSERT INTO catch_scan_sources
          (tenant_id, name, url, source_type, permission_status, target_ids, created_by)
         VALUES ($1, 'Funda · handmatige bronvermelding', $2, 'manual', 'owner_confirmed', ARRAY['ring1'], $3)
         ON CONFLICT (tenant_id, (lower(btrim(url)))) DO NOTHING
         RETURNING id, source_type, permission_status, target_ids`,
        [DEFAULT_TENANT_ID, FUNDA_URL, SOURCE_ACTOR],
      );
      if (!source.rowCount) {
        source = await client.query<{
          id: string;
          source_type: string;
          permission_status: string;
          target_ids: string[] | null;
        }>(
          `SELECT id, source_type, permission_status, target_ids
           FROM catch_scan_sources
           WHERE tenant_id = $1
             AND lower(btrim(url)) = lower(btrim($2))
           LIMIT 1
           FOR UPDATE`,
          [DEFAULT_TENANT_ID, FUNDA_URL],
        );
      }
    }

    const registeredSource = source.rows[0];
    if (!registeredSource) throw new Error("Approved manual source could not be registered.");
    if (registeredSource.permission_status === "revoked") {
      await client.query("COMMIT");
      transactionStarted = false;
      return "source-revoked";
    }
    if (registeredSource.source_type !== "manual") {
      await client.query("COMMIT");
      transactionStarted = false;
      return "source-not-manual";
    }

    const existingTargets = registeredSource.target_ids ?? [];
    const nextTargets = existingTargets.includes("ring1")
      ? existingTargets
      : [...existingTargets, "ring1"];
    if (
      registeredSource.permission_status !== "owner_confirmed" ||
      !existingTargets.includes("ring1")
    ) {
      await client.query(
        `UPDATE catch_scan_sources
         SET permission_status = 'owner_confirmed',
             target_ids = $2::text[],
             updated_at = now()
         WHERE id = $1`,
        [registeredSource.id, nextTargets],
      );
    }

    await client.query(
      `INSERT INTO homepage_catch_of_the_day (
         title, address, summary, location, search_ring, ring3_region, feature_evidence,
         property_type, transformation_potential, observed_at, remainder_use,
         asking_price, gross_yield_percent, energy_label, offering_type, floor_area_sqm,
         unit_count, owner_use_area_sqm, monthly_rent, wws_points, permit_status,
         renovation_cost, monument_status, vacancy_status, availability_timing,
         source_label, source_url, detail_url, is_active, published_at, created_by
       ) VALUES (
         $1, $2, $3, $4, 'ring1', NULL, $5::jsonb,
         'Woon-/winkelpand', NULL, NULL, NULL,
         525000, NULL, 'F', 'koop', 147,
         NULL, NULL, NULL, NULL, NULL,
         NULL, NULL, NULL, NULL,
         $6, $7, $7, true, now(), $8
       )`,
      [
        TITLE,
        ADDRESS,
        SUMMARY,
        LOCATION,
        JSON.stringify(FEATURE_EVIDENCE),
        SOURCE_LABEL,
        FUNDA_URL,
        SOURCE_ACTOR,
      ],
    );

    await client.query("COMMIT");
    transactionStarted = false;
    return "created";
  } catch (error) {
    if (transactionStarted) await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function seedBoerenstraat24Draft(
  databasePool: typeof pool = pool,
): Promise<"created" | "already-exists" | "no-database"> {
  if (!databasePool) return "no-database";

  const client = await databasePool.connect();
  let transactionStarted = false;
  try {
    await client.query("BEGIN");
    transactionStarted = true;
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('realestatex.homepage-catch'))",
    );

    const existing = await client.query<{ id: string }>(
      `SELECT id
       FROM homepage_catch_of_the_day
       WHERE (
         lower(btrim(address)) = lower(btrim($1))
         AND lower(btrim(location)) = lower(btrim($2))
       ) OR lower(btrim(title)) = lower(btrim($3))
       ORDER BY is_active DESC, published_at DESC NULLS LAST, created_at ASC
       LIMIT 1
       FOR UPDATE`,
      ["Boerenstraat 24", "Gorinchem", "Boerenstraat 24, Gorinchem"],
    );
    if (existing.rowCount) {
      await client.query("COMMIT");
      transactionStarted = false;
      return "already-exists";
    }

    const summary =
      "Ongepubliceerd Catch-concept op basis van door Eli opgegeven gegevens; niet onafhankelijk geverifieerd. Pararius-waarneming circa 25 december 2026; bron-URL en bronpassage ontbreken. Vraagprijs €650.000, vloeroppervlak 290 m² en centrumlocatie. Score 55/100 zoals door Eli opgegeven; deze seed berekent de score niet opnieuw. Asbest/modernisering is gemeld, maar omvang en kosten zijn onbekend. Parkeren, energielabel, splitsingsmogelijkheid en vergunningstatus zijn onbekend. Er is geen foto of bevestiging van fotorechten. Publicatie vereist een afzonderlijke handeling door Eli.";
    const featureEvidence = {
      asking_price: {
        value: "€650.000 (door Eli opgegeven; niet onafhankelijk geverifieerd)",
        sourceUrl: null,
        citationExcerpt: "Kandidaatgegeven van Eli; geen bron-URL of bronpassage ontvangen.",
      },
      floor_area: {
        value: "290 m² (door Eli opgegeven; niet onafhankelijk geverifieerd)",
        sourceUrl: null,
        citationExcerpt: "Kandidaatgegeven van Eli; geen bron-URL of bronpassage ontvangen.",
      },
      location: {
        value: "Centrum, Gorinchem (door Eli opgegeven)",
        sourceUrl: null,
        citationExcerpt: "Kandidaatgegeven van Eli; geen bron-URL ontvangen.",
      },
      eli_score: {
        value: "55/100 (door Eli opgegeven; niet opnieuw berekend)",
        sourceUrl: null,
        citationExcerpt: "De vastgelegde score is 55/100. Onbekende kenmerken blijven onbekend; deze seed doet geen nieuwe scoreberekening.",
      },
      source_observation: {
        value: "Pararius-waarneming circa 25 december 2026; URL ontbreekt",
        sourceUrl: null,
        citationExcerpt: "Door Eli opgegeven bron en globale waarnemingsdatum; de app heeft de pagina niet opgehaald.",
      },
      renovation_note: {
        value: "Asbest/modernisering gemeld; omvang en kosten onbekend",
        sourceUrl: null,
        citationExcerpt: "Door Eli opgegeven aandachtspunt; geen inspectie- of kostenbewijs ontvangen.",
      },
      parking: {
        value: "Onbekend",
        sourceUrl: null,
        citationExcerpt: "Parkeerplaatsen en parkeernorm zijn niet aangeleverd.",
      },
      energy_label: {
        value: "Onbekend",
        sourceUrl: null,
        citationExcerpt: "Er is geen energielabel aangeleverd of opgehaald.",
      },
      split_and_permit: {
        value: "Onbekend",
        sourceUrl: null,
        citationExcerpt: "Splitsingsmogelijkheid en vergunningstatus zijn niet aangeleverd of gecontroleerd.",
      },
      photo_rights: {
        value: "Geen foto; fotorechten onbekend",
        sourceUrl: null,
        citationExcerpt: "Er is geen foto aangeleverd en geen fotorecht bevestigd.",
      },
    };

    await client.query(
      `INSERT INTO homepage_catch_of_the_day (
         id, title, address, summary, location, search_ring, feature_evidence,
         transformation_potential, asking_price, floor_area_sqm, source_label,
         source_url, detail_url, is_active, published_at, created_by
       ) VALUES (
         $1, $2, $3, $4, $5, 'ring1', $6::jsonb,
         $7, $8, $9, $10, NULL, NULL, false, NULL, $11
       )`,
      [
        BOERENSTRAAT_24_CONCEPT_ID,
        "Boerenstraat 24, Gorinchem",
        "Boerenstraat 24",
        summary,
        "Gorinchem",
        JSON.stringify(featureEvidence),
        "Asbest/modernisering gemeld; omvang en kosten onbekend. Splitsing en vergunningstatus onbekend.",
        650000,
        290,
        "Pararius · door Eli opgegeven; bron-URL ontbreekt",
        "boerenstraat-24-unpublished-concept-seed",
      ],
    );

    await client.query("COMMIT");
    transactionStarted = false;
    return "created";
  } catch (error) {
    if (transactionStarted) await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
