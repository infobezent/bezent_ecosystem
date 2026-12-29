import type { SavedReusableBlock, TemplateBlock, UploadedStudioAsset } from '../types';

const ASSETS_STORAGE_KEY = 'bezent_studio_uploaded_assets_v1';
const SAVED_BLOCKS_STORAGE_KEY = 'bezent_studio_saved_blocks_v1';

function readStorageJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStorageJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadStudioAssets(): UploadedStudioAsset[] {
  const list = readStorageJson<UploadedStudioAsset[]>(ASSETS_STORAGE_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveStudioAsset(asset: UploadedStudioAsset): UploadedStudioAsset[] {
  const existing = loadStudioAssets().filter((item) => item.id !== asset.id);
  const next = [asset, ...existing].slice(0, 30);
  writeStorageJson(ASSETS_STORAGE_KEY, next);
  return next;
}

export function deleteStudioAsset(assetId: string): UploadedStudioAsset[] {
  const next = loadStudioAssets().filter((item) => item.id !== assetId);
  writeStorageJson(ASSETS_STORAGE_KEY, next);
  return next;
}

export function loadSavedReusableBlocks(): SavedReusableBlock[] {
  const list = readStorageJson<SavedReusableBlock[]>(SAVED_BLOCKS_STORAGE_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveReusableBlock(
  name: string,
  block: TemplateBlock,
  category: SavedReusableBlock['category'] = 'custom',
): SavedReusableBlock[] {
  const cleanBlock = JSON.parse(JSON.stringify(block)) as TemplateBlock;
  const entry: SavedReusableBlock = {
    id: `saved_${Date.now().toString(36)}`,
    name: name.trim() || 'Saved Section',
    category,
    block: cleanBlock,
    createdAt: new Date().toISOString(),
  };
  const next = [entry, ...loadSavedReusableBlocks()].slice(0, 25);
  writeStorageJson(SAVED_BLOCKS_STORAGE_KEY, next);
  return next;
}

export function deleteSavedReusableBlock(id: string): SavedReusableBlock[] {
  const next = loadSavedReusableBlocks().filter((b) => b.id !== id);
  writeStorageJson(SAVED_BLOCKS_STORAGE_KEY, next);
  return next;
}

export type ProcessedTemplateFile =
  | { kind: 'image'; name: string; dataUrl: string; sizeBytes: number }
  | { kind: 'text'; name: string; content: string; sizeBytes: number };

const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|svg)$/i;
const TEXT_EXT_RE = /\.(txt|md)$/i;

async function readFileAsDataUrl(file: File): Promise<string | null> {
  if (typeof FileReader !== 'undefined') {
    return new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]!);
    }
    return `data:${file.type || 'image/png'};base64,${btoa(binary)}`;
  } catch {
    return null;
  }
}

async function readFileAsText(file: File): Promise<string | null> {
  if (typeof file.text === 'function') {
    try {
      return await file.text();
    } catch {
      return null;
    }
  }
  if (typeof FileReader !== 'undefined') {
    return new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsText(file);
    });
  }
  return null;
}

/**
 * Validates and reads dropped or selected files (images up to 2 MB, text/markdown up to 512 KB).
 */
export async function readDroppedTemplateFiles(
  fileList: FileList | File[],
): Promise<{ items: ProcessedTemplateFile[]; errors: string[] }> {
  const files = Array.from(fileList);
  const items: ProcessedTemplateFile[] = [];
  const errors: string[] = [];

  for (const file of files) {
    const cleanName = file.name.replace(/\.[^.]+$/, '') || 'Uploaded file';
    const isImage = file.type.startsWith('image/') || IMAGE_EXT_RE.test(file.name);
    const isText =
      file.type === 'text/plain' || file.type === 'text/markdown' || TEXT_EXT_RE.test(file.name);

    if (isImage) {
      if (file.size > 2 * 1024 * 1024) {
        errors.push(`"${file.name}" exceeds the 2 MB image size limit.`);
        continue;
      }
      const dataUrl = await readFileAsDataUrl(file);
      if (dataUrl) {
        items.push({ kind: 'image', name: cleanName, dataUrl, sizeBytes: file.size });
      } else {
        errors.push(`Could not read "${file.name}".`);
      }
      continue;
    }

    if (isText) {
      if (file.size > 512 * 1024) {
        errors.push(`"${file.name}" exceeds the 512 KB text file limit.`);
        continue;
      }
      const content = await readFileAsText(file);
      if (content !== null) {
        items.push({ kind: 'text', name: cleanName, content, sizeBytes: file.size });
      } else {
        errors.push(`Could not read "${file.name}".`);
      }
      continue;
    }

    errors.push(
      `Unsupported file "${file.name}". Drop PNG, JPG, SVG, WebP images or TXT/MD files.`,
    );
  }

  return { items, errors };
}
