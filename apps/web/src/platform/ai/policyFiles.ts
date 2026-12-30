import type { SetupPlanFile } from './aiAssistantApi';

/** The API takes this many policies in one plan. */
export const AI_SETUP_MAX_FILES = 15;

const isPdf = (file: File) =>
  file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';

/** A Word file is a compressed archive; reading it as text gives nonsense. */
const isWord = (file: File) => /\.docx?$/i.test(file.name);

/** Characters that would change the text into something the reader cannot match. */
const cleanText = (text: string) => text.replace(/[^\x20-\x7E\r\n\t]/g, ' ');

export async function toBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

/** A file in the form the plan API reads. One we cannot read is sent empty, so the plan says so. */
export async function toPlanFile(file: File): Promise<SetupPlanFile> {
  if (isPdf(file)) return { name: file.name, fileBase64: await toBase64(file) };
  return { name: file.name, text: isWord(file) ? '' : cleanText(await file.text()) };
}
