// Cloudflare Pages Function: GET /api/repo?name=<owner/repo>
// A repository's dashboard data: the repo record from the GitHub snapshot and the
// sites explicitly registered against it in CMS_DB (by exact repo string).

interface D1Statement { bind(...v: unknown[]): { all<T>(): Promise<{ results?: T[] }> }; }
interface D1 { prepare(q: string): D1Statement; }
interface KV { get(key: string): Promise<string | null>; }
interface Env { CMS_DB?: D1; NEXUS_CACHE?: KV; }

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export const onRequestGet = async ({ request, env }: { request: Request; env: Env }) => {
  const name = new URL(request.url).searchParams.get('name') || '';
  if (!name) return json({ error: 'Missing name' }, 400);

  let sites: Array<Record<string, unknown>> = [];
  if (env?.CMS_DB) {
    try {
      const res = await env.CMS_DB.prepare('SELECT id, name, subdomain, status, framework, last_checked FROM cms_sites WHERE repo = ? ORDER BY name').bind(name).all();
      sites = res.results ?? [];
    } catch (e) {
      return json({ connected: false, reason: 'Registry query failed: ' + String(e) }, 503);
    }
  }

  let gh: { generatedAt: string | null; repo: unknown | null; runs: unknown[] } = { generatedAt: null, repo: null, runs: [] };
  let cf: { generatedAt: string | null; projects: unknown[] } = { generatedAt: null, projects: [] };

  try {
    const raw = env?.NEXUS_CACHE ? await env.NEXUS_CACHE.get('gh:snapshot') : null;
    if (raw) {
      const snap = JSON.parse(raw);
      gh.generatedAt = snap.generatedAt ?? null;
      gh.repo = (snap.repos ?? []).find((r: Record<string, unknown>) => r.fullName === name) ?? null;
      gh.runs = (snap.runs ?? []).filter((r: Record<string, unknown>) => r.repo === name).slice(0, 10);
    }
  } catch { /* snapshot unavailable */ }

  try {
    const raw = env?.NEXUS_CACHE ? await env.NEXUS_CACHE.get('cf:snapshot') : null;
    if (raw) {
      const snap = JSON.parse(raw);
      cf.generatedAt = snap.generatedAt ?? null;
      const hosts = new Set(sites.map((s) => String(s.subdomain ?? '').toLowerCase().replace(/\.pages\.dev$/, '')));
      cf.projects = (snap.pages ?? []).filter((p: Record<string, unknown>) => hosts.has(String(p.name ?? '').toLowerCase()));
    }
  } catch { /* snapshot unavailable */ }

  return json({ connected: true, generatedAt: new Date().toISOString(), name, sites, github: gh, cloudflare: cf });
};
