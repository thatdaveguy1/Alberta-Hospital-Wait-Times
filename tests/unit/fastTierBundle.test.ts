import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import os from 'os';
import app from '../../cloudflare/worker.ts';
import {
  buildFastTierBundleFromDisk,
  pushFastTierBundle,
  pushAllToCloudflare,
  getLastPushOutcomes,
} from '../../src/pipelines/pushClient';

class CountingKV implements KVNamespace {
  public store = new Map<string, string>();
  public gets = 0;
  public puts = 0;

  get(key: string): Promise<string | null> {
    this.gets += 1;
    return Promise.resolve(this.store.get(key) ?? null);
  }

  getWithMetadata(key: string): Promise<{ value: string | null; metadata: unknown }> {
    this.gets += 1;
    return Promise.resolve({ value: this.store.get(key) ?? null, metadata: null });
  }

  put(key: string, value: string): Promise<void> {
    this.puts += 1;
    this.store.set(key, value);
    return Promise.resolve();
  }

  delete(key: string): Promise<void> {
    this.store.delete(key);
    return Promise.resolve();
  }

  list(): Promise<{ keys: { name: string }[]; list_complete: boolean; cursor: string }> {
    return Promise.resolve({
      keys: [...this.store.keys()].map((name) => ({ name })),
      list_complete: true,
      cursor: '',
    });
  }
}

function makeEnv(secret = 'test-push-secret') {
  return {
    DATA_KV: new CountingKV(),
    SNAPSHOTS_KV: new CountingKV(),
    ALERTS_KV: new CountingKV(),
    PUSH_SECRET: secret,
  };
}

function signPushRequest(domain: string, payload: unknown, secret = 'test-push-secret'): Request {
  const body = JSON.stringify(payload);
  const timestamp = Date.now().toString();
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${domain}:${timestamp}:${body}`)
    .digest('hex');
  return new Request(`http://localhost/api/push/${domain}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Push-Signature': signature,
      'X-Push-Timestamp': timestamp,
    },
    body,
  });
}

