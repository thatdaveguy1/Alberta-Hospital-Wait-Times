// Cloudflare Worker — thin read layer for Alberta Hospital Wait Times.
// Reads from KV, serves the React SPA, and accepts authenticated data pushes from the Mac mini.
// No scraping, no cron, no business logic — just reads and push-receive.

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { assessDataHealth, type SyncStatusLike } from '../src/lib/dataHealth';

// Cloudflare Workers environment bindings
interface Env {
  DATA_KV: KVNamespace;
  SNAPSHOTS_KV: KVNamespace;
  ALERTS_KV: KVNamespace;
  PUSH_SECRET: string;
  CORS_ORIGINS?: string; // comma-separated allowed origins (defaults to Pages + dev server)
}

const DEFAULT_CORS_ORIGINS = [
  'https://alberta-hospital-wait-times.pages.dev',
  'http://localhost:3004',
  'http://127.0.0.1:3004',
];

const app = new Hono<{ Bindings: Env }>();

// CORS — allow the Pages frontend and local dev server (env-driven)
app.use('*', cors({
  origin: (origin, c) => {
    const raw = c.env.CORS_ORIGINS;
    const allowed = raw ? raw.split(',').map((s: string) => s.trim()) : DEFAULT_CORS_ORIGINS;
    return allowed.includes(origin) ? origin : allowed[0];
  },
  allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'X-Push-Signature', 'X-Push-Timestamp'],
}));

// Domain whitelist — must match the local server whitelist
const DOMAIN_WHITELIST = new Set([
  'er-waittimes', 'disruptions', 'surgical', 'diagnostic',
  'primary-care',
  'public-health', 'regional-inequity', 'spending',
  'sync-status',
  // Combined 10-minute fast-tier bundle (er-waittimes + diagnostic + sync-status in 1 KV write)
  'fast-tier',
  // Snapshot trend domains — written to SNAPSHOTS_KV, not DATA_KV
  'er-trends', 'lab-trends',
]);

// Domains that go to SNAPSHOTS_KV instead of DATA_KV
const SNAPSHOT_DOMAINS = new Set(['er-trends', 'lab-trends']);

const FAST_TIER_KV_KEY = 'data-fast-tier';
const FAST_TIER_FIELD_BY_DOMAIN = {
  'er-waittimes': 'erWaittimes',
  diagnostic: 'diagnostic',
  'sync-status': 'syncStatus',
} as const;

type FastTierDomain = keyof typeof FAST_TIER_FIELD_BY_DOMAIN;

interface FastTierBundle {
  version?: number;
  erWaittimes?: unknown;
  diagnostic?: unknown;
  syncStatus?: unknown;
}

function isFastTierDomain(domain: string): domain is FastTierDomain {
  return Object.prototype.hasOwnProperty.call(FAST_TIER_FIELD_BY_DOMAIN, domain);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Read a fast-tier domain from the combined `data-fast-tier` KV entry (1 KV read),
 * falling back seamlessly to legacy `data-<domain>` before the first bundled push lands.
 */
async function readFastTierDomain<T = unknown>(
  kv: KVNamespace,
  domain: FastTierDomain,
): Promise<T | null> {
  const rawBundle = await kv.get(FAST_TIER_KV_KEY);
  if (rawBundle) {
    try {
      const parsed = JSON.parse(rawBundle) as unknown;
      if (isRecord(parsed)) {
        const field = FAST_TIER_FIELD_BY_DOMAIN[domain];
        if (parsed[field] !== undefined && parsed[field] !== null) {
          return parsed[field] as T;
        }
      }
    } catch {
      // Fall through to legacy standalone key if bundle JSON is malformed.
    }
  }
  const legacyRaw = await kv.get(`data-${domain}`);
  if (!legacyRaw) return null;
  try {
    return JSON.parse(legacyRaw) as T;
  } catch {
    return null;
  }
}

type ErTrendsBlob = {
  all?: Record<string, unknown[]>;
  zones?: Record<string, unknown[]>;
  maxStats?: { max24h: unknown; max7d: unknown; max30d: unknown };
  facilities?: Record<string, Record<string, unknown[]>>;
};

type LabTrendsBlob = {
  provincial?: Record<string, unknown[]>;
  labs?: Record<string, Record<string, unknown[]>>;
};

async function readErTrendsBlob(kv: KVNamespace): Promise<ErTrendsBlob | null> {
  const raw = await kv.get('er-trends');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ErTrendsBlob;
  } catch {
    return null;
  }
}

async function readLabTrendsBlob(kv: KVNamespace): Promise<LabTrendsBlob | null> {
  const raw = await kv.get('lab-trends');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as LabTrendsBlob;
  } catch {
    return null;
  }
}


