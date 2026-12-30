import { inflateSync } from 'node:zlib';

/** One page's drawing commands are far below this; anything larger is not a policy page. */
const MAX_STREAM_BYTES = 8 * 1024 * 1024;
/** Limits for the whole file, so a crafted PDF cannot hold up the server. */
const MAX_TOTAL_BYTES = 32 * 1024 * 1024;
const MAX_TEXT_CHARS = 500_000;
/** Spacing in a TJ array wider than this (thousandths of an em) separates two words. */
const WORD_GAP = 200;

/** Decodes an ASCII85 stream, a text-safe wrapper many report generators put around zlib data. */
function decodeAscii85(src: string): Buffer {
  const out: number[] = [];
  let group: number[] = [];
  const flush = (size: number) => {
    const n = group.reduce((total, digit) => total * 85 + digit, 0);
    out.push(...[(n / 2 ** 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].slice(0, size));
    group = [];
  };
  for (const char of src) {
    if (char === '~') break;
    if (char === 'z' && group.length === 0) {
      out.push(0, 0, 0, 0);
      continue;
    }
    const digit = char.charCodeAt(0) - 33;
    if (digit < 0 || digit > 84) continue;
    group.push(digit);
    if (group.length === 5) flush(4);
  }
  if (group.length > 1) {
    const size = group.length - 1;
    while (group.length < 5) group.push(84);
    flush(size);
  }
  return Buffer.from(out);
}

function decodeStream(data: Buffer, dictionary: string): string | null {
  try {
    const bytes = /\/(?:ASCII85Decode|A85)\b/.test(dictionary)
      ? decodeAscii85(data.toString('latin1'))
      : data;
    return /\/(?:FlateDecode|Fl)\b/.test(dictionary)
      ? inflateSync(bytes, { maxOutputLength: MAX_STREAM_BYTES }).toString('latin1')
      : bytes.toString('latin1');
  } catch {
    // An image, a font or a damaged stream: it holds no text we can read.
    return null;
  }
}

const ESCAPES: Record<string, string> = { n: ' ', r: ' ', t: ' ', b: '', f: '' };

function decodeLiteral(literal: string): string {
  return literal
    .replace(/\\(?:([0-7]{1,3})|(\r\n|[\s\S]))/g, (_all, octal?: string, char?: string) => {
      if (octal) return String.fromCharCode(parseInt(octal, 8) & 255);
      if (!char || char === '\n' || char.startsWith('\r')) return '';
      return ESCAPES[char] ?? char;
    })
    .replace(/[^\x20-\x7e\xa0-\xff]/g, '');
}

/** Position of the bracket that closes the literal opened at `start`, or -1. */
function findLiteralEnd(content: string, start: number): number {
  let depth = 0;
  for (let i = start; i < content.length; i++) {
    const char = content[i];
    if (char === '\\') i++;
    else if (char === '(') depth++;
    else if (char === ')' && --depth === 0) return i;
  }
  return -1;
}

/** The text drawn by one page: one line per text block, with wrapped lines joined. */
function readTextBlocks(content: string): string[] {
  const token = /[()[\]]|-?\d*\.?\d+|\b(?:BT|ET|Td|TD|Tm)\b|T\*|['"]/g;
  const blocks: string[] = [];
  let line = '';
  let inBlock = false;
  let inArray = false;
  for (let m = token.exec(content); m; m = token.exec(content)) {
    const part = m[0];
    if (part === '(') {
      const end = findLiteralEnd(content, m.index);
      if (end === -1) break;
      if (inBlock) line += decodeLiteral(content.slice(m.index + 1, end));
      token.lastIndex = end + 1;
    } else if (part === 'BT') {
      inBlock = true;
      line = '';
    } else if (part === 'ET') {
      if (line.trim()) blocks.push(line.replace(/\s+/g, ' ').trim());
      inBlock = false;
    } else if (!inBlock) {
      continue;
    } else if (part === '[' || part === ']') {
      inArray = part === '[';
    } else if (/^-?[\d.]/.test(part)) {
      if (inArray && Number(part) < -WORD_GAP) line += ' ';
    } else {
      line += ' ';
    }
  }
  return blocks;
}

/** Some generators draw every line as its own block; put a sentence split that way back together. */
function joinSplitSentences(blocks: readonly string[]): string {
  let text = '';
  for (const block of blocks) {
    const continues = /^[a-z]/.test(block) || (/[a-z,]$/.test(text) && /^\d+\s/.test(block));
    text += text ? (continues ? ` ${block}` : `\n${block}`) : block;
    if (text.length > MAX_TEXT_CHARS) break;
  }
  return text;
}

/**
 * Reads the text of a policy PDF on this server, without a PDF library (ADR-026
 * keeps `pdfjs-dist` out of the request path). Returns null when the text cannot
 * be read, as in a scan or a PDF whose fonts use their own character codes.
 */
export function readPolicyPdfText(fileBase64: string): string | null {
  const file = Buffer.from(fileBase64, 'base64');
  const raw = file.toString('latin1');
  if (/\/Encrypt\b/.test(raw)) return null;

  const blocks: string[] = [];
  let codedStrings = 0;
  let cursor = 0;
  let totalBytes = 0;
  while (totalBytes < MAX_TOTAL_BYTES) {
    const start = raw.indexOf('stream', cursor);
    if (start === -1) break;
    const dataStart =
      start + 6 + (/^(?:\r\n|\n|\r)/.exec(raw.slice(start + 6, start + 8))?.[0].length ?? 0);
    const end = raw.indexOf('endstream', dataStart);
    if (end === -1) break;
    const dictionary =
      raw
        .slice(Math.max(cursor, start - 2000), start)
        .split(' obj')
        .pop() ?? '';
    const content = decodeStream(file.subarray(dataStart, end), dictionary);
    totalBytes += content?.length ?? 0;
    if (content && /\bBT\b/.test(content) && /\bET\b/.test(content)) {
      blocks.push(...readTextBlocks(content));
      codedStrings += content.match(/<[0-9A-Fa-f\s]{4,}>/g)?.length ?? 0;
    }
    cursor = end + 9;
  }

  const text = joinSplitSentences(blocks);
  const words = text.match(/[A-Za-z]{2,}/g)?.length ?? 0;
  // Mostly coded strings means the readable part is a fragment, and a setting read from it misleads.
  return words < 3 || codedStrings > words ? null : text;
}
