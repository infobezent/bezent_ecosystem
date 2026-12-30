/**
 * The companion's articulated face: what can move, and the SVG geometry it makes.
 * Every shape is sampled at the same points whatever the pose, so any expression
 * morphs into any other. Lengths are units of the 100 × 100 view box.
 */

export interface CompanionPose {
  /* Eyes: half sizes, and the share of the eye each lid covers. */
  eyeW: number;
  eyeH: number;
  /** Makes the right eye larger and the left smaller, as a share. */
  eyeSkew: number;
  eyesY: number;
  upperLid: number;
  lowerLid: number;
  /** Extra upper-lid cover on the right eye only. */
  lidSkew: number;
  /** Slope of the upper lids; positive droops outwards, negative is a glare. */
  lidTilt: number;
  /** Bends the upper lid into a ∪ (closed, at rest) and the lower into a ∩ (beaming). */
  upperArch: number;
  lowerArch: number;
  /** Cross-fades to spirals. */
  swirl: number;

  /* Eyebrows: visibility, slope (positive frowns), height, arch, and the right one's extra lift. */
  brow: number;
  browTilt: number;
  browLift: number;
  browArch: number;
  browRaise: number;

  /* Mouth: half width, smile (−1 to 1), gap in units, and the share of it that opens upwards. */
  mouthW: number;
  mouthCurve: number;
  mouthOpen: number;
  mouthLip: number;
  /** Lifts the right corner; a wave makes it queasy. */
  mouthSkew: number;
  mouthWave: number;
  mouthY: number;

  blush: number;

  /* Gaze: how strongly it follows the pointer (negative looks away), plus its own offset. */
  gazeWeight: number;
  gazeX: number;
  gazeY: number;

  /* Body language. Up is negative; turn swings the face round, squash is negative when tall. */
  headX: number;
  headY: number;
  headTilt: number;
  headTurn: number;
  headScale: number;
  headSquash: number;

  glow: number;
}

export const POSE_KEYS: readonly (keyof CompanionPose)[] = [
  'eyeW',
  'eyeH',
  'eyeSkew',
  'eyesY',
  'upperLid',
  'lowerLid',
  'lidSkew',
  'lidTilt',
  'upperArch',
  'lowerArch',
  'swirl',
  'brow',
  'browTilt',
  'browLift',
  'browArch',
  'browRaise',
  'mouthW',
  'mouthCurve',
  'mouthOpen',
  'mouthLip',
  'mouthSkew',
  'mouthWave',
  'mouthY',
  'blush',
  'gazeWeight',
  'gazeX',
  'gazeY',
  'headX',
  'headY',
  'headTilt',
  'headTurn',
  'headScale',
  'headSquash',
  'glow',
];

/**
 * What a face means rather than how loudly it says it: a sleeper's eyes are shut
 * at any intensity. Everything else is exaggeration and scales with intensity.
 */
export const MEANING: ReadonlySet<keyof CompanionPose> = new Set<keyof CompanionPose>([
  'upperLid',
  'lowerLid',
  'lidSkew',
  'upperArch',
  'lowerArch',
  'swirl',
  'brow',
  'mouthCurve',
  'blush',
  'gazeWeight',
  'gazeX',
  'gazeY',
  'glow',
]);

export type Side = -1 | 1;

export const FACE = {
  centerX: 50,
  centerY: 51,
  halfWidth: 30,
  halfHeight: 21,
  radius: 17,
} as const;
export const EYE = { offsetX: 13, offsetY: -3 } as const;
export const MOUTH_Y = 11;

const EYE_STEPS = 24;
const MOUTH_STEPS = 20;
/** How far the ends of a half-drawn lid follow the eyeball round, as a share of its height. */
const LID_WRAP = 0.4;
/** A shut eye is still a visible line, drawn this far down the eye. */
const CLOSED_LINE = 1.4;
const CLOSED_AT = 0.7;

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const round = (value: number) => Math.round(value * 100) / 100;

