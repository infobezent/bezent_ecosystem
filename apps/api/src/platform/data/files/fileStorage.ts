/**
 * BEZENT Common Data Engine - Storage Provider Abstraction
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { AppError } from '../../../app/errors/AppError.js';
import type {
  FileStorageProvider,
  FileStoragePutParams,
  FileStorageResult,
} from '../contracts/file.types.js';

export class UnsupportedStorageError extends AppError {
  constructor(operation = 'File storage') {
    super(
      `${operation} is not supported: persistent media/file storage provider is not configured for the platform.`,
      501,
      'STORAGE_NOT_CONFIGURED',
    );
    this.name = 'UnsupportedStorageError';
  }
}

/**
 * Default fallback storage provider that cleanly communicates the infrastructure gap
 * without failing silently, falling back to base64, or writing ephemeral files.
 */
export class UnsupportedFileStorageProvider implements FileStorageProvider {
  readonly name = 'unsupported-storage';

  async put(_params: FileStoragePutParams): Promise<FileStorageResult> {
    throw new UnsupportedStorageError('File upload');
  }

  async get(_path: string): Promise<{ data: Uint8Array; contentType: string } | null> {
    throw new UnsupportedStorageError('File retrieval');
  }

  async delete(_path: string): Promise<boolean> {
    throw new UnsupportedStorageError('File deletion');
  }

  async getUrl(_path: string): Promise<string> {
    throw new UnsupportedStorageError('File URL generation');
  }
}

/**
 * Local filesystem storage provider for development or deployments with mounted persistent volumes.
 */
export class LocalStorageProvider implements FileStorageProvider {
  readonly name = 'local-storage';
  readonly rootDir: string;
  readonly publicBaseUrl: string;

  constructor(options: { rootDir?: string; publicBaseUrl?: string } = {}) {
    this.rootDir = path.resolve(options.rootDir || process.env.STORAGE_LOCAL_DIR || './uploads');
    this.publicBaseUrl = (options.publicBaseUrl || '/api/v1/platform/media').replace(/\/+$/, '');
  }

  private resolveSafePath(relPath: string): string {
    const normalized = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
    const absolute = path.resolve(this.rootDir, normalized);
    if (!absolute.startsWith(this.rootDir)) {
      throw new Error(`Invalid storage path traversal: ${relPath}`);
    }
    return absolute;
  }