describe('Fast-tier KV bundle — Worker read/write semantics', () => {
  const nowIso = new Date().toISOString();
  const erPayload = {
    hospitals: [{ id: 'uah', name: 'University of Alberta Hospital', waitTime: 185 }],
    lastUpdated: nowIso,
  };
  const diagnosticPayload = {
    labLocations: [{ id: 'apl-1', name: 'Edmonton Meadowlark Lab', waitMinutes: 12 }],
    ctMriSummary: { ctWeeks: 7.2 },
  };
  const syncStatusPayload = {
    status: 'success',
    lastSyncTimestamp: nowIso,
    erWaitTimesLastUpdate: nowIso,
    labWaitsLastUpdate: nowIso,
    results: [
      { domain: 'er-waittimes', pipeline: 'erWaitTimesFetcher', status: 'success', timestamp: nowIso },
      { domain: 'diagnostic', pipeline: 'aplLabWaitTimesFetcher', status: 'success', timestamp: nowIso },
    ],
  };

  it('falls back to legacy standalone keys before first fast-tier bundle is pushed', async () => {
    const env = makeEnv();
    await env.DATA_KV.put('data-er-waittimes', JSON.stringify(erPayload));
    await env.DATA_KV.put('data-diagnostic', JSON.stringify(diagnosticPayload));
    await env.DATA_KV.put('data-sync-status', JSON.stringify(syncStatusPayload));

    const hospRes = await app.fetch(new Request('http://localhost/api/hospitals'), env);
    assert.equal(hospRes.status, 200);
    assert.deepEqual(await hospRes.json(), erPayload.hospitals);

    const diagRes = await app.fetch(new Request('http://localhost/api/data/diagnostic'), env);
    assert.equal(diagRes.status, 200);
    assert.deepEqual(await diagRes.json(), diagnosticPayload);

    const statusRes = await app.fetch(new Request('http://localhost/api/sync/status'), env);
    assert.equal(statusRes.status, 200);
    assert.deepEqual(await statusRes.json(), syncStatusPayload);

    const healthRes = await app.fetch(new Request('http://localhost/api/health'), env);
    assert.equal(healthRes.status, 200);
    const healthBody = (await healthRes.json()) as { status: string; edge: boolean };
    assert.equal(healthBody.edge, true);
    assert.ok(['ok', 'degraded'].includes(healthBody.status));
  });

  it('stores all 3 feeds in 1 KV put, serves each in 1 KV get, and skips duplicate writes', async () => {
    const env = makeEnv();
    const pushRes = await app.fetch(
      signPushRequest('fast-tier', {
        version: 1,
        erWaittimes: erPayload,
        diagnostic: diagnosticPayload,
        syncStatus: syncStatusPayload,
      }),
      env,
    );
    assert.equal(pushRes.status, 200);
    const pushJson = (await pushRes.json()) as { keysWritten: number; skipped?: boolean };
    assert.equal(pushJson.keysWritten, 1);
    assert.equal(env.DATA_KV.puts, 1, 'must perform exactly 1 KV put for all 3 fast-tier feeds');

    // Duplicate push must perform 0 KV puts.
    const dupRes = await app.fetch(
      signPushRequest('fast-tier', {
        version: 1,
        erWaittimes: erPayload,
        diagnostic: diagnosticPayload,
        syncStatus: syncStatusPayload,
      }),
      env,
    );
    assert.equal(dupRes.status, 200);
    const dupJson = (await dupRes.json()) as { keysWritten: number; skipped?: boolean };
    assert.equal(dupJson.skipped, true);
    assert.equal(dupJson.keysWritten, 0);
    assert.equal(env.DATA_KV.puts, 1);

    // Each read endpoint must perform exactly 1 KV get (no legacy fallback read needed).
    for (const [endpoint, expected] of [
      ['/api/hospitals', erPayload.hospitals],
      ['/api/data/er-waittimes', erPayload],
      ['/api/data/diagnostic', diagnosticPayload],
      ['/api/data/sync-status', syncStatusPayload],
      ['/api/sync/status', syncStatusPayload],
    ] as const) {
      const getsBefore = env.DATA_KV.gets;
      const res = await app.fetch(new Request(`http://localhost${endpoint}`), env);
      assert.equal(res.status, 200, `expected 200 for ${endpoint}`);
      assert.deepEqual(await res.json(), expected);
      assert.equal(env.DATA_KV.gets - getsBefore, 1, `${endpoint} must use exactly 1 KV get`);
    }
  });

  it('preserves existing slices on partial bundle push and merges standalone legacy pushes into bundle', async () => {
    const env = makeEnv();
    await app.fetch(
      signPushRequest('fast-tier', {
        version: 1,
        erWaittimes: erPayload,
        diagnostic: diagnosticPayload,
        syncStatus: syncStatusPayload,
      }),
      env,
    );
    assert.equal(env.DATA_KV.puts, 1);

    // Partial bundle push omitting diagnostic (or passing null) must preserve existing diagnostic in KV.
    const updatedEr = {
      hospitals: [{ id: 'uah', name: 'University of Alberta Hospital', waitTime: 160 }],
      lastUpdated: nowIso,
    };
    const partialRes = await app.fetch(
      signPushRequest('fast-tier', { version: 1, erWaittimes: updatedEr, diagnostic: null }),
      env,
    );
    assert.equal(partialRes.status, 200);
    assert.equal(env.DATA_KV.puts, 2);

    const hospAfterPartial = await (await app.fetch(new Request('http://localhost/api/hospitals'), env)).json();
    assert.deepEqual(hospAfterPartial, updatedEr.hospitals);
    const diagAfterPartial = await (await app.fetch(new Request('http://localhost/api/data/diagnostic'), env)).json();
    assert.deepEqual(diagAfterPartial, diagnosticPayload);

    // Standalone legacy push (`POST /api/push/diagnostic`) must update `data-fast-tier` in-place in 1 KV put.
    const updatedDiag = {
      labLocations: [{ id: 'apl-1', name: 'Edmonton Meadowlark Lab', waitMinutes: 8 }],
      ctMriSummary: { ctWeeks: 6.9 },
    };
    const legacyPushRes = await app.fetch(signPushRequest('diagnostic', updatedDiag), env);
    assert.equal(legacyPushRes.status, 200);
    assert.equal(env.DATA_KV.puts, 3);

    const diagAfterLegacy = await (await app.fetch(new Request('http://localhost/api/data/diagnostic'), env)).json();
    assert.deepEqual(diagAfterLegacy, updatedDiag);
    const hospStillIntact = await (await app.fetch(new Request('http://localhost/api/hospitals'), env)).json();
    assert.deepEqual(hospStillIntact, updatedEr.hospitals);
  });
});

