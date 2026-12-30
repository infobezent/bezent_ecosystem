import { COMPANION_CONFIG as CONFIG } from './companionConfig';
import { MEANING, POSE_KEYS, type CompanionPose } from './companionFace';
import { COMPANION_POSES, type CompanionExpression } from './companionModel';

/**
 * How each emotion is performed over time, on top of its held pose: the recoil of
 * a shock, the rhythm of a laugh, the arc of an eye-roll. Pure functions of the
 * time since the expression began.
 */
type Performance = (t: number, held: CompanionPose) => Partial<CompanionPose>;

type Keyframe = readonly [at: number, value: number];

/** Eased interpolation between keyframes. */
function track(t: number, ...frames: Keyframe[]): number {
  const next = frames.findIndex(([at]) => at > t);
  if (next === 0) return frames[0]![1];
  if (next < 0) return frames[frames.length - 1]![1];
  const [startAt, from] = frames[next - 1]!;
  const [endAt, to] = frames[next]!;
  const share = (t - startAt) / (endAt - startAt);
  return from + (to - from) * share * share * (3 - 2 * share);
}

/** A sine of the given period, in ms. */
const wave = (t: number, period: number) => Math.sin((t / period) * Math.PI * 2);
/** Fades a movement out over `length`. */
const fade = (t: number, length: number) => Math.max(0, 1 - t / length);

