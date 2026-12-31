// Cloudflare Pages Function: GET /api/status
// Integration directory: what is actually connected to this runtime, what is only a
// cached snapshot, and what is still missing. Never claims a connection it cannot verify.

interface KV {
  get(key: string): Promise<string | null>;
}
interface Env {
  NEXUS_CACHE?: KV;
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  GITHUB_TOKEN?: string;
  SUPABASE_URL?: string;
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

type Provider = {
  id: string; name: string; snapshotKey: string; secret: string; gives: string;
};

const PROVIDERS: Provider[] = [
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

function summarise(id: string, snap: any) {
  const counts: Record<string, number> = {};
  const sample: Array<{ title: string; meta: string }> = [];

  if (id === 'cloudflare') {
    counts.pages = (snap.pages || []).length;
    counts.workers = (snap.workers || []).length;
    counts.d1 = (snap.d1 || []).length;
    counts.kv = (snap.kv || []).length;
    (snap.pages || []).slice(0, 4).forEach((p: any) =>
      sample.push({ title: String(p.name), meta: String(p.productionBranch || '') + (p.latestDeployment?.createdOn ? ' · ' + String(p.latestDeployment.createdOn).slice(0, 10) : '') }));
    return { counts, sample, summary: counts.pages + ' Pages · ' + counts.workers + ' Workers · ' + counts.d1 + ' D1 · ' + counts.kv + ' KV' };
  }
  if (id === 'github') {
    counts.repos = (snap.repos || []).length;
    counts.runs = (snap.runs || []).length;
    (snap.repos || []).slice(0, 4).forEach((r: any) => sample.push({ title: String(r.fullName), meta: String(r.defaultBranch || '') + ' · pushed ' + String(r.pushedAt || '').slice(0, 10) }));
    return { counts, sample, summary: counts.repos + ' repositories · ' + counts.runs + ' workflow runs' };
  }
  if (id === 'google_search_console') {
    const sites = snap.sites || [];
    counts.properties = sites.length;
    counts.withClicks = sites.filter((s: any) => (s.clicks || 0) > 0).length;
    sites.slice().sort((a: any, b: any) => (b.clicks || 0) - (a.clicks || 0)).slice(0, 4).forEach((s: any) =>
      sample.push({ title: String(s.u).replace(/^https:\/\//, '').replace(/\/$/, ''), meta: (s.clicks || 0) + ' clicks · ' + (s.impressions || 0) + ' impressions' }));
    const r = snap.range ? snap.range.start + ' → ' + snap.range.end : '';
    return { counts, sample, summary: counts.properties + ' properties · ' + counts.withClicks + ' with clicks' + (r ? ' · ' + r : '') };
  }
  if (id === 'notion') {
    const pages = snap.pages || [];
    counts.pages = pages.length;
    pages.slice(0, 4).forEach((p: any) => sample.push({ title: String(p.t || p.title || ''), meta: String(p.d || p.editedAt || '').slice(0, 10) }));
    return { counts, sample, summary: counts.pages + ' pages' };
  }
  if (id === 'supabase') {
    const projects = snap.projects || [];
    counts.projects = projects.length;
    projects.slice(0, 4).forEach((p: any) => sample.push({ title: String(p.n || p.name || ''), meta: String(p.s || p.status || '') }));
    return { counts, sample, summary: counts.projects + ' projects' };
  }
  if (id === 'google_analytics') {
    const props = snap.properties || [];
    counts.properties = props.length;
    props.slice(0, 4).forEach((p: any) => sample.push({ title: String(p.displayName || p.name || ''), meta: String(p.property || '') }));
    return { counts, sample, summary: counts.properties + ' properties' };
  }
  if (id === 'google_sheets') {
    const sheets = snap.spreadsheets || snap.sheets || [];
    counts.spreadsheets = sheets.length;
    sheets.slice(0, 4).forEach((s: any) => sample.push({ title: String(s.name || s.title || ''), meta: String(s.id || '') }));
    return { counts, sample, summary: counts.spreadsheets + ' spreadsheets' };
  }
  if (id === 'vercel') {
    const projects = snap.projects || [];
    counts.projects = projects.length;
    projects.slice(0, 4).forEach((p: any) => sample.push({ title: String(p.name), meta: String(p.latestDeployment || '') }));
    return { counts, sample, summary: counts.projects + ' projects' };
  }
  if (id === 'bing') {
    const sites = snap.sites || [];
    counts.sites = sites.length;
    sites.slice(0, 4).forEach((s: any) => sample.push({ title: String(s.siteUrl || s.u || ''), meta: String(s.clicks ?? '') }));
    return { counts, sample, summary: counts.sites + ' sites' };
  }
  return { counts, sample, summary: '' };
}

export const onRequestGet = async ({ env }: { env: Env }) => {
  const kv = env?.NEXUS_CACHE;
  const out = [];

  for (const p of PROVIDERS) {
    let status = 'unavailable';
    let snapshotAt: string | null = null;
    let reason = '';
    let bytes = 0;
    let counts: Record<string, number> = {};
    let sample: Array<{ title: string; meta: string }> = [];
    let summary = '';

    if (kv) {
      try {
        const raw = await kv.get(p.snapshotKey);
        if (raw) {
          status = 'snapshot';
          bytes = raw.length;
          try {
            const parsed = JSON.parse(raw);
            snapshotAt = parsed?.generatedAt ?? null;
            const s = summarise(p.id, parsed);
            counts = s.counts; sample = s.sample; summary = s.summary;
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

    const hasSecret = Boolean((env as unknown as Record<string, unknown>)?.[p.secret]);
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
      id: p.id, name: p.name, status, snapshotAt, secret: p.secret, secretPresent: hasSecret,
      gives: p.gives, reason, snapshotKey: p.snapshotKey, bytes, counts, sample, summary,
      path: 'KV NEXUS_CACHE → ' + p.snapshotKey,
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