function closedPath(top: string[], bottom: string[]): string {
  return `M${[...top, ...bottom.reverse()].join('L')}Z`;
}

export function eyeSize(side: Side, pose: CompanionPose): { w: number; h: number } {
  const scale = 1 + side * pose.eyeSkew;
  return { w: Math.max(1, pose.eyeW * scale), h: Math.max(1, pose.eyeH * scale) };
}

/** Outline of the visible part of an eye, centred on it. `blink` closes it further. */
export function eyePath(side: Side, pose: CompanionPose, blink = 0): string {
  const { w, h } = eyeSize(side, pose);
  const upper = clamp(Math.max(pose.upperLid + (side === 1 ? pose.lidSkew : 0), blink), 0, 1);
  const lower = clamp(pose.lowerLid, 0, 1);
  const slope = Math.tan((pose.lidTilt * Math.PI) / 180) * side * (1 - blink);
  const upperArch = Math.max(pose.upperArch, blink * 0.35) - LID_WRAP * Math.sin(upper * Math.PI);
  // Cheeks pushed up by a smile bend the lower lid the other way.
  const smile = Math.min(1, pose.lowerArch / 0.4);
  const lowerArch = pose.lowerArch - LID_WRAP * Math.sin(lower * Math.PI) * (1 - smile);
  // Superellipse exponent: tall eyes are soft lozenges, wide open ones true circles.
  const roundness = 2 + 0.5 * clamp((h / w - 1) / 0.4, 0, 1);

  // The last of the closing brings the rest of the eye up to the lid.
  const shut = clamp((upper - 0.75) / 0.25, 0, 1);
  const lidAt = -h + upper * (1 + CLOSED_AT) * h;
  const gap = (Math.min(h, h - lower * 2 * h) - lidAt) * (1 - shut);
  const line = CLOSED_LINE * clamp(1.5 - gap / (CLOSED_LINE * 2), 0, 1);

  const top: string[] = [];
  const bottom: string[] = [];
  for (let i = 0; i <= EYE_STEPS; i += 1) {
    const u = (i / EYE_STEPS) * 2 - 1;
    const x = u * w;
    const rim = h * (1 - Math.abs(u) ** roundness) ** (1 / roundness);
    const lid = lidAt + slope * x - upperArch * h * u * u;
    const cheek = h - lower * 2 * h + lowerArch * h * u * u;
    let y1 = Math.max(-rim, lid);
    let y2 = Math.min(rim, cheek);
    y2 += (y1 - y2) * shut;
    if (y2 - y1 < line) {
      // Lids that meet follow the upper one, which is what moved.
      const middle = Math.max(-rim, Math.min(lid, cheek));
      y1 = middle - line / 2;
      y2 = middle + line / 2;
    }
    top.push(`${round(x)} ${round(y1)}`);
    bottom.push(`${round(x)} ${round(y2)}`);
  }
  return closedPath(top, bottom);
}

/** Outline of the mouth, from a single line to a wide open shout. */
export function mouthPath(pose: CompanionPose): string {
  const w = Math.max(1, pose.mouthW);
  const open = Math.max(0, pose.mouthOpen);
  const top: string[] = [];
  const bottom: string[] = [];
  for (let i = 0; i <= MOUTH_STEPS; i += 1) {
    const u = (i / MOUTH_STEPS) * 2 - 1;
    const line =
      pose.mouthCurve * 4.6 * (0.5 - u * u) -
      pose.mouthSkew * u * 2.4 +
      pose.mouthWave * Math.sin(u * Math.PI * 1.7) * 1.8;
    const gap = open * Math.sqrt(1 - u * u);
    top.push(`${round(u * w)} ${round(line - gap * pose.mouthLip)}`);
    bottom.push(`${round(u * w)} ${round(line + gap * (1 - pose.mouthLip))}`);
  }
  return closedPath(top, bottom);
}

export function browPath(pose: CompanionPose): string {
  const ends = round(pose.browArch * 1.2);
  return `M-6 ${ends}Q0 ${round(-pose.browArch * 2.4)} 6 ${ends}`;
}
