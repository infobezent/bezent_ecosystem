import {
  aiSettingsService,
  type AiSettingsService,
} from '../../../../platform/ai/service/aiSettings.service.js';
import {
  geminiThinkingConfig,
  readGeminiAnswer,
  resolveGeminiModel,
  type GeminiGenerateContentResponse,
} from '../../../../platform/ai/service/aiGemini.js';
import { normalizePhone } from './candidateNormalization.js';

export const RETENTION_PII_FIELDS = [
  'firstName',
  'lastName',
  'email',
  'normalizedEmail',
  'phone',
  'normalizedPhone',
  'location',
  'resumeStorageKey',
  'resumeUrl',
  'resumeFileName',
  'resumeMimeType',
  'resumeSizeBytes',
  'parsedResumeData',
  'summary',
  'referredBy',
  'source',
  'notes',
  'matchReasons',
] as const;

export interface ParsedResumeOutput {
  email: string | null;
  phone: string | null;
  linkedinUrl: string | null;
  experienceYears: number | null;
  skills: string[];
  education: string[];
  summary: string | null;
}

export interface AtsScoreOutput {
  jdMatchScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  matchReasons: string[];
  scoreSource: 'local' | 'gemini';
}

const KNOWN_SKILLS = [
  'TypeScript',
  'JavaScript',
  'React',
  'Node.js',
  'Python',
  'Java',
  'Go',
  'SQL',
  'MySQL',
  'PostgreSQL',
  'MongoDB',
  'Redis',
  'Docker',
  'Kubernetes',
  'AWS',
  'GCP',
  'Azure',
  'GraphQL',
  'REST',
  'HTML',
  'CSS',
  'Tailwind',
  'Next.js',
  'Express',
  'Drizzle',
  'Prisma',
  'Git',
  'CI/CD',
  'Linux',
  'Terraform',
  'Microservices',
  'Figma',
  'Product Management',
  'Agile',
  'Scrum',
];

export function parseResumeTextLocally(text: string): ParsedResumeOutput {
  const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const phoneMatch = text.match(/(?:\+?\d[\d\s\-()]{8,16}\d)/);
  const linkedinMatch = text.match(/https?:\/\/(?:www\.)?linkedin\.com\/in\/[a-zA-Z0-9_-]+/i);

  const expMatch = text.match(
    /(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\s*(?:of)?\s*(?:experience|exp)?/i,
  );
  const experienceYears = expMatch?.[1] ? Math.min(50, Math.max(0, Number(expMatch[1]))) : null;

  const lower = text.toLowerCase();
  const skills = KNOWN_SKILLS.filter((skill) => {
    const escaped = skill.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(lower);
  });

  const educationLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) =>
      /\b(?:B\.?Tech|B\.?E\.?|M\.?Tech|M\.?E\.?|MBA|B\.?Sc|M\.?Sc|BCA|MCA|Bachelor|Master|Ph\.?D|University|Institute)\b/i.test(
        l,
      ),
    )
    .slice(0, 5);

  const nonEmptyLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 20);
  const summary = nonEmptyLines.slice(0, 2).join(' ').slice(0, 400) || null;

  return {
    email: emailMatch ? emailMatch[0].trim().toLowerCase() : null,
    phone: phoneMatch ? normalizePhone(phoneMatch[0]) : null,
    linkedinUrl: linkedinMatch ? linkedinMatch[0] : null,
    experienceYears: Number.isFinite(experienceYears) ? experienceYears : null,
    skills,
    education: educationLines,
    summary,
  };
}