  async put(params: FileStoragePutParams): Promise<FileStorageResult> {
    const fullPath = this.resolveSafePath(params.path);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, params.data);
    const key = params.path.replace(/\\/g, '/');
    return {
      key,
      publicUrl: `${this.publicBaseUrl}/${key}`,
      sizeBytes: params.data.byteLength,
    };
  }

  async get(relPath: string): Promise<{ data: Uint8Array; contentType: string } | null> {
    const fullPath = this.resolveSafePath(relPath);
    if (!existsSync(fullPath)) return null;
    const data = await fs.readFile(fullPath);
    return { data, contentType: 'application/octet-stream' };
  }

  async delete(relPath: string): Promise<boolean> {
    const fullPath = this.resolveSafePath(relPath);
    try {
      if (existsSync(fullPath)) {
        await fs.unlink(fullPath);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  async getUrl(relPath: string): Promise<string> {
    const key = relPath.replace(/\\/g, '/');
    return `${this.publicBaseUrl}/${key}`;
  }
}

export interface R2StorageOptions {
  accountId?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  bucket?: string;
  endpoint?: string;
  publicUrl?: string;
  apiPublicBaseUrl?: string;
}

function hmacSha256(key: crypto.BinaryLike, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: crypto.BinaryLike): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function encodeRfc3986Path(rawPath: string): string {
  return rawPath
    .split('/')
    .filter((seg) => seg.length > 0)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

/**
 * Cloudflare R2 (S3-compatible) persistent object storage provider using AWS SigV4 + fetch.
 */
export class R2StorageProvider implements FileStorageProvider {
  readonly name = 'cloudflare-r2';
  private readonly accessKeyId: string;
  private readonly secretAccessKey: string;
  private readonly bucket: string;
  private readonly endpointUrl: URL;
  private readonly publicUrl?: string;
  private readonly apiPublicBaseUrl: string;

  constructor(options: R2StorageOptions = {}) {
    const accountId = (options.accountId ?? process.env.R2_ACCOUNT_ID ?? '').trim();
    this.accessKeyId = (options.accessKeyId ?? process.env.R2_ACCESS_KEY_ID ?? '').trim();
    this.secretAccessKey = (
      options.secretAccessKey ??
      process.env.R2_SECRET_ACCESS_KEY ??
      ''
    ).trim();
    this.bucket = (options.bucket ?? process.env.R2_BUCKET ?? '').trim();
    const rawEndpoint = (
      options.endpoint ??
      process.env.R2_ENDPOINT ??
      (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '')
    ).trim();
    const rawPublicUrl = (options.publicUrl ?? process.env.R2_PUBLIC_URL ?? '').trim();
    this.publicUrl = rawPublicUrl ? rawPublicUrl.replace(/\/+$/, '') : undefined;
    this.apiPublicBaseUrl = (options.apiPublicBaseUrl || '/api/v1/platform/media').replace(
      /\/+$/,
      '',
    );

    if (!rawEndpoint || !this.accessKeyId || !this.secretAccessKey || !this.bucket) {
      throw new AppError(
        'Cloudflare R2 storage is misconfigured: R2_ACCOUNT_ID (or R2_ENDPOINT), R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET are required.',
        500,
        'STORAGE_MISCONFIGURED',
      );
    }

    this.endpointUrl = new URL(rawEndpoint);
  }

  private normalizeKey(relPath: string): string {
    const cleaned = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleaned || cleaned.split('/').some((seg) => seg === '..')) {
      throw new Error(`Invalid storage key: ${relPath}`);
    }
    return cleaned;
  }

  private async signedRequest(
    method: 'PUT' | 'GET' | 'DELETE',
    key: string,
    options: { body?: Uint8Array; contentType?: string } = {},
  ): Promise<Response> {
    const encodedKey = encodeRfc3986Path(key);
    const canonicalUri = `/${encodeURIComponent(this.bucket)}/${encodedKey}`;
    const targetUrl = new URL(canonicalUri, this.endpointUrl);

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payload = options.body ?? new Uint8Array(0);
    const payloadHash = sha256Hex(payload);

    const headersToSign: Record<string, string> = {
      host: targetUrl.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };
    if (options.contentType) {
      headersToSign['content-type'] = options.contentType;
    }

    const sortedKeys = Object.keys(headersToSign).sort();
    const canonicalHeaders = sortedKeys.map((k) => `${k}:${headersToSign[k]}\n`).join('');
    const signedHeaders = sortedKeys.join(';');

    const canonicalRequest = [
      method,
      canonicalUri,
      '',
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const scope = `${dateStamp}/auto/s3/aws4_request`;
    const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join(
      '\n',
    );

    const kDate = hmacSha256(`AWS4${this.secretAccessKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, 'auto');
    const kService = hmacSha256(kRegion, 's3');
    const kSigning = hmacSha256(kService, 'aws4_request');
    const signature = crypto
      .createHmac('sha256', kSigning)
      .update(stringToSign, 'utf8')
      .digest('hex');

    const authorization = `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const fetchHeaders: Record<string, string> = {
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      Authorization: authorization,
    };
    if (options.contentType) {
      fetchHeaders['Content-Type'] = options.contentType;
    }

    return fetch(targetUrl, {
      method,
      headers: fetchHeaders,
      body: method === 'PUT' ? Buffer.from(payload) : undefined,
    });
  }

  private buildPublicUrl(key: string): string {
    if (this.publicUrl) {
      return `${this.publicUrl}/${key}`;
    }
    return `${this.apiPublicBaseUrl}/${key}`;
  }

  async put(params: FileStoragePutParams): Promise<FileStorageResult> {
    const key = this.normalizeKey(params.path);
    const res = await this.signedRequest('PUT', key, {
      body: params.data,
      contentType: params.contentType,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new AppError(
        `Cloudflare R2 upload failed (${res.status}): ${detail || res.statusText}`,
        502,
        'STORAGE_UPLOAD_FAILED',
      );
    }
    return {
      key,
      publicUrl: this.buildPublicUrl(key),
      sizeBytes: params.data.byteLength,
    };
  }

  async get(relPath: string): Promise<{ data: Uint8Array; contentType: string } | null> {
    const key = this.normalizeKey(relPath);
    const res = await this.signedRequest('GET', key);
    if (res.status === 404) {
      return null;
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new AppError(
        `Cloudflare R2 retrieval failed (${res.status}): ${detail || res.statusText}`,
        502,
        'STORAGE_RETRIEVAL_FAILED',
      );
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    return {
      data: buf,
      contentType: res.headers.get('content-type') || 'application/octet-stream',
    };
  }

  async delete(relPath: string): Promise<boolean> {
    const key = this.normalizeKey(relPath);
    const res = await this.signedRequest('DELETE', key);
    return res.ok;
  }

  async getUrl(relPath: string): Promise<string> {
    const key = this.normalizeKey(relPath);
    return this.buildPublicUrl(key);
  }
}

export interface SupabaseStorageOptions {
  url?: string;
  serviceRoleKey?: string;
  bucket?: string;
  publicBucket?: boolean;
  apiPublicBaseUrl?: string;
}

/**
 * Supabase Storage persistent object storage provider using REST API + fetch.
 */
export class SupabaseStorageProvider implements FileStorageProvider {
  readonly name = 'supabase-storage';
  private readonly supabaseUrl: string;
  private readonly serviceRoleKey: string;
  private readonly bucket: string;
  private readonly publicBucket: boolean;
  private readonly apiPublicBaseUrl: string;

  constructor(options: SupabaseStorageOptions = {}) {
    const rawUrl = (options.url ?? process.env.SUPABASE_URL ?? '').trim();
    if (rawUrl) {
      const parsed = new URL(rawUrl);
      const normalizedHost = parsed.hostname.replace(/\.storage\.supabase\.co$/i, '.supabase.co');
      this.supabaseUrl = `${parsed.protocol}//${normalizedHost}${parsed.port ? `:${parsed.port}` : ''}`;
    } else {
      this.supabaseUrl = '';
    }
    this.serviceRoleKey = (
      options.serviceRoleKey ??
      process.env.SUPABASE_SERVICE_ROLE_KEY ??
      ''
    ).trim();
    this.bucket = (options.bucket ?? process.env.SUPABASE_STORAGE_BUCKET ?? '').trim();
    this.publicBucket = options.publicBucket ?? process.env.SUPABASE_STORAGE_PUBLIC === 'true';
    this.apiPublicBaseUrl = (options.apiPublicBaseUrl || '/api/v1/platform/media').replace(
      /\/+$/,
      '',
    );

    if (!this.supabaseUrl || !this.serviceRoleKey || !this.bucket) {
      throw new AppError(
        'Supabase Storage is misconfigured: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_STORAGE_BUCKET are required.',
        500,
        'STORAGE_MISCONFIGURED',
      );
    }
  }

  private normalizeKey(relPath: string): string {
    const cleaned = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleaned || cleaned.split('/').some((seg) => seg === '..')) {
      throw new Error(`Invalid storage key: ${relPath}`);
    }
    return cleaned;
  }

  private objectUrl(key: string): string {
    return `${this.supabaseUrl}/storage/v1/object/${encodeURIComponent(this.bucket)}/${encodeRfc3986Path(key)}`;
  }

  private authHeaders(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.serviceRoleKey}`,
      apikey: this.serviceRoleKey,
    };
  }

  private buildPublicUrl(key: string): string {
    if (this.publicBucket) {
      return `${this.supabaseUrl}/storage/v1/object/public/${encodeURIComponent(this.bucket)}/${encodeRfc3986Path(key)}`;
    }
    return `${this.apiPublicBaseUrl}/${key}`;
  }

  async put(params: FileStoragePutParams): Promise<FileStorageResult> {
    const key = this.normalizeKey(params.path);
    const res = await fetch(this.objectUrl(key), {
      method: 'POST',
      headers: {
        ...this.authHeaders(),
        'Content-Type': params.contentType,
        'x-upsert': 'true',
      },
      body: Buffer.from(params.data),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new AppError(
        `Supabase Storage upload failed (${res.status}): ${detail || res.statusText}`,
        502,
        'STORAGE_UPLOAD_FAILED',
      );
    }
    return {
      key,
      publicUrl: this.buildPublicUrl(key),
      sizeBytes: params.data.byteLength,
    };
  }

  async get(relPath: string): Promise<{ data: Uint8Array; contentType: string } | null> {
    const key = this.normalizeKey(relPath);
    const res = await fetch(this.objectUrl(key), {
      method: 'GET',
      headers: this.authHeaders(),
    });
    if (res.status === 404) {
      return null;
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new AppError(
        `Supabase Storage retrieval failed (${res.status}): ${detail || res.statusText}`,
        502,
        'STORAGE_RETRIEVAL_FAILED',
      );
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    return {
      data: buf,
      contentType: res.headers.get('content-type') || 'application/octet-stream',
    };
  }

  async delete(relPath: string): Promise<boolean> {
    const key = this.normalizeKey(relPath);
    const res = await fetch(this.objectUrl(key), {
      method: 'DELETE',
      headers: this.authHeaders(),
    });
    return res.ok;
  }

  async getUrl(relPath: string): Promise<string> {
    const key = this.normalizeKey(relPath);
    return this.buildPublicUrl(key);
  }
}

export const defaultFileStorageProvider = new UnsupportedFileStorageProvider();

let activeStorageProvider: FileStorageProvider | null = null;

export function getStorageProvider(): FileStorageProvider {
  if (activeStorageProvider) {
    return activeStorageProvider;
  }
  const configured = (process.env.STORAGE_PROVIDER || '').trim().toLowerCase();
  if (configured === 'local') {
    activeStorageProvider = new LocalStorageProvider();
    return activeStorageProvider;
  }
  if (configured === 'r2') {
    activeStorageProvider = new R2StorageProvider();
    return activeStorageProvider;
  }
  if (configured === 'supabase') {
    activeStorageProvider = new SupabaseStorageProvider();
    return activeStorageProvider;
  }
  return defaultFileStorageProvider;
}

export function setStorageProvider(provider: FileStorageProvider | null): void {
  activeStorageProvider = provider;
}
