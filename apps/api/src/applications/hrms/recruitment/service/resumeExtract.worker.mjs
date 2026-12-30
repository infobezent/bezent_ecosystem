import { Buffer } from 'node:buffer';
import { createRequire } from 'node:module';
import { parentPort, workerData } from 'node:worker_threads';
import { inflateRawSync } from 'node:zlib';

const ZIP_EOCD_SIG = 0x06054b50;
const ZIP_CD_SIG = 0x02014b50;
const ZIP_LOCAL_SIG = 0x04034b50;
const DOCX_MAX_ENTRIES = 250;
const DOCX_MAX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024;

function extractDocxText(buffer, maxLength) {
  if (buffer.length < 22) {
    throw new Error('Invalid DOCX archive: file is truncated');
  }
  const minOffset = Math.max(0, buffer.length - (65_535 + 22));
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === ZIP_EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid DOCX archive: missing ZIP central directory');
  }

  const entryCount = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (entryCount > DOCX_MAX_ENTRIES) {
    throw new Error(
      `DOCX rejected: archive contains too many entries (${entryCount} > ${DOCX_MAX_ENTRIES})`,
    );
  }
  if (cdOffset + cdSize > eocdOffset || cdOffset > buffer.length) {
    throw new Error('Invalid DOCX archive: corrupt central directory bounds');
  }

  let cursor = cdOffset;
  let totalUncompressed = 0;
  let xmlContent = null;

  for (let i = 0; i < entryCount && cursor + 46 <= cdOffset + cdSize; i++) {
    if (buffer.readUInt32LE(cursor) !== ZIP_CD_SIG) {
      throw new Error('Invalid DOCX archive: malformed central directory entry');
    }
    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > DOCX_MAX_UNCOMPRESSED_BYTES) {
      throw new Error('DOCX rejected: uncompressed size exceeds 25 MB limit (zip-bomb protection)');
    }

    const entryName = buffer.toString('utf8', cursor + 46, cursor + 46 + nameLen);
    cursor += 46 + nameLen + extraLen + commentLen;

    if (entryName === 'word/document.xml') {
      if (
        localHeaderOffset + 30 > buffer.length ||
        buffer.readUInt32LE(localHeaderOffset) !== ZIP_LOCAL_SIG
      ) {
        throw new Error('Corrupt DOCX archive: invalid local file header');
      }
      const lfNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
      const lfExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lfNameLen + lfExtraLen;
      const dataEnd = dataStart + compressedSize;
      if (dataEnd > buffer.length) {
        throw new Error('Corrupt DOCX archive: truncated entry data');
      }
      const rawSlice = buffer.subarray(dataStart, dataEnd);
      if (compressionMethod === 0) {
        xmlContent = rawSlice.toString('utf8');
      } else if (compressionMethod === 8) {
        xmlContent = inflateRawSync(rawSlice).toString('utf8');
      } else {
        throw new Error(`Unsupported DOCX compression method: ${compressionMethod}`);
      }
    }
  }

  if (!xmlContent) {
    throw new Error('Invalid DOCX archive: missing word/document.xml');
  }

  const textParts = [];
  for (const match of xmlContent.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)) {
    const raw = match[1] ?? '';
    const decoded = raw
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");
    if (decoded) textParts.push(decoded);
  }

  return textParts.join(' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

/**
 * Stops pdfjs-dist from loading its optional native dependency @napi-rs/canvas (Skia).
 *
 * pdfjs requires it on import, only to polyfill the drawing globals below. Text extraction
 * never draws. When this worker exits, Node unloads the native library again, and on Windows
 * that intermittently kills the whole API process with an access violation (0xC0000005):
 * resourceLimits, 'error' handlers and try/catch cannot contain a native crash.
 *
 * Must run before pdfjs is imported. require.cache is per thread, so only this worker is affected.
 */
function blockNativeCanvas() {
  const pdfjsRequire = createRequire(import.meta.resolve('pdfjs-dist/legacy/build/pdf.mjs'));
  let canvasPath;
  try {
    canvasPath = pdfjsRequire.resolve('@napi-rs/canvas');
  } catch {
    return; // Optional dependency not installed: nothing to block.
  }
  pdfjsRequire.cache[canvasPath] = {
    id: canvasPath,
    filename: canvasPath,
    loaded: true,
    exports: {
      DOMMatrix: class DOMMatrix {},
      ImageData: class ImageData {},
      Path2D: class Path2D {},
    },
  };
}

async function extractPdfText(data, maxPages, maxLength) {
  blockNativeCanvas();
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(data),
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
    verbosity: 0,
  });

  const doc = await loadingTask.promise;
  try {
    const pageLimit = Math.min(doc.numPages, maxPages);
    const pages = [];
    let totalLen = 0;

    for (let pageNum = 1; pageNum <= pageLimit; pageNum++) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      const line = content.items
        .map((item) => item.str ?? '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (line) {
        pages.push(line);
        totalLen += line.length;
        if (totalLen >= maxLength) break;
      }
    }

    return pages.join('\n').slice(0, maxLength).trim();
  } finally {
    await doc.destroy().catch(() => {});
  }
}

async function run() {
  const { data, mimeType, fileName, maxPages, maxLength } = workerData;
  const buf = Buffer.from(data);
  const isDocx =
    String(mimeType || '').includes('wordprocessingml') ||
    String(fileName || '')
      .toLowerCase()
      .endsWith('.docx');

  const text = isDocx
    ? extractDocxText(buf, maxLength)
    : await extractPdfText(buf, maxPages, maxLength);

  parentPort?.postMessage({ ok: true, text });
}

run().catch((err) => {
  parentPort?.postMessage({
    ok: false,
    error: err instanceof Error ? err.message : String(err),
  });
});