describe('pushFastTierBundle + pushAllToCloudflare end-to-end signed round-trip', () => {
  const tmpDir = path.join(os.tmpdir(), `fast-tier-bundle-test-${process.pid}`);
  const originalCwd = process.cwd();
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.CLOUDFLARE_WORKER_URL;
  const originalSecret = process.env.PUSH_SECRET;

  before(() => {
    fs.mkdirSync(tmpDir, { recursive: true });
    process.chdir(tmpDir);
  });

  after(() => {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.CLOUDFLARE_WORKER_URL;
    else process.env.CLOUDFLARE_WORKER_URL = originalUrl;
    if (originalSecret === undefined) delete process.env.PUSH_SECRET;
    else process.env.PUSH_SECRET = originalSecret;
    process.chdir(originalCwd);
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it('signs and pushes all 3 disk files into Worker KV in 1 write and mirrors constituent outcomes', async () => {
    const env = makeEnv('e2e-secret');
    process.env.CLOUDFLARE_WORKER_URL = 'http://worker.local';
    process.env.PUSH_SECRET = 'e2e-secret';

    let networkCalls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      networkCalls += 1;
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      return app.fetch(new Request(url, init), env);
    }) as typeof fetch;

    const er = { hospitals: [{ id: 'fmc', name: 'Foothills Medical Centre', waitTime: 210 }], lastUpdated: '2027-01-01T17:00:00Z' };
    const diag = { labLocations: [{ id: 'cal-1', waitMinutes: 15 }] };
    const sync = { status: 'success', lastSyncTimestamp: '2027-01-01T17:00:00Z', results: [] };

    fs.writeFileSync('data-er-waittimes.json', JSON.stringify(er));
    fs.writeFileSync('data-diagnostic.json', JSON.stringify(diag));
    fs.writeFileSync('data-sync-status.json', JSON.stringify(sync));

    const built = buildFastTierBundleFromDisk();
    assert.deepEqual(built, { version: 1, erWaittimes: er, diagnostic: diag, syncStatus: sync });

    const first = await pushFastTierBundle();
    assert.equal(first.success, true);
    assert.equal(first.attempts, 1);
    assert.equal(networkCalls, 1);
    assert.equal(env.DATA_KV.puts, 1);

    // Repeat call with unchanged files must hash-skip locally with 0 network calls and 0 KV puts.
    const second = await pushFastTierBundle();
    assert.equal(second.success, true);
    assert.equal(second.skipped, true);
    assert.equal(networkCalls, 1);
    assert.equal(env.DATA_KV.puts, 1);

    // Constituent outcomes must be mirrored for `/api/health` edgePush reporting.
    const outcomes = getLastPushOutcomes();
    for (const key of ['fast-tier', 'er-waittimes', 'diagnostic', 'sync-status']) {
      assert.ok(outcomes[key], `expected push outcome for ${key}`);
      assert.equal(outcomes[key].ok, true);
    }

    // pushAllToCloudflare must bundle fast-tier instead of pushing er-waittimes + diagnostic separately.
    fs.writeFileSync('data-disruptions.json', JSON.stringify([{ id: 'd1' }]));
    const bulkResults = await pushAllToCloudflare();
    assert.equal(bulkResults.some((r) => r.domain === 'fast-tier'), true);
    assert.equal(bulkResults.some((r) => r.domain === 'er-waittimes'), false);
    assert.equal(bulkResults.some((r) => r.domain === 'diagnostic'), false);
    assert.equal(env.DATA_KV.puts, 2, 'only disruptions + initial fast-tier should have written to KV');
  });
});
