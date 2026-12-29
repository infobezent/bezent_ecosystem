import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { extractResumeTextInIsolatedWorker } from '../recruitment/service/resumeParseWorker.service.js';

const RESUME_TEXT = 'Senior developer with six years of TypeScript';

function buildPdf(text: string): Buffer {
  const stream = `BT /F1 12 Tf 72 700 Td (${text}) Tj ET`;
  const objects = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    `<</Length ${stream.length}>>stream\n${stream}\nendstream`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj${object}endobj\n`;
    return offset;
  });
  const xref = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  return Buffer.from(
    `${body}xref\n0 6\n0000000000 65535 f \n${xref}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${body.length}\n%%EOF`,
    'latin1',
  );
}

describe('resume extraction worker', () => {
  let tempDir: string;
  let guardedWorkerPath: string;

  beforeAll(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bezent-resume-worker-'));
    guardedWorkerPath = path.join(tempDir, 'guarded.worker.mjs');
    const realWorkerUrl = new URL(
      '../recruitment/service/resumeExtract.worker.mjs',
      import.meta.url,
    );
    // Runs the real worker, but reports a failure as soon as any native addon is loaded.
    await fs.writeFile(
      guardedWorkerPath,
      `import { parentPort } from 'node:worker_threads';
process.dlopen = (_module, filename) => {
  parentPort.postMessage({ ok: false, error: 'native addon loaded: ' + filename });
  throw new Error('native addon blocked by test');
};
await import(${JSON.stringify(realWorkerUrl.href)});
`,
    );
  });

  afterAll(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('extracts text from a valid PDF', async () => {
    await expect(
      extractResumeTextInIsolatedWorker(buildPdf(RESUME_TEXT), 'application/pdf', 'cv.pdf'),
    ).resolves.toBe(RESUME_TEXT);
  });

  // A native addon unloading with the worker thread can crash the whole API process on Windows.
  it('never loads a native addon while parsing a PDF', async () => {
    await expect(
      extractResumeTextInIsolatedWorker(buildPdf(RESUME_TEXT), 'application/pdf', 'cv.pdf', {
        workerPathOverride: guardedWorkerPath,
      }),
    ).resolves.toBe(RESUME_TEXT);
  });
});