// --- Health — always HTTP 200 so uptime scripts can parse the body ---
app.get('/api/health', async (c) => {
  try {
    const parsed = await readFastTierDomain<SyncStatusLike>(c.env.DATA_KV, 'sync-status');
    const health = assessDataHealth(parsed);

    const lastSyncTimestamp = health.lastSyncTimestamp;
    let lastSyncAgeHours: number | null = null;
    if (lastSyncTimestamp) {
      const ageMs = Date.now() - new Date(lastSyncTimestamp).getTime();
      lastSyncAgeHours = Math.round((ageMs / (1000 * 60 * 60)) * 100) / 100;
      if (!Number.isFinite(lastSyncAgeHours)) lastSyncAgeHours = null;
    }

    const syncStale = health.syncStale;
    const healthDegraded = health.healthDegraded;

    return c.json({
      status: health.overall,
      time: new Date().toISOString(),
      syncStale,
      healthDegraded,
      lastSyncAgeHours,
      lastSyncTimestamp,
      sync: {
        overall: health.overall,
        syncStatusAvailable: health.syncStatusAvailable,
        status: parsed?.status ?? 'never_run',
      },
      domains: health.domains,
      criticalIssues: health.criticalIssues,
      softIssues: health.softIssues,
      bannerMessage: health.bannerMessage,
      checks: health.checks,
      fastTier: (parsed as { fastTier?: unknown } | null)?.fastTier ?? null,
      edge: true,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[Worker] /api/health failed:', message);
    const health = assessDataHealth(null);
    return c.json({
      status: health.overall,
      time: new Date().toISOString(),
      syncStale: health.syncStale,
      healthDegraded: health.healthDegraded,
      lastSyncAgeHours: null,
      lastSyncTimestamp: null,
      sync: {
        overall: health.overall,
        syncStatusAvailable: health.syncStatusAvailable,
        status: 'never_run',
      },
      domains: health.domains,
      criticalIssues: health.criticalIssues,
      softIssues: health.softIssues,
      bannerMessage: health.bannerMessage,
      checks: health.checks,
      fastTier: null,
      edge: true,
    });
  }
});

// --- IP geolocation (Cloudflare request.cf) — GPS fallback for home "near you" ---
app.get('/api/geo/ip', (c) => {
  const cf = c.req.raw.cf as
    | { latitude?: string | number; longitude?: string | number; city?: string; region?: string; country?: string }
    | undefined;
  const lat = cf?.latitude != null ? Number(cf.latitude) : NaN;
  const lng = cf?.longitude != null ? Number(cf.longitude) : NaN;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return c.json({ error: 'ip_geo_unavailable' }, 404);
  }
  return c.json({
    lat,
    lng,
    city: cf?.city || 'Your area',
    region: cf?.region || 'Alberta',
    countryCode: cf?.country,
    source: 'ip',
  });
});

// --- ER Wait Times ---
app.get('/api/hospitals', async (c) => {
  const parsed = await readFastTierDomain<{ hospitals?: unknown[] }>(c.env.DATA_KV, 'er-waittimes');
  if (!parsed || !Array.isArray(parsed.hospitals)) return c.json([]);
  return c.json(parsed.hospitals);
});

// --- Service Disruptions ---
app.get('/api/disruptions', async (c) => {
  const data = await c.env.DATA_KV.get('data-disruptions');
  if (!data) return c.json([]);
  return c.json(JSON.parse(data));
});

// --- Generic Domain Data ---
app.get('/api/data/:domain', async (c) => {
  const domain = c.req.param('domain');
  if (!DOMAIN_WHITELIST.has(domain)) {
    return c.json({ error: `Unknown domain: ${domain}` }, 404);
  }
  if (isFastTierDomain(domain)) {
    const parsed = await readFastTierDomain(c.env.DATA_KV, domain);
    if (parsed === null) return c.json({ error: `No data for domain: ${domain}` }, 404);
    c.header('Cache-Control', 'public, max-age=60, s-maxage=60');
    return c.json(parsed);
  }
  const data = await c.env.DATA_KV.get(`data-${domain}`);
  if (!data) return c.json({ error: `No data for domain: ${domain}` }, 404);
  c.header('Cache-Control', 'public, max-age=60, s-maxage=60');
  return c.json(JSON.parse(data));
});

// --- Sync Status ---
app.get('/api/sync/status', async (c) => {
  const parsed = await readFastTierDomain(c.env.DATA_KV, 'sync-status');
  if (!parsed) {
    return c.json({ status: 'never_run', lastSyncTimestamp: null, results: [] });
  }
  return c.json(parsed);
});

// --- Trends (from snapshots KV) ---
app.get('/api/trends/all', async (c) => {
  const range = c.req.query('range') ?? '24h';
  const blob = await readErTrendsBlob(c.env.SNAPSHOTS_KV);
  if (blob?.all?.[range]) return c.json(blob.all[range]);
  const legacy = await c.env.SNAPSHOTS_KV.get(`trends-all-${range}`);
  if (!legacy) return c.json([]);
  return c.json(JSON.parse(legacy));
});

app.get('/api/trends/zones', async (c) => {
  const range = c.req.query('range') ?? '24h';
  const blob = await readErTrendsBlob(c.env.SNAPSHOTS_KV);
  if (blob?.zones?.[range]) return c.json(blob.zones[range]);
  const legacy = await c.env.SNAPSHOTS_KV.get(`trends-zones-${range}`);
  if (!legacy) return c.json([]);
  return c.json(JSON.parse(legacy));
});

app.get('/api/trends/max-stats', async (c) => {
  const blob = await readErTrendsBlob(c.env.SNAPSHOTS_KV);
  if (blob?.maxStats) return c.json(blob.maxStats);
  const legacy = await c.env.SNAPSHOTS_KV.get('trends-max-stats');
  if (!legacy) return c.json({ max24h: 0, max7d: 0, max30d: 0 });
  return c.json(JSON.parse(legacy));
});
app.get('/api/trends/labs', async (c) => {
  const range = c.req.query('range') ?? '24h';
  const blob = await readLabTrendsBlob(c.env.SNAPSHOTS_KV);
  if (blob?.provincial?.[range]) return c.json(blob.provincial[range]);
  const legacy = await c.env.SNAPSHOTS_KV.get(`trends-labs-${range}`);
  if (!legacy) return c.json([]);
  return c.json(JSON.parse(legacy));
});

app.get('/api/trends/labs/:labId', async (c) => {
  const { labId } = c.req.param();
  const range = c.req.query('range') ?? '24h';
  if (!['24h', '7d', '30d'].includes(range)) {
    return c.json([]);
  }
  const blob = await readLabTrendsBlob(c.env.SNAPSHOTS_KV);
  const labData = blob?.labs?.[labId]?.[range];
  if (Array.isArray(labData)) return c.json(labData);
  return c.json([]);
});
app.get('/api/trends/:hospitalId', async (c) => {
  const { hospitalId } = c.req.param();
  const range = c.req.query('range') ?? '24h';
  const blob = await readErTrendsBlob(c.env.SNAPSHOTS_KV);
  const facilityData = blob?.facilities?.[hospitalId]?.[range];
  if (facilityData) return c.json(facilityData);
  return c.json([]);
});

// --- Global 404 handler ---
// Unknown /api/* paths must return HTTP 404 application/json for ALL ordinary
// methods (GET, POST, PUT, PATCH, DELETE). OPTIONS preflight requests are handled
// by the CORS middleware before this fallback. Non-API paths keep the existing
// 200 JSON SPA-fallback response.
app.notFound((c) => {
  const path = c.req.path;
  if (path.startsWith('/api/')) {
    return c.json({ error: 'Not found', path }, 404);
  }
  return c.json({
    error: 'Frontend not served by Worker. Visit the Pages URL.',
    api: 'Use /api/* endpoints',
  });
});

// --- Authenticated Push Endpoint (receives data from Mac mini) ---
app.post('/api/push/:domain', async (c) => {
  const domain = c.req.param('domain');
  if (!DOMAIN_WHITELIST.has(domain)) {
    return c.json({ error: `Unknown domain: ${domain}` }, 404);
  }

  const signature = c.req.header('X-Push-Signature');
  const timestamp = c.req.header('X-Push-Timestamp');
  const pushSecret = c.env.PUSH_SECRET;

  if (!signature || !timestamp || !pushSecret) {
    return c.json({ error: 'Missing authentication headers' }, 401);
  }

  // Verify timestamp is not too old (prevent replay attacks — 5 min window)
  const tsNum = parseInt(timestamp, 10);
  if (isNaN(tsNum) || Math.abs(Date.now() - tsNum) > 5 * 60 * 1000) {
    return c.json({ error: 'Timestamp expired or invalid' }, 401);
  }

  // Read body as text for signature verification
  const bodyText = await c.req.text();

  // Verify HMAC signature
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(pushSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const expectedSig = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`${domain}:${timestamp}:${bodyText}`)
  );
  const expectedHex = Array.from(new Uint8Array(expectedSig))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');

  if (signature !== expectedHex) {
    return c.json({ error: 'Invalid signature' }, 401);
  }

  // Parse and store in KV
  let data: unknown;
  try {
    data = JSON.parse(bodyText);
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  try {
    if (SNAPSHOT_DOMAINS.has(domain)) {
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return c.json({ error: 'Snapshot domain payload must be a JSON object' }, 400);
      }
      const next = JSON.stringify(data);
      const existing = await c.env.SNAPSHOTS_KV.get(domain);
      if (existing === next) {
        return c.json({
          success: true,
          domain,
          skipped: true,
          keysWritten: 0,
          timestamp: new Date().toISOString(),
        });
      }
      await c.env.SNAPSHOTS_KV.put(domain, next);
      return c.json({
        success: true,
        domain,
        keysWritten: 1,
        timestamp: new Date().toISOString(),
      });
    }
    if (domain === 'fast-tier') {
      if (!isRecord(data)) {
        return c.json({ error: 'Fast-tier bundle payload must be a JSON object' }, 400);
      }
      const existingRaw = await c.env.DATA_KV.get(FAST_TIER_KV_KEY);
      let existingBundle: FastTierBundle | null = null;
      if (existingRaw) {
        try {
          const parsedExisting = JSON.parse(existingRaw) as unknown;
          if (isRecord(parsedExisting)) existingBundle = parsedExisting as FastTierBundle;
        } catch {
          existingBundle = null;
        }
      }
      const hasValue = (v: unknown): boolean => v !== undefined && v !== null;
      const mergedBundle: FastTierBundle = {
        version: 1,
        ...(hasValue(existingBundle?.erWaittimes) ? { erWaittimes: existingBundle!.erWaittimes } : {}),
        ...(hasValue(existingBundle?.diagnostic) ? { diagnostic: existingBundle!.diagnostic } : {}),
        ...(hasValue(existingBundle?.syncStatus) ? { syncStatus: existingBundle!.syncStatus } : {}),
        ...(hasValue(data.erWaittimes) ? { erWaittimes: data.erWaittimes } : {}),
        ...(hasValue(data.diagnostic) ? { diagnostic: data.diagnostic } : {}),
        ...(hasValue(data.syncStatus) ? { syncStatus: data.syncStatus } : {}),
      };
      const next = JSON.stringify(mergedBundle);
      if (existingRaw === next) {
        return c.json({
          success: true,
          domain,
          skipped: true,
          keysWritten: 0,
          timestamp: new Date().toISOString(),
        });
      }
      await c.env.DATA_KV.put(FAST_TIER_KV_KEY, next);
      return c.json({
        success: true,
        domain,
        keysWritten: 1,
        timestamp: new Date().toISOString(),
      });
    }

    if (isFastTierDomain(domain)) {
      const existingBundleRaw = await c.env.DATA_KV.get(FAST_TIER_KV_KEY);
      if (existingBundleRaw) {
        let existingBundle: FastTierBundle | null = null;
        try {
          const parsedExisting = JSON.parse(existingBundleRaw) as unknown;
          if (isRecord(parsedExisting)) existingBundle = parsedExisting as FastTierBundle;
        } catch {
          existingBundle = null;
        }
        if (existingBundle) {
          const field = FAST_TIER_FIELD_BY_DOMAIN[domain];
          const updatedBundle: FastTierBundle = {
            version: 1,
            ...(existingBundle.erWaittimes !== undefined ? { erWaittimes: existingBundle.erWaittimes } : {}),
            ...(existingBundle.diagnostic !== undefined ? { diagnostic: existingBundle.diagnostic } : {}),
            ...(existingBundle.syncStatus !== undefined ? { syncStatus: existingBundle.syncStatus } : {}),
            [field]: data,
          };
          const next = JSON.stringify(updatedBundle);
          if (existingBundleRaw === next) {
            return c.json({ success: true, domain, skipped: true, keysWritten: 0, timestamp: new Date().toISOString() });
          }
          await c.env.DATA_KV.put(FAST_TIER_KV_KEY, next);
          return c.json({ success: true, domain, keysWritten: 1, timestamp: new Date().toISOString() });
        }
      }
    }

    const dataKey = `data-${domain}`;
    const next = JSON.stringify(data);
    const existing = await c.env.DATA_KV.get(dataKey);
    if (existing === next) {
      return c.json({ success: true, domain, skipped: true, timestamp: new Date().toISOString() });
    }
    await c.env.DATA_KV.put(dataKey, next);
    return c.json({ success: true, domain, timestamp: new Date().toISOString() });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const lower = message.toLowerCase();
    // Cloudflare free-tier daily put quota (and similar write failures) must not
    // be misreported as bad JSON — clients need a real signal to back off.
    if (
      lower.includes('limit') ||
      lower.includes('quota') ||
      lower.includes('exceed') ||
      lower.includes('429') ||
      lower.includes('too many')
    ) {
      return c.json({ error: 'KV write limit exceeded', detail: message }, 429);
    }
    console.error(`[push/${domain}] KV write failed:`, message);
    return c.json({ error: 'KV write failed', detail: message }, 500);
  }
});

export default app;
