// Cloudflare Pages Function: GET /api/status
// Integration directory: what is actually connected to this runtime, what is only a
// cached snapshot, and what is still pending. Never claims a connection it cannot verify.

interface KV {
  get(key: string): Promise<string | null>;
}
interface Env {
  NEXUS_CACHE?: KV;
  CMS_DB?: unknown;
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  GITHUB_TOKEN?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  NOTION_TOKEN?: string;
  GSC_SERVICE_ACCOUNT?: string;
  GA4_SERVICE_ACCOUNT?: string;
  GOOGLE_SHEETS_SERVICE_ACCOUNT?: string;
  VERCEL_TOKEN?: string;
  BING_API_KEY?: string;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });

const PROVIDERS = [
  { id: 'cloudflare', name: 'Cloudflare', snapshotKey: 'cf:snapshot', secret: 'CLOUDFLARE_API_TOKEN', gives: 'Pages, Workers, deployments, D1, KV' },
  { id: 'github', name: 'GitHub', snapshotKey: 'gh:snapshot', secret: 'GITHUB_TOKEN', gives: 'Repositories, commits, pull requests, issues, workflow runs' },
  { id: 'google_search_console', name: 'Google Search Console', snapshotKey: 'gsc:snapshot', secret: 'GSC_SERVICE_ACCOUNT', gives: 'Clicks, impressions, CTR, position, queries, pages' },
  { id: 'google_analytics', name: 'Google Analytics 4', snapshotKey: 'ga:snapshot', secret: 'GA4_SERVICE_ACCOUNT', gives: 'Users, sessions, events, conversions, revenue' },
  { id: 'google_sheets', name: 'Google Sheets', snapshotKey: 'sheets:snapshot', secret: 'GOOGLE_SHEETS_SERVICE_ACCOUNT', gives: 'Spreadsheets, rows, last updated' },
  { id: 'supabase', name: 'Supabase', snapshotKey: 'supabase:snapshot', secret: 'SUPABASE_URL', gives: 'Projects, database usage, storage' },
  { id: 'notion', name: 'Notion', snapshotKey: 'notion:snapshot', secret: 'NOTION_TOKEN', gives: 'Pages, databases, tasks, vault' },
  { id: 'vercel', name: 'Vercel', snapshotKey: 'vercel:snapshot', secret: 'VERCEL_TOKEN', gives: 'Projects, deployments' },
  { id: 'bing', name: 'Bing Webmaster', snapshotKey: 'bing:snapshot', secret: 'BING_API_KEY', gives: 'Search performance, indexing' },
];

export const onRequestGet = async ({ env }: { env: Env }) => {
  const kv = env?.NEXUS_CACHE;
  const out = [];
  for (const p of PROVIDERS) {
    let status = 'unavailable';
    let snapshotAt: string | null = null;
    let reason = '';

    if (kv) {
      try {
        const raw = await kv.get(p.snapshotKey);
        if (raw) {
          status = 'snapshot';
          try {
            const parsed = JSON.parse(raw);
            snapshotAt = parsed?.generatedAt ?? null;
          } catch {
            snapshotAt = null;
          }
        }
      } catch {
        reason = 'KV read failed';
      }
    } else {
      reason = 'KV binding NEXUS_CACHE is not available';
    }

    const hasSecret = Boolean((env as Record<string, unknown>)?.[p.secret]);
    if (hasSecret && status === 'snapshot') {
      status = 'connected';
      reason = '';
    } else if (hasSecret && status !== 'snapshot') {
      status = 'pending';
      reason = 'Credential is present but no data has been refreshed yet';
    } else if (status === 'snapshot') {
      reason = 'Cached snapshot only — no server-side credential is configured for live refresh';
    } else if (!reason) {
      reason = 'Not connected — set ' + p.secret + ' as a Pages secret and run the refresh';
    }

    out.push({
      id: p.id,
      name: p.name,
      status,
      snapshotAt,
      secret: p.secret,
      secretPresent: hasSecret,
      gives: p.gives,
      reason,
    });
  }

  return json({
    generatedAt: new Date().toISOString(),
    kvAvailable: Boolean(kv),
    providers: out,
    legend: {
      connected: 'Credential present and data available',
      snapshot: 'Cached data only, with its source timestamp',
      pending: 'Credential present, no data yet',
      unavailable: 'Not connected',
    },
  });
};