const PERFORMANCES: Partial<Record<CompanionExpression, Performance>> = {
  curious: (t) => ({
    // Draws back a touch before leaning in.
    headScale: track(t, [0, 1], [110, 0.98], [420, 1.06]),
    headTilt: track(t, [0, 0], [110, -2], [450, 8]),
  }),
  happy: (t) => ({ headTilt: wave(t, 900) * 3, headY: -1.5 - Math.abs(wave(t, 900)) * 1.2 }),
  success: (t) => ({
    headY: track(t, [0, 0], [120, 1.5], [330, -4.5], [600, 0], [780, -2.5], [1000, -1.5]),
    headSquash: track(t, [0, 0], [120, 0.06], [330, -0.05], [600, 0.04], [850, 0]),
  }),
  laughing: (t) => {
    const ha = (1 - Math.cos((t / 420) * Math.PI * 2)) / 2;
    return { mouthW: 10 + ha * 2, headY: -ha * 2, headTilt: wave(t, 1_680) * 4 };
  },
  excited: (t) => ({
    headY: track(t, [0, 1.5], [90, 2], [280, -5], [470, 0], [640, -3.5], [820, -1.5]),
    headSquash: track(t, [0, 0.03], [90, 0.07], [280, -0.06], [470, 0.05], [640, -0.03], [820, 0]),
  }),
  shocked: (t) => ({
    // Snaps back, then freezes.
    headY: track(t, [0, -7], [260, -4.5]),
    headSquash: track(t, [0, -0.12], [260, -0.03]),
  }),
  confused: (t) => ({ gazeX: wave(t, 1_300) * 3, headTilt: 7 + wave(t, 1_600) * 2 }),
  suspicious: (t) => ({
    headTurn: track(t, [0, 0], [500, -3.5]),
    lowerLid: track(t, [0, 0], [500, 0.18]),
  }),
  smug: (t) => ({ headTilt: track(t, [0, 0], [450, -6]), mouthSkew: track(t, [0, 0], [450, 1.4]) }),
  dizzy: (t) => ({
    // The spirals pass quickly; an unfocused gaze is left behind.
    swirl: track(t, [0, 1], [650, 1], [950, 0]),
    upperLid: 0.3,
    eyeSkew: 0.2,
    headTilt: wave(t, 1_300) * 7 * (0.4 + fade(t, 2_400) * 0.6),
    headX: wave(t + 325, 1_300) * 2,
    gazeX: wave(t, 1_300) * 2.5,
    gazeY: wave(t + 325, 1_300) * 1.5,
  }),
  annoyed: (t) => ({
    // A subtle sideways look, and back.
    gazeX: track(t, [150, 0], [350, 4.5], [850, 4.5], [1_100, 0]),
  }),
  angry: (t) => ({
    headX: wave(t, 300) * 2.2 * fade(t, 750),
    headY: track(t, [0, 0], [300, 1.5]),
  }),
  furious: (t) => ({
    headX: wave(t, 260) * 2.6 * fade(t, 950),
  }),
  sulking: (t) => ({
    headY: track(t, [0, 1], [700, 3.8]),
    // One quick peek to see whether you are sorry.
    gazeWeight: track(t, [1_150, -0.6], [1_280, 0.6], [1_480, 0.6], [1_640, -0.6]),
    gazeY: track(t, [1_150, 4], [1_280, 1], [1_480, 1], [1_640, 4]),
  }),
  eyeroll: (t) => ({
    gazeWeight: track(t, [0, 1], [180, 1], [300, 0]),
    gazeX: track(t, [180, 0], [480, -5], [780, 0], [1_080, 5], [1_350, 0]),
    gazeY: track(t, [180, 0], [480, -2], [780, -5], [1_080, -2], [1_350, 0]),
    headTilt: track(t, [180, 0], [480, -5], [1_080, 5], [1_400, 0]),
    headY: track(t, [180, 0], [780, -2], [1_400, 0]),
    upperLid: track(t, [0, 0.4], [480, 0.12], [1_080, 0.12], [1_400, 0.45]),
  }),
  embarrassed: (t) => ({
    // Tries to meet your eye, and cannot.
    gazeWeight: track(t, [600, -0.4], [740, 0.7], [940, 0.7], [1_080, -0.4]),
    gazeX: track(t, [600, -4], [740, 0], [940, 0], [1_080, -5]),
    gazeY: track(t, [600, 3.5], [740, 0], [940, 0], [1_080, 4]),
  }),
  staring: (t) => ({ headScale: track(t, [0, 1], [1_500, 1.12]) }),
  awkward: (t) => ({ gazeX: t % 1_800 < 1_000 ? 5 : -3, headX: track(t, [0, 0], [700, -4]) }),
  bored: (t) => ({
    gazeX: wave(t, 5_200) * 3.5,
    gazeWeight: 0.2,
    headY: 1.5 + Math.min(1.5, t / 6_000),
    upperLid: track(t % 4_300, [3_300, 0.5], [3_650, 1], [3_900, 1], [4_300, 0.5]),
  }),
  yawning: (t, held) => ({
    upperLid: track(
      t,
      [0, 0.45],
      [550, 0.95],
      [1_500, 0.95],
      [1_900, 0.6],
      [2_050, 1],
      [2_300, 0.68],
    ),
    mouthOpen: track(t, [200, 1], [850, held.mouthOpen], [1_350, held.mouthOpen], [1_900, 1]),
    mouthW: track(t, [200, 3.2], [850, 5.4], [1_350, 5.4], [1_900, 3.2]),
    headY: track(t, [0, 1], [850, -4], [1_350, -4], [2_200, 2.5]),
    headSquash: track(t, [200, 0], [850, -0.07], [1_350, -0.07], [1_900, 0.03], [2_200, 0]),
    browLift: track(t, [0, 0], [850, 2], [1_350, 2], [1_900, 0]),
    eyesY: track(t, [200, 0], [850, -2.5], [1_350, -2.5], [1_900, 0]),
  }),
  sleepy: (t) => {
    // Nods off, catches itself, starts over.
    const nod = t % 3_000;
    return {
      headY: track(nod, [0, 2.5], [2_300, 6], [2_480, 1.5], [2_900, 2.5]),
      upperLid: track(nod, [0, 0.66], [2_300, 0.95], [2_480, 0.5], [2_900, 0.66]),
      headTilt: track(nod, [0, 0], [2_300, 6], [2_480, 0]),
    };
  },
  strained: (t) => ({ headTilt: wave(t, 900) * 2.5 }),
  screaming: (t) => ({ headTilt: wave(t, 760) * 3 }),
  raging: (t, held) => {
    // Shakes itself, glares at its captor, screws its face up and starts over.
    const { every, burst } = CONFIG.pull.struggle;
    const fit = t % every;
    return {
      headX: wave(fit, burst / 4) * 3 * fade(fit, burst),
      headTilt: wave(fit, burst / 2) * 6 * fade(fit, burst),
      headSquash: track(fit, [0, 0], [120, 0.07], [burst, 0], [burst + 200, -0.05], [every, 0]),
      upperLid: track(
        fit,
        [burst, held.upperLid],
        [burst + 160, 0.34],
        [every - 260, 0.34],
        [every - 80, held.upperLid],
      ),
      lidTilt: track(fit, [burst, held.lidTilt], [burst + 160, -30], [every, held.lidTilt]),
      gazeWeight: track(fit, [burst, held.gazeWeight], [burst + 160, 1], [every, held.gazeWeight]),
    };
  },
  unimpressed: (t) => ({
    upperLid: track(t % 2_600, [700, 0.54], [900, 1], [1_050, 1], [1_300, 0.54]),
  }),
  // Gentle movement as an answer lands.
  responding: (t) => ({ mouthW: 5.5 + wave(t, 800) * 1.2, headY: wave(t, 800) * 0.6 }),
};

