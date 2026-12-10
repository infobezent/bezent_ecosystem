import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  R2StorageProvider,
  getStorageProvider,
  setStorageProvider,
} from '../data/files/fileStorage.js';

describe('R2StorageProvider', () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    setStorageProvider(null);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env = { ...originalEnv };
    setStorageProvider(null);
    vi.restoreAllMocks();
  });

  it('throws STORAGE_MISCONFIGURED when required R2 env vars are missing', () => {
    delete process.env.R2_ACCOUNT_ID;
    delete process.env.R2_ENDPOINT;
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;
    delete process.env.R2_BUCKET;

    expect(() => new R2StorageProvider()).toThrow(/misconfigured/i);
  });

  it('uploads, retrieves, deletes, and builds URLs with AWS SigV4 headers', async () => {
    const calls: Array<{ url: string; method: string; headers: Record<string, string> }> = [];

    globalThis.fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof URL ? input.toString() : String(input);
      const method = init?.method || 'GET';
      const headers = (init?.headers as Record<string, string>) || {};
      calls.push({ url, method, headers });

      if (method === 'PUT') {
        return new Response(null, { status: 200 });
      }
      if (method === 'GET' && url.includes('missing.png')) {
        return new Response('Not Found', { status: 404 });
      }
      if (method === 'GET') {
        return new Response(Uint8Array.from([1, 2, 3]), {
          status: 200,
          headers: { 'content-type': 'image/png' },
        });
      }
      if (method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 500 });
    }) as typeof fetch;

    const provider = new R2StorageProvider({
      accountId: 'acc123',
      accessKeyId: 'key123',
      secretAccessKey: 'secret123',
      bucket: 'bezent-media',
    });

    const putRes = await provider.put({
      path: 'tenants/tnt_1/tenant/logo/med_1.png',
      data: Uint8Array.from([1, 2, 3]),
      contentType: 'image/png',
    });

    expect(putRes).toEqual({
      key: 'tenants/tnt_1/tenant/logo/med_1.png',
      publicUrl: '/api/v1/platform/media/tenants/tnt_1/tenant/logo/med_1.png',
      sizeBytes: 3,
    });
    expect(calls[0]!.url).toBe(
      'https://acc123.r2.cloudflarestorage.com/bezent-media/tenants/tnt_1/tenant/logo/med_1.png',
    );
    expect(calls[0]!.headers.Authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=key123\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=/,
    );
    expect(calls[0]!.headers['x-amz-date']).toMatch(/^\d{8}T\d{6}Z$/);
    expect(calls[0]!.headers['x-amz-content-sha256']).toHaveLength(64);

    const getRes = await provider.get('tenants/tnt_1/tenant/logo/med_1.png');
    expect(getRes?.contentType).toBe('image/png');
    expect(Array.from(getRes!.data)).toEqual([1, 2, 3]);

    const missingRes = await provider.get('tenants/tnt_1/tenant/logo/missing.png');
    expect(missingRes).toBeNull();

    const deleted = await provider.delete('tenants/tnt_1/tenant/logo/med_1.png');
    expect(deleted).toBe(true);
  });

  it('uses R2_PUBLIC_URL when configured and resolves via STORAGE_PROVIDER=r2', async () => {
    process.env.STORAGE_PROVIDER = 'r2';
    process.env.R2_ACCOUNT_ID = 'acc123';
    process.env.R2_ACCESS_KEY_ID = 'key123';
    process.env.R2_SECRET_ACCESS_KEY = 'secret123';
    process.env.R2_BUCKET = 'bezent-media';
    process.env.R2_PUBLIC_URL = 'https://cdn.apj3d.in/';

    const provider = getStorageProvider();
    expect(provider.name).toBe('cloudflare-r2');
    expect(await provider.getUrl('tenants/tnt_1/logo.png')).toBe(
      'https://cdn.apj3d.in/tenants/tnt_1/logo.png',
    );
  });

  it('rejects path traversal keys', async () => {
    const provider = new R2StorageProvider({
      accountId: 'acc123',
      accessKeyId: 'key123',
      secretAccessKey: 'secret123',
      bucket: 'bezent-media',
    });

    await expect(provider.get('../secret.txt')).rejects.toThrow(/Invalid storage key/);
  });
});
