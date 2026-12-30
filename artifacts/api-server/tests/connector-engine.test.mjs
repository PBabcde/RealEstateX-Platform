import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  classifyConnectorNews,
  fetchConnectorItems,
  parseRvoSubsidies,
  parseRssNews,
} from "../src/lib/connector-engine.ts";
import { getCatchScannerTargetState } from "../src/lib/catch-scanner.ts";

const permissionUrl = "https://broker.example.test/terms";

function source(overrides = {}) {
  return {
    id: randomUUID(),
    name: "Test bron",
    url: "https://open-data.example.test/feed",
    sourceType: "open_data",
    connectorKind: "json_api",
    permissionStatus: "owner_confirmed",
    permissionEvidenceUrl: permissionUrl,
    licenseTermsUrl: null,
    credentialEnvName: null,
    ...overrides,
  };
}

test("the relevance classifier selects only the four approved topic groups", () => {
  assert.equal(classifyConnectorNews("Subsidie voor verduurzaming", "Controleer de aanvraagtermijn." )?.topic, "subsidies");
  assert.equal(classifyConnectorNews("Energieprijzen dalen", "Het energietarief verandert.")?.topic, "energy_prices");
  assert.equal(classifyConnectorNews("Gemeente past omgevingsplan aan", "Het beleid voor woningbouw wijzigt.")?.topic, "municipal_policy");
  assert.equal(classifyConnectorNews("Nieuwe woningsplitsingsregels", "De vergunning voor woningsplitsing verandert.")?.topic, "splitting_rules");
  assert.equal(classifyConnectorNews("Algemene marktupdate", "Geen match met een toegestane categorie."), null);
});