export function hasPerformance(expression: CompanionExpression): boolean {
  return PERFORMANCES[expression] !== undefined;
}

/** Below this intensity even the meaning of a face fades, so 0 is neutral. */
const MEANING_FROM = 0.2;

/** The pose to aim for `t` ms into an expression, at an intensity from 0 to 1. */
export function perform(
  expression: CompanionExpression,
  t: number,
  intensity: number,
  held: CompanionPose = COMPANION_POSES[expression],
): CompanionPose {
  const acted: CompanionPose = { ...held, ...PERFORMANCES[expression]?.(t, held) };
  const neutral = COMPANION_POSES.idle;
  const meaning = Math.min(1, intensity / MEANING_FROM);
  for (const key of POSE_KEYS) {
    const share = MEANING.has(key) ? meaning : intensity;
    acted[key] = neutral[key] + (acted[key] - neutral[key]) * share;
  }
  return acted;
}

/** Speed (rad/ms) and damping of the move into an expression. */
export function tempo(expression: CompanionExpression): { speed: number; damping: number } {
  switch (expression) {
    case 'shocked':
      return { speed: 0.032, damping: 0.85 };
    case 'angry':
    case 'furious':
    case 'laughing':
    case 'tugged':
    case 'strained':
    case 'screaming':
    case 'raging':
      return { speed: 0.024, damping: 0.85 };
    case 'sleeping':
    case 'bored':
      return { speed: 0.005, damping: 1 };
    case 'idle':
    case 'sulking':
    case 'sleepy':
      return { speed: 0.011, damping: 0.9 };
    default:
      return { speed: 0.021, damping: 0.85 };
  }
}

/** Every facial feature on its own spring, so changes overshoot a little and settle. */
export class PoseSpring {
  pose: CompanionPose;
  private readonly velocity: CompanionPose;

  constructor(start: CompanionPose) {
    this.pose = { ...start };
    this.velocity = { ...start };
    this.rest();
  }

  snap(target: CompanionPose): void {
    this.pose = { ...target };
    this.rest();
  }

  /** Advances towards `target`; returns whether anything is still moving. */
  step(target: CompanionPose, dt: number, { speed, damping }: ReturnType<typeof tempo>): boolean {
    const time = Math.min(dt, 200);
    const steps = Math.max(1, Math.ceil(time / 8));
    const h = time / steps;
    let moving = false;
    for (const key of POSE_KEYS) {
      let value = this.pose[key];
      let velocity = this.velocity[key];
      const goal = target[key];
      if (value === goal && velocity === 0) continue;
      for (let i = 0; i < steps; i += 1) {
        velocity += (speed * speed * (goal - value) - 2 * damping * speed * velocity) * h;
        value += velocity * h;
      }
      if (Math.abs(value - goal) < 0.004 && Math.abs(velocity) < 0.0001) {
        value = goal;
        velocity = 0;
      } else {
        moving = true;
      }
      this.pose[key] = value;
      this.velocity[key] = velocity;
    }
    return moving;
  }

  private rest(): void {
    for (const key of POSE_KEYS) this.velocity[key] = 0;
  }
}
