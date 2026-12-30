/**
 * The BEZENT AI companion's expression model: pure data and maths, no DOM.
 * `companionEngine` animates it and `AiCompanion` draws it.
 * Lengths are SVG units in the character's 100 × 100 view box.
 */

import { COMPANION_CONFIG as CONFIG } from './companionConfig';
import { POSE_KEYS, type CompanionPose } from './companionFace';

/** What the assistant is doing; supplied by the host. */
export type CompanionActivity =
  'idle' | 'attentive' | 'thinking' | 'responding' | 'success' | 'error';

/** Everything the face can show; each has a pose below and may have effects in the CSS. */
export type CompanionExpression =
  | CompanionActivity
  | 'hovered'
  | 'curious'
  | 'happy'
  | 'laughing'
  | 'excited'
  | 'smug'
  | 'staring'
  | 'suspicious'
  | 'confused'
  | 'dizzy'
  | 'annoyed'
  | 'angry'
  | 'furious'
  | 'sulking'
  | 'eyeroll'
  | 'embarrassed'
  | 'awkward'
  | 'shocked'
  | 'bored'
  | 'yawning'
  | 'sleepy'
  | 'sleeping'
  | 'tugged'
  | 'strained'
  | 'screaming'
  | 'raging'
  | 'unimpressed'
  | 'tuning'
  | 'twinkling';

/** The kinds of moment in `CONFIG.intensity`. */
export type IntensityLevel = 'idle' | 'hover' | 'play' | 'strong';

/** How strongly an expression is shown when no behaviour says otherwise. */
export function defaultLevel(expression: CompanionExpression): IntensityLevel {
  switch (expression) {
    case 'success':
    case 'error':
      return 'play';
    case 'hovered':
    case 'attentive':
    case 'thinking':
    case 'responding':
      return 'hover';
    default:
      return 'idle';
  }
}

export type RestStage = 'awake' | 'bored' | 'sleepy' | 'sleeping';

export interface CompanionSituation {
  activity: CompanionActivity;
  /** The face of being pulled, or of springing back. */
  pulled: CompanionExpression | null;
  /** The current step of the behaviour being acted out, if any. */
  acting: CompanionExpression | null;
  hovered: boolean;
  rest: RestStage;
}

/** Activities that always show, whatever the user does around the companion. */
export function isBusy(activity: CompanionActivity): boolean {
  return activity !== 'idle' && activity !== 'attentive';
}

/** Work > being pulled > behaviour > sleep > hover > drowsiness > resting. Behaviours rank among themselves. */
export function resolveExpression(situation: CompanionSituation): CompanionExpression {
  const { activity, pulled, acting, hovered, rest } = situation;
  if (isBusy(activity)) return activity;
  if (pulled) return pulled;
  if (acting) return acting;
  if (rest === 'sleeping') return rest;
  if (hovered) return 'hovered';
  return rest === 'awake' ? activity : rest;
}

/** How drowsy the companion is after `elapsed` ms without company. */
export function restStage(elapsed: number): RestStage {
  const { bored, sleepy, asleep } = CONFIG.rest;
  if (elapsed >= asleep) return 'sleeping';
  if (elapsed >= sleepy) return 'sleepy';
  return elapsed >= bored ? 'bored' : 'awake';
}

const RESTING: CompanionPose = {
  eyeW: 4.8,
  eyeH: 7.2,
  eyeSkew: 0,
  eyesY: 0,
  upperLid: 0.06,
  lowerLid: 0,
  lidSkew: 0,
  lidTilt: 0,
  upperArch: 0,
  lowerArch: 0,
  swirl: 0,
  brow: 0,
  browTilt: 0,
  browLift: 0,
  browArch: 0.6,
  browRaise: 0,
  mouthW: 5.5,
  mouthCurve: 0.55,
  mouthOpen: 0,
  mouthLip: 0.2,
  mouthSkew: 0,
  mouthWave: 0,
  mouthY: 0,
  blush: 0,
  gazeWeight: 1,
  gazeX: 0,
  gazeY: 0,
  headX: 0,
  headY: 0,
  headTilt: 0,
  headTurn: 0,
  headScale: 1,
  headSquash: 0,
  glow: 0.6,
};

const pose = (changes: Partial<CompanionPose>): CompanionPose => ({ ...RESTING, ...changes });

/** Joyful ∩ eyes over raised cheeks. */
const BEAMING: Partial<CompanionPose> = {
  eyeW: 7,
  eyeH: 6,
  eyesY: -0.5,
  upperLid: 0,
  lowerLid: 0.6,
  lowerArch: 0.95,
  blush: 0.25,
  gazeWeight: 0.4,
  glow: 0.85,
};

