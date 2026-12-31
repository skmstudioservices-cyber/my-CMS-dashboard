// Cloudflare Pages Function: GET /api/site?id=<siteId>
// One site's record from the CMS D1 registry, joined to the Cloudflare snapshot by an
// exact hostname match. A name coincidence never creates a link.

interface D1Statement { bind(...v: unknown[]): { all<T>(): Promise<{ results?: T[] }> }; first<T>(): Promise<T | null>; }
interface D1 { prepare(q: string): D1Statement; }
interface KV { get(key: string): Promise<string | null>; }
interface Env { CMS_DB?: D1; NEXUS_CACHE?: KV; }

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

const host = (v: string | null | undefined) => String(v ?? '').toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');

export const onRequestGet = async ({ request, env }: { request: Request; env: Env }) => {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!id) return json({ error: 'Missing id' }, 400);
  if (!env?.CMS_DB) return json({ connected: false, reason: 'CMS_DB D1 binding is not available' }, 503);

  let site: Record<string, unknown> | null = null;
  try {
    site = await env.CMS_DB.prepare('SELECT * FROM cms_sites WHERE id = ?').bind(id).first();
  } catch (e) {
    return json({ connected: false, reason: 'Registry query failed: ' + String(e) }, 503);
  }
  if (!site) return json({ error: 'Site not found' }, 404);

  const siteHost = host(String(site.subdomain ?? ''));
  let cf: { generatedAt: string | null; project: unknown | null; matchedBy: string | null } = { generatedAt: null, project: null, matchedBy: null };
  let gh: { generatedAt: string | null; repo: unknown | null } = { generatedAt: null, repo: null };

  try {
    const raw = env.NEXUS_CACHE ? await env.NEXUS_CACHE.get('cf:snapshot') : null;
    if (raw) {
      const snap = JSON.parse(raw);
      cf.generatedAt = snap.generatedAt ?? null;
      const pages: Array<Record<string, unknown>> = snap.pages ?? [];
      const hit = pages.find((p) => host(String(p.subdomain ?? '') + '.pages.dev') === siteHost || host(String(p.domain ?? '')) === siteHost);
      if (hit) {
        cf.project = hit;
        cf.matchedBy = 'hostname';
      }
    }
  } catch { /* snapshot unavailable */ }

  try {
    const raw = env.NEXUS_CACHE ? await env.NEXUS_CACHE.get('gh:snapshot') : null;
    if (raw) {
      const snap = JSON.parse(raw);
      gh.generatedAt = snap.generatedAt ?? null;
      const repos: Array<Record<string, unknown>> = snap.repos ?? [];
      gh.repo = repos.find((r) => String(r.fullName ?? '') === String(site.repo ?? '')) ?? null;
    }
  } catch { /* snapshot unavailable */ }

  let gsc: { generatedAt: string | null; property: unknown | null; range: unknown | null } = { generatedAt: null, property: null, range: null };
  let notion: { generatedAt: string | null; pages: unknown[] } = { generatedAt: null, pages: [] };
  let supabase: { generatedAt: string | null; projects: unknown[] } = { generatedAt: null, projects: [] };

  try {
    const raw = env.NEXUS_CACHE ? await env.NEXUS_CACHE.get('gsc:snapshot') : null;
    if (raw) {
      const snap = JSON.parse(raw);
      gsc.generatedAt = snap.generatedAt ?? null;
      gsc.range = snap.range ?? null;
      const target = siteHost;
      gsc.property = (snap.sites ?? []).find((x: Record<string, unknown>) => host(String(x.u ?? '')) === target) ?? null;
    }
  } catch { /* snapshot unavailable */ }

  try {
    const raw = env.NEXUS_CACHE ? await env.NEXUS_CACHE.get('notion:snapshot') : null;
    if (raw) {
      const snap = JSON.parse(raw);
      notion.generatedAt = snap.generatedAt ?? null;
      notion.pages = (snap.pages ?? []).slice(0, 10);
    }
  } catch { /* snapshot unavailable */ }

  try {
    const raw = env.NEXUS_CACHE ? await env.NEXUS_CACHE.get('supabase:snapshot') : null;
    if (raw) {
      const snap = JSON.parse(raw);
      supabase.generatedAt = snap.generatedAt ?? null;
      supabase.projects = snap.projects ?? [];
    }
  } catch { /* snapshot unavailable */ }

  return json({
    connected: true,
    generatedAt: new Date().toISOString(),
    site,
    cloudflare: cf,
    github: gh,
    gsc,
    notion,
    supabase,
  });
};