export function scoreCandidateLocally(
  parsed: ParsedResumeOutput,
  rawText: string,
  job: {
    jobTitle: string;
    requiredSkills?: string[] | null;
    experienceMin?: number | null;
  },
): AtsScoreOutput {
  const required = (job.requiredSkills ?? []).map((s) => s.trim()).filter(Boolean);
  const lowerText = rawText.toLowerCase();
  const parsedLower = new Set(parsed.skills.map((s) => s.toLowerCase()));

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const reqSkill of required) {
    const escaped = reqSkill.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const inParsed = parsedLower.has(reqSkill.toLowerCase());
    const inRaw = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(lowerText);
    if (inParsed || inRaw) {
      matchedSkills.push(reqSkill);
    } else {
      missingSkills.push(reqSkill);
    }
  }

  let score = 50;
  const matchReasons: string[] = [];

  if (required.length > 0) {
    const skillRatio = matchedSkills.length / required.length;
    score = Math.round(skillRatio * 75);
    matchReasons.push(
      `Matched ${matchedSkills.length} of ${required.length} required skills for ${job.jobTitle}.`,
    );
  } else {
    score = Math.min(75, 40 + parsed.skills.length * 5);
    matchReasons.push(`Detected ${parsed.skills.length} technical/domain skills in resume.`);
  }

  if (job.experienceMin != null && parsed.experienceYears != null) {
    if (parsed.experienceYears >= job.experienceMin) {
      score += 25;
      matchReasons.push(
        `Experience (${parsed.experienceYears} yrs) meets minimum requirement (${job.experienceMin} yrs).`,
      );
    } else {
      const expRatio = Math.max(0, parsed.experienceYears / Math.max(1, job.experienceMin));
      score += Math.round(expRatio * 20);
      matchReasons.push(
        `Experience (${parsed.experienceYears} yrs) is below minimum (${job.experienceMin} yrs).`,
      );
    }
  } else if (parsed.experienceYears != null) {
    score += 15;
    matchReasons.push(`Detected ${parsed.experienceYears} years of experience.`);
  }

  return {
    jdMatchScore: Math.min(100, Math.max(0, score)),
    matchedSkills,
    missingSkills,
    matchReasons,
    scoreSource: 'local',
  };
}

/**
 * Redacts PII & protected demographic signals (name, email, phone, LinkedIn/URLs,
 * address/location, gender, photo, age/DOB) from the entire resume TEXT BODY
 * before any text is sent to Gemini.
 */
export function redactPiiForGemini(
  text: string,
  candidateMeta: {
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
    phone?: string | null;
    linkedinUrl?: string | null;
    location?: string | null;
  } = {},
): string {
  let redacted = text;

  const fullName = [candidateMeta.firstName, candidateMeta.lastName]
    .filter((p): p is string => Boolean(p && p.trim()))
    .join(' ')
    .trim();

  for (const part of [fullName, candidateMeta.firstName, candidateMeta.lastName]) {
    const trimmed = part?.trim();
    if (trimmed && trimmed.length >= 2) {
      const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      redacted = redacted.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), '[NAME]');
    }
  }

  for (const [val, tag] of [
    [candidateMeta.email, '[EMAIL]'],
    [candidateMeta.phone, '[PHONE]'],
    [candidateMeta.linkedinUrl, '[LINKEDIN]'],
    [candidateMeta.location, '[ADDRESS]'],
  ] as const) {
    const trimmed = val?.trim();
    if (trimmed && trimmed.length >= 3) {
      const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      redacted = redacted.replace(new RegExp(escaped, 'gi'), tag);
    }
  }

  // Redact LinkedIn & generic URLs
  redacted = redacted.replace(/https?:\/\/(?:www\.)?linkedin\.com\/[^\s)\]]+/gi, '[LINKEDIN]');
  redacted = redacted.replace(/https?:\/\/[^\s)\]]+/gi, '[URL]');

  // Redact email & phone patterns
  redacted = redacted.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL]');
  redacted = redacted.replace(/(?:\+?\d[\d\s\-()]{8,16}\d)/g, '[PHONE]');

  // Redact address lines
  redacted = redacted.replace(/^\s*(?:address|residence|location)\s*[:-].*$/gim, '[ADDRESS]');

  // Redact gender & honorific signals
  redacted = redacted.replace(
    /\b(?:gender|sex)\s*[:-]?\s*(?:male|female|non[- ]binary|other|m|f)\b/gi,
    '[GENDER]',
  );
  redacted = redacted.replace(/\b(?:mr\.?|mrs\.?|ms\.?|miss)\b/gi, '[NAME]');

  // Redact age / DOB / photo references
  redacted = redacted.replace(
    /\b(?:dob|date\s*of\s*birth|born\s*on|birth\s*date)\s*[:-]?\s*[^\n,;]{3,30}/gi,
    '[DOB]',
  );
  redacted = redacted.replace(/\b(?:age)\s*[:-]?\s*\d{1,3}\b/gi, '[AGE]');
  redacted = redacted.replace(/\b\d{1,2}\s+years?\s+old\b/gi, '[AGE]');
  redacted = redacted.replace(/\b(?:photo|photograph|headshot|avatar)\b[^\n]{0,40}/gi, '[PHOTO]');

  return redacted;
}