/** The held face of each expression at full intensity; `companionActing` adds the movement. */
export const COMPANION_POSES: Record<CompanionExpression, CompanionPose> = {
  idle: RESTING,
  hovered: pose({
    upperLid: 0,
    lowerLid: 0.16,
    lowerArch: 0.36,
    eyeW: 5.4,
    mouthW: 8,
    mouthCurve: 0.95,
    blush: 0.12,
    glow: 1,
  }),
  attentive: pose({ upperLid: 0, eyeW: 5.2, eyeH: 7.6, mouthW: 6, mouthCurve: 0.7, glow: 0.85 }),
  thinking: pose({
    upperLid: 0.1,
    lidSkew: 0.18,
    brow: 0.9,
    browRaise: 2,
    mouthW: 3.6,
    mouthCurve: 0,
    mouthSkew: 0.5,
    gazeWeight: 0.15,
    gazeX: 4,
    gazeY: -4,
    headTilt: 4,
    glow: 0.8,
  }),
  responding: pose({ upperLid: 0, eyeW: 5.2, mouthCurve: 0.6, glow: 0.95 }),
  success: pose({ ...BEAMING, mouthW: 8, mouthCurve: 1, headY: -1.5 }),
  error: pose({
    upperLid: 0.08,
    lidTilt: 12,
    lidSkew: 0.12,
    brow: 1,
    browTilt: -18,
    browRaise: 1.5,
    mouthW: 5,
    mouthCurve: -0.55,
    mouthSkew: 0.4,
    headTilt: 4,
    glow: 0.55,
  }),

  curious: pose({
    upperLid: 0,
    lidSkew: 0,
    eyeSkew: 0.14,
    brow: 1,
    browRaise: 3.5,
    browArch: 1,
    mouthW: 4.2,
    mouthCurve: 0.5,
    mouthSkew: 0.6,
    headTilt: 8,
    headScale: 1.05,
    glow: 0.85,
  }),
  happy: pose({ ...BEAMING, mouthW: 9, mouthCurve: 1, headY: -1.5 }),
  laughing: pose({
    ...BEAMING,
    eyeW: 7.6,
    lowerLid: 0.7,
    lowerArch: 1.05,
    eyesY: -2.5,
    mouthW: 11,
    mouthCurve: 1.15,
    mouthY: -0.5,
    blush: 0.35,
  }),
  excited: pose({
    eyeW: 6.6,
    eyeH: 8.4,
    upperLid: 0,
    brow: 0.8,
    browLift: 1.5,
    browArch: 1.2,
    mouthW: 8.5,
    mouthCurve: 1.05,
    blush: 0.18,
    headY: -2,
    glow: 1,
  }),
  smug: pose({
    upperLid: 0.4,
    lowerLid: 0.12,
    brow: 1,
    browLift: -1.5,
    browRaise: 3,
    mouthW: 6.5,
    mouthCurve: 0.45,
    mouthSkew: 1.3,
    gazeWeight: 0.5,
    headTilt: -5,
    headY: -1.5,
  }),
  staring: pose({
    upperLid: 0,
    eyeH: 7.8,
    brow: 1,
    browRaise: 3,
    browLift: -1,
    mouthW: 4.5,
    mouthCurve: 0.1,
    headScale: 1.09,
    glow: 0.9,
  }),
  suspicious: pose({
    upperLid: 0.18,
    lidSkew: 0.3,
    lowerLid: 0.12,
    eyeSkew: -0.08,
    brow: 1,
    browTilt: 6,
    browLift: 0.5,
    browRaise: -4,
    mouthW: 4.6,
    mouthCurve: -0.1,
    mouthSkew: -1,
    headTurn: -3,
    headTilt: -4,
    gazeX: -3.5,
  }),
  confused: pose({
    upperLid: 0,
    eyeSkew: 0.24,
    brow: 1,
    browTilt: -10,
    browRaise: 3,
    mouthW: 5,
    mouthCurve: -0.15,
    mouthWave: 0.8,
    headTilt: 7,
  }),
  dizzy: pose({
    eyeW: 7,
    eyeH: 7,
    swirl: 1,
    brow: 0.9,
    browTilt: -14,
    mouthW: 7,
    mouthCurve: 0,
    mouthWave: 1.4,
    gazeWeight: 0,
  }),
  annoyed: pose({
    upperLid: 0.48,
    lidTilt: -8,
    brow: 1,
    browTilt: 9,
    browLift: -5,
    browArch: 0,
    mouthW: 6.5,
    mouthCurve: -0.12,
    gazeWeight: 0.7,
    headTilt: -3,
    headY: -1,
  }),
  angry: pose({
    eyeW: 6.4,
    eyeH: 6.4,
    upperLid: 0.3,
    lowerLid: 0.14,
    lidTilt: -30,
    brow: 1,
    browTilt: 28,
    browLift: -2,
    browArch: 0,
    mouthW: 6.5,
    mouthCurve: -0.75,
    gazeWeight: 0.6,
    headScale: 1.05,
    headY: 1.5,
    glow: 0.7,
  }),
  furious: pose({
    eyeW: 7.4,
    eyeH: 6,
    upperLid: 0.38,
    lowerLid: 0.2,
    lidTilt: -34,
    brow: 1,
    browTilt: 36,
    browLift: -3,
    browArch: -0.4,
    eyesY: -1.5,
    mouthW: 8,
    mouthCurve: -1.05,
    gazeWeight: 0.6,
    headScale: 1.08,
    headY: 1.5,
    glow: 0.8,
  }),
  sulking: pose({
    upperLid: 0.3,
    lidTilt: 20,
    brow: 1,
    browTilt: -24,
    browLift: -1,
    mouthW: 3.8,
    mouthCurve: -0.95,
    mouthY: 1,
    gazeWeight: -0.6,
    gazeY: 3,
    headTurn: -2,
    headY: 3.5,
    glow: 0.35,
  }),
  eyeroll: pose({
    eyeW: 5.6,
    upperLid: 0.24,
    brow: 1,
    browLift: 1,
    browArch: 0.2,
    mouthW: 6,
    mouthCurve: -0.3,
    mouthSkew: 0.5,
    gazeWeight: 0,
  }),
  embarrassed: pose({
    upperLid: 0.18,
    lowerLid: 0.2,
    brow: 1,
    browTilt: -18,
    mouthW: 4.5,
    mouthCurve: 0.6,
    mouthSkew: 0.4,
    mouthWave: 0.3,
    blush: 0.75,
    gazeWeight: -0.4,
    gazeX: -2.5,
    gazeY: 3,
    headTilt: -8,
    headY: 2,
  }),
  awkward: pose({
    upperLid: 0,
    eyeH: 7.8,
    brow: 1,
    browTilt: -20,
    browLift: 1,
    mouthW: 7,
    mouthCurve: 0.1,
    gazeWeight: 0.3,
    gazeX: 4,
    headX: -4,
    headTurn: -3,
    headTilt: -8,
    headScale: 0.94,
    mouthWave: 0.9,
  }),

  shocked: pose({
    eyeW: 9.2,
    eyeH: 9.6,
    eyesY: -0.5,
    upperLid: 0,
    brow: 1,
    browLift: 2.5,
    browArch: 1.6,
    mouthW: 2.6,
    mouthCurve: -0.25,
    mouthY: 0.5,
    gazeWeight: 0.35,
    headY: -4,
    headScale: 0.92,
    glow: 0.8,
  }),

  bored: pose({
    upperLid: 0.5,
    mouthW: 5,
    mouthCurve: 0,
    mouthSkew: -0.3,
    headTilt: 5,
    headY: 1.5,
    glow: 0.45,
  }),
  yawning: pose({
    eyeW: 6,
    upperLid: 0.94,
    upperArch: 0.4,
    eyesY: -2.5,
    brow: 0.9,
    browLift: 2,
    browTilt: -12,
    mouthW: 5,
    mouthCurve: 0,
    mouthOpen: 13,
    mouthLip: 0.5,
    mouthY: -0.5,
    gazeWeight: 0,
    headY: -2.5,
    glow: 0.35,
  }),
  sleepy: pose({
    upperLid: 0.7,
    lidTilt: 8,
    mouthW: 3.2,
    mouthCurve: 0.1,
    gazeWeight: 0.25,
    gazeY: 2,
    headY: 3,
    glow: 0.28,
  }),
  sleeping: pose({
    eyeW: 6,
    eyeH: 5.5,
    upperLid: 1,
    upperArch: 0.6,
    eyesY: 1.5,
    mouthW: 3.4,
    mouthCurve: 0.5,
    gazeWeight: 0,
    headTilt: 9,
    headY: 4,
    glow: 0.08,
  }),

  tugged: pose({
    eyeW: 5.6,
    eyeH: 8,
    upperLid: 0,
    eyeSkew: 0.1,
    brow: 1,
    browTilt: -10,
    browRaise: 2.5,
    mouthW: 4,
    mouthCurve: -0.2,
    mouthWave: 0.4,
    glow: 0.8,
  }),
  strained: pose({
    eyeW: 6,
    upperLid: 0.16,
    lowerLid: 0.24,
    lidTilt: 14,
    brow: 1,
    browTilt: -26,
    mouthW: 6,
    mouthCurve: -0.45,
    gazeWeight: 0.8,
    headSquash: -0.04,
    glow: 0.85,
  }),
  // Overwhelmed: wide, pleading eyes squeezed from below, and a big plain frown.
  screaming: pose({
    eyeW: 7.6,
    eyeH: 8.4,
    eyesY: -1,
    upperLid: 0.04,
    lowerLid: 0.24,
    brow: 1,
    browTilt: -30,
    browLift: 1.5,
    browArch: 1,
    mouthW: 8,
    mouthCurve: -0.9,
    gazeWeight: 0.6,
    headSquash: -0.05,
    glow: 0.8,
  }),
  // Cross: eyes shut tight under low brows, flushed, lips pressed together.
  raging: pose({
    eyeW: 7.4,
    eyeH: 5,
    upperLid: 1,
    upperArch: 0.35,
    brow: 1,
    browTilt: 32,
    browLift: -1.5,
    browArch: 0,
    mouthW: 6.5,
    mouthCurve: -0.3,
    blush: 0.8,
    gazeWeight: 0.4,
    headScale: 1.04,
    headY: 1.5,
    glow: 0.7,
  }),
  unimpressed: pose({
    upperLid: 0.54,
    brow: 1,
    browLift: -2,
    browRaise: 4,
    browArch: 0.2,
    mouthW: 7,
    mouthCurve: 0,
    mouthSkew: -0.4,
    glow: 0.65,
  }),
  tuning: pose({ ...BEAMING, upperLid: 0.1, mouthW: 5.5, mouthCurve: 0.8, headTilt: -5 }),
  twinkling: pose({ upperLid: 0, eyeW: 5.4, mouthW: 7, mouthCurve: 0.9, glow: 1 }),
};

