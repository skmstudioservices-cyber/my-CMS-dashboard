# External access — what the CMS exposes today

## Available now (server-side, read-only)

| Endpoint | Returns | Source |
|---|---|---|
| `GET /api/cf` | Cloudflare snapshot: Pages projects, Workers, D1, KV, latest deployments | KV `NEXUS_CACHE` → `cf:snapshot` |
| `GET /api/sites` | Site registry rows with counts | D1 `CMS_DB` → `cms_sites` |
| `GET /api/site?id=` | One site + its matched Cloudflare project and GitHub record | D1 + KV snapshots |
| `GET /api/repo?name=` | One repository + sites registered against it | D1 + KV snapshots |
| `GET /api/status` | Integration directory with verified state and data timestamp | env bindings + KV |

All endpoints are JSON, `cache-control: no-store`, and never expose tokens.

## Not yet available

Search Console, GA4, Sheets, Supabase, Notion, Vercel and Bing data have no live
endpoint. Their pages show `—` with an explanation until a credential is stored as a
Cloudflare Pages secret and a refresh writes their snapshot key:

`gsc:snapshot`, `ga:snapshot`, `sheets:snapshot`, `supabase:snapshot`, `notion:snapshot`,
`vercel:snapshot`, `bing:snapshot` — all in `NEXUS_CACHE`.

## Required for an external API or MCP integration

1. A Cloudflare Access service token (or an API key) issued by the owner — the CMS host is
   private, so any external caller must authenticate first.
2. A stable JSON contract: the endpoints above are stable; new endpoints must keep the same
   envelope (`{ connected, generatedAt, ... }`).
3. Rate limits and scopes documented per endpoint.
4. Sarvam's native GSC connector does not give the CMS access — the CMS needs its own
   Google service account added to each verified Search Console property.
