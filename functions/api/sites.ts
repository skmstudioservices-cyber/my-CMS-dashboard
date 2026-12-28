// Cloudflare Pages Function: GET /api/sites
// Read-only site registry. The owner-only Cloudflare Access policy protects the CMS host.
interface SiteRow {
  id: string;
  name: string;
  type: string;
  framework: string | null;
  repo: string | null;
  subdomain: string | null;
  stack: string | null;
  status: string;
  last_checked: string | null;
}

interface D1Result<T> {
  results?: T[];
  success?: boolean;
}

interface D1Statement {
  bind(...values: unknown[]): {
    all<T>(): Promise<D1Result<T>>;
  };
}

interface D1Database {
  prepare(query: string): D1Statement;
}

interface Env {
  CMS_DB?: D1Database;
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

function siteFamily(stack: string | null): string {
  if (!stack) return 'Unclassified';
  try {
    const values = JSON.parse(stack);
    if (Array.isArray(values)) {
      const family = values.find((value) =>
        typeof value === 'string' &&
        value !== 'Cloudflare Pages' &&
        value !== 'Public production' &&
        !['Astro', 'D1', 'KV'].includes(value)
      );
      return family || 'Unclassified';
    }
  } catch {
    // Preserve a readable fallback instead of failing the entire directory.
  }
  return 'Unclassified';
}

export const onRequestGet = async ({ env }: { env: Env }) => {
  try {
    if (!env?.CMS_DB) {
      return json({
        connected: false,
        reason: 'The CMS_DB D1 binding is not available in this Pages environment.',
      }, 503);
    }

    const result = await env.CMS_DB.prepare(
      `SELECT id, name, type, framework, repo, subdomain, stack, status, last_checked
       FROM cms_sites
       ORDER BY
         CASE status WHEN 'active' THEN 0 WHEN 'warning' THEN 1 WHEN 'retired' THEN 2 ELSE 3 END,
         name COLLATE NOCASE
       LIMIT 250`
    ).bind().all<SiteRow>();

    if (result.success === false) {
      return json({ connected: false, reason: 'The site registry query failed.' }, 503);
    }

    const rows = result.results || [];
    const sites = rows.map((row) => {
      const family = siteFamily(row.stack);
      const isPublicProduction = (() => {
        try {
          const values = JSON.parse(row.stack || '[]');
          return Array.isArray(values) && values.includes('Public production');
        } catch {
          return false;
        }
      })();

      return {
        id: row.id,
        name: row.name,
        type: row.type,
        framework: row.framework,
        repository: row.repo,
        hostname: row.subdomain,
        family,
        status: row.status,
        isPublicProduction,
        lastSyncedAt: row.last_checked,
      };
    });

    const publicCount = sites.filter((site) =>
      site.status === 'active' && site.isPublicProduction
    ).length;
    const warningCount = sites.filter((site) => site.status === 'warning').length;
    const retiredCount = sites.filter((site) => site.status === 'retired').length;
    const latestSync = sites
      .map((site) => site.lastSyncedAt)
      .filter((value): value is string => Boolean(value))
      .sort()
      .at(-1) || null;

    return json({
      connected: true,
      source: 'CMS_DB synced from Notion 01 — Projects & Sites',
      generatedAt: new Date().toISOString(),
      latestRegistrySync: latestSync,
      counts: {
        total: sites.length,
        verifiedPublic: publicCount,
        warnings: warningCount,
        retired: retiredCount,
      },
      sites,
    });
  } catch {
    return json({
      connected: false,
      reason: 'The CMS site registry could not be read. No live inventory is being claimed.',
    }, 500);
  }
};
