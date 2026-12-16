# RealEstateX batch 1 environment names

Set these names through Coolify's environment/secret settings. This document intentionally contains no values.

## Modelcoach

- `COACH_API_BASE_URL` — HTTPS base URL for an OpenAI-compatible API.
- `COACH_API_KEY` — provider credential; keep it in Coolify's secret storage.
- `OPENAI_MODEL` — optional model identifier used by the coach and existing text-draft generation; the code uses `gpt-6-luna` when this is unset or blank.

The coach status route returns only `configured`, `reachable`, and `modelAvailable`. It never returns the endpoint, model identifier, or credential.

## Voluntary Tikkie links

- `TIKKIE_LINK_5`
- `TIKKIE_LINK_10`
- `TIKKIE_LINK_25`
- `TIKKIE_LINK_50`
- `TIKKIE_LINKS_EXPIRES_AT` — optional date (`YYYY-MM-DD`, valid through end of that day in UTC) or timezone-qualified date-time.

Only configured HTTPS links are returned. Expired or invalid expiry settings hide every tier.

## Existing settings to verify

- `ADMIN_PIN` and `SESSION_SECRET` — existing PIN-session configuration.
- `DATABASE_URL` — existing PostgreSQL connection.
- `AI_INTEGRATIONS_OPENAI_API_KEY`, `AI_INTEGRATIONS_OPENAI_BASE_URL`, `OPENAI_API_KEY`, and `OPENAI_BASE_URL` — existing draft-generation provider settings; they are not required to configure the new modelcoach.