test("RSS parsing keeps cited same-host items and ignores external article links", () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item><title>Gemeente wijzigt subsidie</title><link>https://open-data.example.test/article/1</link>
      <guid>item-1</guid><description><![CDATA[De gemeente publiceerde nieuwe subsidievoorwaarden.]]></description></item>
    <item><title>Uitgaande link</title><link>https://other.example.test/article/2</link>
      <guid>item-2</guid><description>Deze externe link hoort niet bij de bron.</description></item>
  </channel></rss>`;
  const parsed = parseRssNews(xml, "https://open-data.example.test/feed");
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].sourceUrl, "https://open-data.example.test/article/1");
  assert.equal(parsed[0].externalId, "item-1");
});

test("public RVO adapter keeps only cited Netherlands building-energy subsidies with a source date", () => {
  const items = parseRvoSubsidies([
    {
      id: "89c4fee3-4683-4916-b7f7-50c6e3d7b3b7",
      type: "subsidy",
      title: "ISDE voor isolatie",
      intro: "De regeling ondersteunt isolatiemaatregelen aan woningen.",
      countries: [{ name: "Nederland", isoalpha2: "NL" }],
      url: "/subsidies-financiering/isde",
      changed: "2026-12-12T10:00:00+00:00",
    },
    {
      id: "530035f0-7833-448f-adee-a36988bc6dc7",
      type: "subsidy",
      title: "Buitenlandse handelssteun",
      intro: "Ondersteuning voor handel.",
      countries: [{ name: "Vietnam", isoalpha2: "VN" }],
      url: "/subsidies-financiering/foreign",
      changed: "2026-12-12T10:00:00+00:00",
    },
  ]);
  assert.equal(items.length, 1);
  assert.equal(items[0]?.sourceUrl, "https://www.rvo.nl/subsidies-financiering/isde");
  assert.equal(items[0]?.sourceDate, "2026-12-12");
  assert.equal(items[0]?.sourceDateLabel, "Bron bijgewerkt");
});

test("official notices connector uses the official SRU API and cited publication metadata", async () => {
  const officialSource = source({
    name: "Officiële bekendmakingen",
    url: "https://repository.overheid.nl/sru",
    permissionStatus: "open_public_data",
    permissionEvidenceUrl: "https://data.overheid.nl/dataset/officiele-bekendmakingen",
    licenseTermsUrl: "https://data.overheid.nl/dataset/officiele-bekendmakingen",
  });
  const calls = [];
  const fetcher = async (input) => {
    const url = new URL(String(input));
    calls.push(url);
    if (url.hostname === "repository.overheid.nl") {
      assert.equal(url.searchParams.get("operation"), "searchRetrieve");
      assert.match(url.searchParams.get("query") ?? "", /dt\.date>=/u);
      return new Response(`<sru:searchRetrieveResponse><sru:records>
        <sru:record><sru:recordData>
          <dcterms:identifier>gmb-2026-454792</dcterms:identifier>
          <dcterms:title>Omgevingsvergunning voor verbouwing woning</dcterms:title>
        </sru:recordData></sru:record>
      </sru:records></sru:searchRetrieveResponse>`, { status: 200 });
    }
    assert.equal(url.hostname, "zoek.officielebekendmakingen.nl");
    assert.equal(url.pathname, "/gmb-2026-454792/metadata.xml");
    return new Response(`<metadata_gegevens><metadata name="DCTERMS.available" content="2026-12-10" /></metadata_gegevens>`, { status: 200 });
  };
  const result = await fetchConnectorItems(officialSource, {
    fetcher,
    now: new Date("2026-12-29T09:00:00.000Z"),
  });
  assert.equal(result.status, "completed");
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0]?.sourceUrl, "https://zoek.officielebekendmakingen.nl/gmb-2026-454792.html");
  assert.equal(result.items[0]?.sourceDate, "2026-12-10");
  assert.match(result.items[0]?.excerpt ?? "", /gepubliceerd op 2026-12-10/u);
  assert.equal(calls.length, 2);
});

test("manual, unapproved, uncredentialed API, and non-allowlisted sources do not fetch", async () => {
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    return new Response("{}");
  };
  const manual = await fetchConnectorItems(source({
    sourceType: "manual",
    connectorKind: "manual",
  }), { fetcher });
  const unapproved = await fetchConnectorItems(source({ permissionStatus: "needs_permission" }), { fetcher });
  const realworksWithoutCredential = await fetchConnectorItems(source({
    sourceType: "api",
    connectorKind: "realworks_json",
    credentialEnvName: null,
    url: "https://feed.realworks.nl/api",
  }), { fetcher });
  const protectedApiWithoutValue = await fetchConnectorItems(source({
    sourceType: "api",
    connectorKind: "json_api",
    credentialEnvName: "BROKER_FEED_TOKEN",
  }), { fetcher, env: {} });
  const notAllowlisted = await fetchConnectorItems(source(), { fetcher, env: {} });
  const forgedPublicSource = await fetchConnectorItems(source({
    url: "https://unverified.example.test/public-feed",
    permissionStatus: "open_public_data",
    permissionEvidenceUrl: permissionUrl,
    licenseTermsUrl: permissionUrl,
  }), { fetcher, env: {} });
  const fundaEvenIfAllowlisted = await fetchConnectorItems(source({
    sourceType: "open_data",
    connectorKind: "json_api",
    credentialEnvName: null,
    url: "https://www.funda.nl/api/listings",
  }), {
    fetcher,
    env: { CATCH_CONNECTOR_ALLOWED_HOSTS: "www.funda.nl" },
  });
  assert.equal(manual.errorCategory, "manual_review_only");
  assert.equal(unapproved.status, "permission_needed");
  assert.equal(realworksWithoutCredential.status, "credential_missing");
  assert.equal(protectedApiWithoutValue.status, "credential_missing");
  assert.equal(notAllowlisted.errorCategory, "host_not_allowlisted");
  assert.equal(forgedPublicSource.status, "permission_needed");
  assert.equal(fundaEvenIfAllowlisted.errorCategory, "host_not_allowlisted");
  assert.equal(calls, 0);
});

test("an allowlisted open-data JSON source returns only normalized same-host items", async () => {
  const sourceRecord = source();
  const itemUrl = "https://open-data.example.test/listing/42";
  let seenUrl = "";
  const fetcher = async (url, init) => {
    seenUrl = String(url);
    assert.equal(init.redirect, "error");
    return new Response(JSON.stringify({
      items: [
        {
          kind: "property",
          externalId: "property-42",
          title: "Bronvermelding van woning",
          sourceUrl: itemUrl,
          excerpt: "Deze bronvermelding bevat een controleerbare objectbeschrijving.",
          address: "Teststraat 1",
          featureEvidence: {
            floor_area: {
              value: "147 m²",
              sourceUrl: itemUrl,
              citationExcerpt: "In de bron staat een gebruiksoppervlak van 147 m².",
            },
          },
        },
        {
          kind: "news",
          externalId: "news-42",
          title: "Nieuwe gemeentelijke subsidie",
          sourceUrl: "https://outside.example.test/news/42",
          excerpt: "De gemeente publiceerde nieuwe subsidievoorwaarden.",
        },
      ],
    }), { status: 200 });
  };
  const result = await fetchConnectorItems(sourceRecord, {
    fetcher,
    env: { CATCH_CONNECTOR_ALLOWED_HOSTS: "open-data.example.test" },
  });
  assert.equal(seenUrl, sourceRecord.url);
  assert.equal(result.status, "completed");
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].kind, "property");
  assert.equal(result.items[0].sourceUrl, itemUrl);
});

const integrationDatabaseUrl = process.env.CATCH_CONNECTOR_ENGINE_TEST_DATABASE_URL;

test("connector import stays a private concept and the Amsterdam daily run is idempotent", {
  skip: !integrationDatabaseUrl,
}, async () => {
  const parsedUrl = new URL(integrationDatabaseUrl);
  assert.ok(
    ["127.0.0.1", "localhost", "::1"].includes(parsedUrl.hostname),
    "connector engine integration requires loopback-only disposable PostgreSQL",
  );
  process.env.DATABASE_URL = integrationDatabaseUrl;
  const { db, pool, initializeStartupTables, catchScanSourcesTable, catchScanCandidatesTable,
    catchConnectorRunsTable, catchConnectorSourceRunsTable, newsfeedPostsTable, homepageCatchTable,
    DEFAULT_TENANT_ID } =
    await import("@workspace/db");
  assert.ok(db && pool);
  const { and, eq } = await import("drizzle-orm");
  const { executeCatchConnectorRun } = await import("../src/routes/catch-connector-engine.ts");
    const { prepareDailyCatchApproval, reviewDailyCatchCandidate } =
      await import("../src/lib/catch-approval-queue.ts");
  const sourceId = randomUUID();
  const sourceUrl = `https://connector-integration.invalid/${sourceId}/feed`;
  const propertyUrl = `https://connector-integration.invalid/${sourceId}/listing`;
  const now = new Date("2026-12-28T11:00:00.000Z");
  const env = { CATCH_CONNECTOR_ALLOWED_HOSTS: "connector-integration.invalid" };
  const runIds = [];
  let publishedCatchId;

  try {
    await initializeStartupTables(pool);
    const [registered] = await db.insert(catchScanSourcesTable).values({
      id: sourceId,
      tenantId: DEFAULT_TENANT_ID,
      name: "Disposable permitted source",
      url: sourceUrl,
      sourceType: "open_data",
      connectorKind: "json_api",
      permissionStatus: "needs_permission",
      targetIds: ["ring1"],
      createdBy: "test",
    }).returning();
    assert.ok(registered, "source registration must complete before it can be selected");
    assert.equal(getCatchScannerTargetState("ring1", [registered]).state, "permission_needed");

    const payload = {
      items: [
        {
          kind: "property",
          externalId: `property-${sourceId}`,
          title: "Langendijk-factfixture uit toegestane bron",
          sourceUrl: propertyUrl,
          excerpt: "De bron beschrijft een woning met controleerbare kenmerken.",
          address: `Langendijk 15 ${sourceId.slice(0, 6)}`,
          location: "Gorinchem",
          askingPrice: 525000,
          featureEvidence: {
            floor_area: {
              value: "147 m²",
              sourceUrl: propertyUrl,
              citationExcerpt: "De listing vermeldt expliciet 147 m² gebruiksoppervlakte.",
            },
            energy_label: {
              value: "F",
              sourceUrl: propertyUrl,
              citationExcerpt: "De listing vermeldt energielabel F voor deze woning.",
            },
            asking_price: {
              value: "525000",
              sourceUrl: propertyUrl,
              citationExcerpt: "De listing vermeldt expliciet de vraagprijs van 525000 euro.",
            },
          },
        },
        {
          kind: "property",
          externalId: `positive-property-${sourceId}`,
          title: "Aantoonbaar groter bronobject",
          sourceUrl: `https://connector-integration.invalid/${sourceId}/listing-positive`,
          excerpt: "De toegestane bron vermeldt een groot pand met een energielabel en onderbouwde oppervlakte.",
          address: `Teststraat 2 ${sourceId.slice(0, 6)}`,
          location: "Gorinchem",
          featureEvidence: {
            floor_area: {
              value: "300 m²",
              sourceUrl: `https://connector-integration.invalid/${sourceId}/listing-positive`,
              citationExcerpt: "De bron vermeldt expliciet een gebruiksoppervlakte van 300 m².",
            },
            energy_label: {
              value: "A",
              sourceUrl: `https://connector-integration.invalid/${sourceId}/listing-positive`,
              citationExcerpt: "De bron vermeldt energielabel A voor dit pand.",
            },
          },
        },
        {
          kind: "news",
          externalId: `news-${sourceId}`,
          title: "Gemeente publiceert nieuwe subsidie",
          sourceUrl: `https://connector-integration.invalid/${sourceId}/news`,
          excerpt: "De gemeente publiceerde een nieuwe subsidie voor woningverbetering.",
        },
      ],
    };
    let fetchCalls = 0;
    const fetcher = async () => {
      fetchCalls += 1;
      return new Response(JSON.stringify(payload), { status: 200 });
    };
    const propertyLookup = async () => ({
      status: "matched",
      message: "Fixture",
      searchScope: "address",
      areaSummaries: [],
      sourceStates: [],
      results: [{
        address: `Teststraat ${sourceId.slice(0, 6)}`,
        municipality: "Gorinchem",
        energyLabel: null,
        wozValueEur: null,
        buildYear: 1915,
        usePurposes: ["woonfunctie", "winkelfunctie"],
        buildingStatus: "pand in gebruik",
        evidence: {
          address: {
            value: `Teststraat ${sourceId.slice(0, 6)}`,
            sourceName: "PDOK Locatieserver",
            sourceUrl: "https://api.pdok.nl/bzk/locatieserver/search/v3_1/lookup?id=fixture",
            retrievedAt: now.toISOString(),
            citationExcerpt: "PDOK bevestigt dit testadres in Gorinchem.",
          },
          floorAreaSqm: {
            value: "133 m²",
            sourceName: "BAG · PDOK OGC API",
            sourceUrl: "https://api.pdok.nl/bzk/bag/ogc/v2/collections/verblijfsobjecten/items/fixture",
            retrievedAt: now.toISOString(),
            citationExcerpt: "BAG registreert 133 m² voor de woon- en winkelfunctie.",
          },
          buildYear: {
            value: "1915",
            sourceName: "BAG · PDOK OGC API",
            sourceUrl: "https://api.pdok.nl/bzk/bag/ogc/v2/collections/panden/items/fixture",
            retrievedAt: now.toISOString(),
            citationExcerpt: "BAG registreert bouwjaar 1915.",
          },
        },
        criteria: [],
        score: { positivePoints: 0, knownCriteria: 0, totalCriteria: 8 },
      }],
    });

    const unapproved = await executeCatchConnectorRun({
      trigger: "cron",
      actorId: "integration-test",
      now,
      env,
      fetcher,
      propertyLookup,
      sourceIds: [sourceId],
    });
    assert.equal(unapproved.status, "empty", JSON.stringify(unapproved));
    assert.equal(unapproved.sourceResults[0]?.status, "permission_needed", JSON.stringify(unapproved));
    assert.equal(fetchCalls, 0, "pending source must stay inactive");
    runIds.push(unapproved.id);
    const duplicateUnapproved = await executeCatchConnectorRun({
      trigger: "cron",
      actorId: "integration-test",
      now,
      env,
      fetcher,
      propertyLookup,
      sourceIds: [sourceId],
    });
    assert.equal(duplicateUnapproved.id, unapproved.id);
    assert.equal(fetchCalls, 0);
    await db.update(catchScanSourcesTable).set({
      permissionStatus: "owner_confirmed",
      permissionEvidenceUrl: "https://publisher.example.test/licence",
    }).where(eq(catchScanSourcesTable.id, sourceId));

    const first = await executeCatchConnectorRun({
      trigger: "pin",
      actorId: "integration-test",
      now,
      env,
      fetcher,
      propertyLookup,
      sourceIds: [sourceId],
    });
    assert.equal(first.status, "completed", JSON.stringify(first));
    assert.equal(first.candidateCount, 2, JSON.stringify(first));
    assert.equal(first.newsCount, 1);
    assert.equal(first.sourceResults.length, 1);
    assert.equal(first.sourceResults[0].status, "completed");
    runIds.push(first.id);
    const importedCandidates = await db.select().from(catchScanCandidatesTable)
      .where(and(eq(catchScanCandidatesTable.sourceId, sourceId), eq(catchScanCandidatesTable.tenantId, DEFAULT_TENANT_ID)));
    const langendijk = importedCandidates.find((candidate) => candidate.externalId === `property-${sourceId}`);
    const positive = importedCandidates.find((candidate) => candidate.externalId === `positive-property-${sourceId}`);
    assert.ok(langendijk);
    assert.ok(positive);
    assert.equal(langendijk.status, "concept");
    assert.equal(langendijk.intakeType, "permitted_feed");
    assert.equal(langendijk.matchScore, 0);
    assert.equal(langendijk.scoreCap, 39);
    assert.ok(langendijk.scoreCapReason?.includes("oppervlakte"));
    assert.equal(langendijk.featureEvidence.floor_area.value, "147 m²");
    assert.equal(langendijk.enrichmentEvidence.floorAreaSqm.value, "133 m²");
    assert.equal(positive.matchScore, 23);
    assert.equal(positive.scoreCap, 49);
    assert.equal(positive.scoreVersion, "eli-frame-2026-12-28-v3");
    assert.equal(fetchCalls, 1);
    const [news] = await db.select().from(newsfeedPostsTable)
      .where(eq(newsfeedPostsTable.sourceId, sourceId));
    assert.equal(news.isPublished, false);
    assert.equal(news.publishedAt, null);
    assert.equal(news.isAutomated, true);
    assert.equal(news.sourceTopic, "subsidies");
    assert.match(news.whyRelevant ?? "", /Regelgebaseerd geselecteerd/u);
    assert.match(news.whyRelevant ?? "", /Risico:/u);
    assert.ok(news.actionLabel);

    const pendingCatch = await prepareDailyCatchApproval("2026-12-28");
    assert.equal(pendingCatch?.id, positive.id);
    assert.equal(pendingCatch?.reviewStatus, "pending_approval");
    assert.match(pendingCatch?.selectionWhy ?? "", /23\/100/u);
    assert.equal(pendingCatch?.riskNotes.length, 16);
    const approved = await reviewDailyCatchCandidate({
      id: positive.id,
      decision: "approve",
      actorId: "integration-test",
      now,
    });
    assert.equal(approved.state, "published");
    assert.equal(approved.candidate.reviewStatus, "approved");
    assert.equal(approved.candidate.status, "published");
    const [publishedCatch] = await db.select().from(homepageCatchTable)
      .where(eq(homepageCatchTable.id, approved.candidate.catchId));
    assert.equal(publishedCatch.isActive, true);
    assert.match(publishedCatch.summary, /Eli-score 23\/100/u);
    publishedCatchId = publishedCatch.id;
    const reviewRetry = await reviewDailyCatchCandidate({
      id: positive.id,
      decision: "approve",
      actorId: "integration-test",
      now,
    });
    assert.equal(reviewRetry.state, "not_pending");
    const selectionNews = await db.select().from(newsfeedPostsTable)
      .where(and(eq(newsfeedPostsTable.sourceId, sourceId), eq(newsfeedPostsTable.sourceTopic, "catch_selection")));
    assert.equal(selectionNews.length, 1);
    assert.match(selectionNews[0].content, /Waarom geselecteerd/u);

    const olderCandidateId = randomUUID();
    await db.insert(catchScanCandidatesTable).values({
      ...positive,
      id: olderCandidateId,
      externalId: `second-property-${sourceId}`,
      sourceUrl: `https://connector-integration.invalid/${sourceId}/listing-existing`,
      sourceUrlKey: `https://connector-integration.invalid/${sourceId}/listing-existing`,
      title: "Bestaand concept voor de volgende dag",
      address: `Teststraat 99 ${sourceId.slice(0, 6)}`,
      normalizedAddress: `teststraat 99 ${sourceId.slice(0, 6)}`,
      dayKey: "2026-12-28",
      dailySelectionDayKey: null,
      selectionWhy: null,
      riskNotes: [],
      nextStep: null,
      reviewStatus: "not_selected",
      reviewedAt: null,
      reviewedBy: null,
      status: "concept",
      catchId: null,
      createdAt: new Date("2026-12-28T10:00:00.000Z"),
      scoreVersion: "eli-frame-2026-12-28-v2",
      matchScore: 82,
      scoreCap: null,
      scoreCapReason: null,
    });

    const duplicate = await executeCatchConnectorRun({
      trigger: "pin",
      actorId: "integration-test",
      now,
      env,
      fetcher,
      propertyLookup,
      sourceIds: [sourceId],
    });
    assert.notEqual(duplicate.id, first.id);
    runIds.push(duplicate.id);
    assert.equal(duplicate.candidateCount, 0);
    assert.equal(duplicate.newsCount, 0);
    assert.equal(fetchCalls, 2);
    assert.equal((await db.select().from(catchConnectorRunsTable)
      .where(eq(catchConnectorRunsTable.id, first.id))).length, 1);
    const nextDay = await executeCatchConnectorRun({
      trigger: "cron",
      actorId: "integration-test",
      now: new Date("2026-12-29T11:00:00.000Z"),
      env,
      fetcher,
      propertyLookup,
      sourceIds: [sourceId],
    });
    runIds.push(nextDay.id);
    assert.notEqual(nextDay.id, first.id);
    assert.equal(nextDay.status, "empty");
    assert.equal(nextDay.candidateCount, 0);
    assert.equal(nextDay.newsCount, 0);
    assert.equal(fetchCalls, 3);
    const queuedExisting = await db.select().from(catchScanCandidatesTable)
      .where(eq(catchScanCandidatesTable.id, olderCandidateId));
    assert.equal(queuedExisting[0]?.dailySelectionDayKey, "2026-12-29");
    assert.equal(queuedExisting[0]?.reviewStatus, "pending_approval");
    assert.equal(queuedExisting[0]?.scoreVersion, "eli-frame-2026-12-28-v3");
    assert.equal(queuedExisting[0]?.matchScore, 23);
    assert.equal(queuedExisting[0]?.scoreCap, 49);
    assert.equal((await db.select().from(catchScanCandidatesTable)
      .where(eq(catchScanCandidatesTable.sourceId, sourceId))).length, 3);
    assert.equal((await db.select().from(newsfeedPostsTable)
      .where(eq(newsfeedPostsTable.sourceId, sourceId))).length, 2);
  } finally {
    await db.delete(newsfeedPostsTable).where(eq(newsfeedPostsTable.sourceId, sourceId));
    if (publishedCatchId) {
      await db.delete(homepageCatchTable).where(eq(homepageCatchTable.id, publishedCatchId));
    }
    await db.delete(catchScanCandidatesTable).where(eq(catchScanCandidatesTable.sourceId, sourceId));
    await db.delete(catchConnectorSourceRunsTable).where(eq(catchConnectorSourceRunsTable.sourceId, sourceId));
    if (runIds.length) {
      const { inArray } = await import("drizzle-orm");
      await db.delete(catchConnectorRunsTable).where(inArray(catchConnectorRunsTable.id, runIds));
    }
    await db.delete(catchScanSourcesTable).where(eq(catchScanSourcesTable.id, sourceId));
    await pool.end();
  }
});
