# Catch connector engine

The engine has no in-process timer. The safe default is disabled. To enable an
external schedule, configure `CATCH_CONNECTOR_CRON_ENABLED=true`,
`CATCH_CONNECTOR_CRON_TIME=02:00`, and `CATCH_CONNECTOR_CRON_TOKEN` as a runtime
secret. The schedule uses `Europe/Amsterdam`; the configured time and readiness
reason are visible in the PIN workspace without exposing the token. Startup logs
the state and a safe reason when the schedule is disabled or misconfigured.

For Coolify, create one Scheduled Task named **RealEstateX Catch nightly**:

- Schedule: every day at 02:00, timezone `Europe/Amsterdam`.
- Request: `POST https://realestatex.nl/api/admin/catch-scanner/engine/run`.
- Header: `Authorization: Bearer` followed by the secret reference for
  `CATCH_CONNECTOR_CRON_TOKEN` (do not paste the token into a task description).

The same Amsterdam-date run key is unique and a database advisory lock protects
daily selection, so repeated cron delivery for that day does not import twice.
The authenticated PIN workspace can also start a run.

## Permission and source setup

- Register a source in the PIN-protected advanced workspace.
- The source record tracks permission needed/requested/confirmed/revoked,
  permission evidence, terms URL, and photo-rights status. A requested or
  unknown status is inactive and remains visible with the reason.
- RSS and JSON sources require an owner-confirmed status and a URL documenting
  the source permission or licence. Revoked or undocumented sources are never
  fetched.
- An API source, including Realworks JSON, also requires a credential
  *environment variable name* in the registry and that variable's value in the runtime secrets. The
  value is sent as a bearer token and is never persisted or written to logs.
- `CATCH_CONNECTOR_ALLOWED_HOSTS` is a comma-separated runtime allowlist for
  non-Realworks hosts. Realworks endpoints are restricted to `realworks.nl`
  subdomains. Requests use HTTPS only, reject redirects, and time out.
- `manual` sources are never fetched. A pasted listing URL or address is only a
  reference for a PIN-entered private concept; this engine does not open it.
- Funda is not an allowed connector.

The Realworks adapter expects the registered endpoint to return this normalized
JSON. It does not scrape pages or guess vendor-specific APIs:

```json
{
  "items": [
    {
      "kind": "property",
      "externalId": "provider-item-id",
      "title": "Source-provided title",
      "sourceUrl": "https://allowed.example/listing/123",
      "excerpt": "Source-provided description of at least 20 characters.",
      "address": "Optional source-provided address",
      "location": "Optional source-provided city",
      "askingPrice": 0,
      "featureEvidence": {
        "energy_label": {
          "value": "A",
          "sourceUrl": "https://allowed.example/listing/123",
          "citationExcerpt": "Exact source text for this field.",
          "sourceName": "Source name"
        }
      }
    },
    {
      "kind": "news",
      "externalId": "provider-news-id",
      "title": "Source-provided news title",
      "sourceUrl": "https://allowed.example/article/123",
      "excerpt": "Source-provided news text."
    }
  ]
}
```

RSS and JSON news are eligible for the homepage feed only if the deterministic
relevance classifier finds a relevant splitting rule, energy-price, municipal
policy, or subsidy term. The classifier records why it selected the item and a
source-link action. It does not generate news or call a paid language model.
Unmatched news is discarded. The public feed still filters for published
records with a registered permitted source.

Property imports are deduplicated by source plus external ID, source URL, and
normalized address. Candidates remain `concept` records. PDOK/BAG enrichment
is stored separately from source evidence, so listing facts are not replaced
by registry values. EP-Online is only queried by the existing enrichment path
when `EP_ONLINE_API_KEY` is present; without it, the energy label remains
unknown.

Scoring is rules-based and source-evidence-only (`eli-frame-2026-12-28-v3`).
It keeps the full per-criterion match/mismatch/unknown explanation and version.
Unknown criteria score zero. A missing or non-matching core criterion caps the
score at 49/100; a documented energy label below A or area below 250 m² caps it
at 39/100. The cap and reason appear with the breakdown and are persisted. The
daily selector only queues the highest positive-scoring, source-permitted
concept, including an eligible older concept. The queue contains at most one
candidate per Amsterdam day. Concepts are never published by the engine.
Eli's PIN-protected **Approve and publish** action checks permissions, current
score version, citations, and the three-active-Catch limit in one transaction.
Approval also adds one source-linked Catch-selection item to the newsfeed.

The night run's property and news classification is deterministic. It does not
call an AI model or generate a live news summary. Relevant news items must come
from a permitted source and match the configured topic rules; an empty day stays
empty.

Run tables store only trigger, date key, status, counts, durations, and safe
error categories. They do not store source response bodies, authorization
headers, credential values, article text, or property details.