export class AtsScoringService {
  constructor(private readonly aiSettings: AiSettingsService = aiSettingsService) {}

  async scoreCandidate(
    tenantId: string,
    companyId: string,
    params: {
      rawText: string;
      parsed: ParsedResumeOutput;
      candidateNames?: {
        firstName?: string | null;
        lastName?: string | null;
        email?: string | null;
        phone?: string | null;
        location?: string | null;
      };
      job: {
        jobTitle: string;
        requiredSkills?: string[] | null;
        experienceMin?: number | null;
      };
    },
  ): Promise<AtsScoreOutput> {
    const localResult = scoreCandidateLocally(params.parsed, params.rawText, params.job);

    const cfg = await this.aiSettings.resolveRuntimeConfig(tenantId, companyId);
    // strictLocalOnly defaults to true; Gemini only runs when explicitly opted in
    if (!cfg || !cfg.enabled || !cfg.apiKey || cfg.strictLocalOnly) {
      return localResult;
    }

    const sanitizedText = redactPiiForGemini(params.rawText, {
      ...params.candidateNames,
      email: params.candidateNames?.email ?? params.parsed.email,
      phone: params.candidateNames?.phone ?? params.parsed.phone,
      linkedinUrl: params.parsed.linkedinUrl,
    }).slice(0, 12_000);
    const model = resolveGeminiModel(cfg.model);
    const thinking = geminiThinkingConfig(model);
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;

    const prompt = [
      'You are an advisory ATS skill-matching assistant. Evaluate skills and experience against the job requirements.',
      'Return ONLY valid JSON: { "jdMatchScore": number (0-100), "matchedSkills": string[], "missingSkills": string[], "matchReasons": string[] }.',
      `Job Title: ${params.job.jobTitle}`,
      `Required Skills: ${JSON.stringify(params.job.requiredSkills ?? [])}`,
      `Minimum Experience Years: ${params.job.experienceMin ?? 'Not specified'}`,
      `Redacted Resume Text:\n${sanitizedText}`,
    ].join('\n');

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15_000);

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 1024,
            responseMimeType: 'application/json',
            ...(thinking ? { thinkingConfig: thinking } : {}),
          },
        }),
      });

      if (!res.ok) return localResult;

      const data = (await res.json()) as GeminiGenerateContentResponse;
      const { text } = readGeminiAnswer(data);
      if (!text) return localResult;

      const parsedJson = JSON.parse(text) as {
        jdMatchScore?: unknown;
        matchedSkills?: unknown;
        missingSkills?: unknown;
        matchReasons?: unknown;
      };

      const score =
        typeof parsedJson.jdMatchScore === 'number' && Number.isFinite(parsedJson.jdMatchScore)
          ? Math.min(100, Math.max(0, Math.round(parsedJson.jdMatchScore)))
          : localResult.jdMatchScore;

      const toStrArray = (val: unknown, fallback: string[]) =>
        Array.isArray(val)
          ? val.filter((v): v is string => typeof v === 'string').slice(0, 30)
          : fallback;

      return {
        jdMatchScore: score,
        matchedSkills: toStrArray(parsedJson.matchedSkills, localResult.matchedSkills),
        missingSkills: toStrArray(parsedJson.missingSkills, localResult.missingSkills),
        matchReasons: toStrArray(parsedJson.matchReasons, localResult.matchReasons),
        scoreSource: 'gemini',
      };
    } catch {
      return localResult;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}

export const atsScoringService = new AtsScoringService();
