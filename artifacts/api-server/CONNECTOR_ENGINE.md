# Catch connector engine

The engine has no in-process timer. Configure an external scheduler to send one
daily `POST /api/admin/catch-scanner/engine/run` request with
`Authorization: Bearer $CATCH_CONNECTOR_CRON_TOKEN`. The token must be configured
as a runtime secret. The same Amsterdam-date run key is unique, so repeated
cron delivery for that day returns the prior run instead of importing twice.
The authenticated PIN workspace can also start a run.

## Permission and source setup

- Register a source in the PIN-protected advanced workspace.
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
unknown. No engine path promotes or publishes a Catch.

Run tables store only trigger, date key, status, counts, durations, and safe
error categories. They do not store source response bodies, authorization
headers, credential values, article text, or property details.