/** A pose part of the way between two others. */
export function mixPose(from: CompanionPose, to: CompanionPose, share: number): CompanionPose {
  const mixed = { ...from };
  for (const key of POSE_KEYS) mixed[key] = from[key] + (to[key] - from[key]) * share;
  return mixed;
}

/** Furthest the eyes may travel from rest; keeps them inside the face screen. */
export const GAZE_LIMIT = { x: 8, y: 5 } as const;
export const MAX_HEAD_TILT = 6;

/** Pointer distance, in eye-to-pointer pixels, at which the gaze is about two thirds deflected. */
const GAZE_REACH = 110;

export interface Point {
  x: number;
  y: number;
}

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

/**
 * Where an eye looks for a pointer at `pointer`, as an offset from rest. The
 * direction is the true vector; the length grows smoothly with distance, so the
 * eyes centre on a pointer that is right on top of them.
 */
export function gazeTowards(eye: Point, pointer: Point): Point {
  const dx = pointer.x - eye.x;
  const dy = pointer.y - eye.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 0.5) return { x: 0, y: 0 };
  const strength = 1 - Math.exp(-distance / GAZE_REACH);
  return {
    x: (dx / distance) * strength * GAZE_LIMIT.x,
    y: (dy / distance) * strength * GAZE_LIMIT.y,
  };
}

/** Final eye offset: pointer gaze weighted by the pose, plus the pose's own, within bounds. */
export function eyeOffset(gaze: Point, pose: CompanionPose): Point {
  return {
    x: clamp(gaze.x * pose.gazeWeight + pose.gazeX, GAZE_LIMIT.x),
    y: clamp(gaze.y * pose.gazeWeight + pose.gazeY, GAZE_LIMIT.y),
  };
}

export function headTilt(gazeX: number, pose: CompanionPose): number {
  return clamp((gazeX / GAZE_LIMIT.x) * 3.5 * pose.gazeWeight + pose.headTilt, MAX_HEAD_TILT);
}

/** Lid cover during a blink: shuts quickly, reopens a little slower. */
export function blinkCover(elapsed: number, duration: number): number {
  if (elapsed <= 0 || elapsed >= duration) return 0;
  const progress = elapsed / duration;
  const shut = progress < 0.4 ? progress / 0.4 : 1 - (progress - 0.4) / 0.6;
  return Math.sin((shut * Math.PI) / 2);
}

/** Frame-rate independent easing of `from` towards `to`; `tau` is in milliseconds. */
export function approach(from: number, to: number, dt: number, tau: number): number {
  return to + (from - to) * Math.exp(-dt / tau);
}
