import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  SupabaseStorageProvider,
  getStorageProvider,
  setStorageProvider,
} from '../data/files/fileStorage.js';

describe('SupabaseStorageProvider', () => {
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

  it('throws STORAGE_MISCONFIGURED when required Supabase env vars are missing', () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_STORAGE_BUCKET;

    expect(() => new SupabaseStorageProvider()).toThrow(/misconfigured/i);
  });

  it('uploads, retrieves, and deletes via Supabase Storage REST API', async () => {
    const calls: Array<{ url: string; method: string; headers: Record<string, string> }> = [];

    globalThis.fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof URL ? input.toString() : String(input);
      const method = init?.method || 'GET';
      const headers = (init?.headers as Record<string, string>) || {};
      calls.push({ url, method, headers });

      if (method === 'POST') {
        return new Response(JSON.stringify({ Key: 'bezent-media/tenants/tnt_1/logo.png' }), {
          status: 200,
        });
      }
      if (method === 'GET' && url.includes('missing.png')) {
        return new Response('Not Found', { status: 404 });
      }
      if (method === 'GET') {
        return new Response(Uint8Array.from([7, 8, 9]), {
          status: 200,
          headers: { 'content-type': 'image/png' },
        });
      }
      if (method === 'DELETE') {
        return new Response(JSON.stringify({ message: 'Successfully deleted' }), { status: 200 });
      }
      return new Response(null, { status: 500 });
    }) as typeof fetch;

    const provider = new SupabaseStorageProvider({
      url: 'https://xyz.supabase.co/',
      serviceRoleKey: 'srv_key_123',
      bucket: 'bezent-media',
    });

    const putRes = await provider.put({
      path: 'tenants/tnt_1/tenant/logo/med_1.png',
      data: Uint8Array.from([7, 8, 9]),
      contentType: 'image/png',
    });

    expect(putRes).toEqual({
      key: 'tenants/tnt_1/tenant/logo/med_1.png',
      publicUrl: '/api/v1/platform/media/tenants/tnt_1/tenant/logo/med_1.png',
      sizeBytes: 3,
    });
    expect(calls[0]!.url).toBe(
      'https://xyz.supabase.co/storage/v1/object/bezent-media/tenants/tnt_1/tenant/logo/med_1.png',
    );
    expect(calls[0]!.headers.Authorization).toBe('Bearer srv_key_123');
    expect(calls[0]!.headers.apikey).toBe('srv_key_123');
    expect(calls[0]!.headers['x-upsert']).toBe('true');

    const getRes = await provider.get('tenants/tnt_1/tenant/logo/med_1.png');
    expect(getRes?.contentType).toBe('image/png');
    expect(Array.from(getRes!.data)).toEqual([7, 8, 9]);

    const missingRes = await provider.get('tenants/tnt_1/tenant/logo/missing.png');
    expect(missingRes).toBeNull();

    const deleted = await provider.delete('tenants/tnt_1/tenant/logo/med_1.png');
    expect(deleted).toBe(true);
  });

  it('builds public bucket URL when SUPABASE_STORAGE_PUBLIC=true and resolves via STORAGE_PROVIDER=supabase', async () => {
    process.env.STORAGE_PROVIDER = 'supabase';
    process.env.SUPABASE_URL = 'https://xyz.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'srv_key_123';
    process.env.SUPABASE_STORAGE_BUCKET = 'bezent-media';
    process.env.SUPABASE_STORAGE_PUBLIC = 'true';

    const provider = getStorageProvider();
    expect(provider.name).toBe('supabase-storage');
    expect(await provider.getUrl('tenants/tnt_1/logo.png')).toBe(
      'https://xyz.supabase.co/storage/v1/object/public/bezent-media/tenants/tnt_1/logo.png',
    );
  });

  it('normalizes SUPABASE_URL if a path or storage subdomain was pasted', async () => {
    const provider = new SupabaseStorageProvider({
      url: 'https://ayzsjmognamrcskgolwm.storage.supabase.co/rest/v1',
      serviceRoleKey: 'srv_key_123',
      bucket: 'bezent-media',
      publicBucket: true,
    });

    expect(await provider.getUrl('tenants/tnt_1/logo.png')).toBe(
      'https://ayzsjmognamrcskgolwm.supabase.co/storage/v1/object/public/bezent-media/tenants/tnt_1/logo.png',
    );
  });

  it('rejects path traversal keys', async () => {
    const provider = new SupabaseStorageProvider({
      url: 'https://xyz.supabase.co',
      serviceRoleKey: 'srv_key_123',
      bucket: 'bezent-media',
    });

    await expect(provider.get('../secret.txt')).rejects.toThrow(/Invalid storage key/);
  });
});
