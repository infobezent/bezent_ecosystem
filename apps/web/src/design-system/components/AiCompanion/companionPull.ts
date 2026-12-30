import { COMPANION_CONFIG as CONFIG } from './companionConfig';
import {
  approach,
  COMPANION_POSES,
  mixPose,
  type CompanionExpression,
  type Point,
} from './companionModel';
import type { CompanionPose } from './companionFace';
import type { BehaviourName } from './companionBehaviours';

export interface PullBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Rubber-band resistance: how far the character gives for a pull of `distance`.
 * It follows one to one at first, ever less after that, and never passes `max`.
 */
export function stretch(distance: number, max: number): number {
  return max * (1 - Math.exp(-distance / max));
}

/** How far it tugs back towards its place, as a share of the stretch, `t` ms into struggling. */
export function struggle(t: number): number {
  const { every, burst, tugs, share } = CONFIG.pull.struggle;
  const fit = t % every;
  return fit < burst ? share * Math.sin((fit / burst) * tugs * Math.PI) ** 2 : 0;
}

/** The face at each point of the stretch; in between, poses blend. */
function faceStops(): [number, CompanionExpression][] {
  const { moderate, strong } = CONFIG.pull;
  return [
    [0, 'tugged'],
    [moderate, 'strained'],
    [strong, 'screaming'],
  ];
}

/** A pose that tightens continuously with `tension` (0 to 1). */
export function pullPose(tension: number): CompanionPose {
  const stops = faceStops();
  const above = stops.findIndex(([at]) => at > tension);
  if (above < 0) return COMPANION_POSES.screaming;
  const [low, from] = stops[above - 1]!;
  const [high, to] = stops[above]!;
  return mixPose(COMPANION_POSES[from], COMPANION_POSES[to], (tension - low) / (high - low));
}

/**
 * It only ever gets worse: the first discomfort, a scream once it has been stretched
 * or held too much, and rage at a full stretch, which then stays on after letting go.
 */
export function pullExpression({
  peak,
  held,
  disturbed,
}: Pick<PullOutcome, 'peak' | 'held' | 'disturbed'>): CompanionExpression {
  if (peak >= CONFIG.pull.extreme) return 'raging';
  if (peak >= CONFIG.pull.strong || held >= CONFIG.pull.patience) return 'screaming';
  return disturbed ? 'shocked' : 'strained';
}

export interface PullOutcome {
  /** Greatest tension reached, 0 to 1. */
  peak: number;
  held: number;
  /** It was asleep when grabbed. */
  disturbed: boolean;
  /** Pulls in a row, this one included. */
  count: number;
}

/** How strongly the strain is shown, growing with the stretch. */
export function pullIntensity(tension: number): number {
  const { from, to } = CONFIG.intensity.pull;
  return from + (to - from) * Math.min(1, tension);
}

/** How it takes being pulled: the further, longer and more often, the crosser. */
export function pullAftermath({ peak, held, disturbed, count }: PullOutcome): BehaviourName {
  if (peak >= CONFIG.pull.extreme) return 'pulledFuriously';
  if (count >= 4) return 'pulledAgain';
  const upset = peak + Math.min(held / 6_000, 1) * 0.2 + (disturbed ? 0.3 : 0) + (count - 1) * 0.25;
  if (upset < 0.3) return 'pulledLightly';
  if (upset < 0.6) return 'pulledAbout';
  return upset < 0.95 ? 'pulledHard' : 'pulledFuriously';
}

/** One pull, from the grab until the character is back on its anchor. */
export class ElasticPull {
  position: Point = { x: 0, y: 0 };
  velocity: Point = { x: 0, y: 0 };
  tension = 0;
  peak = 0;
  held = 0;
  returning = false;
  done = false;
  private target: Point = { x: 0, y: 0 };
  /** When it was first stretched all the way, and began to struggle. */
  private struggling: number | null = null;

  constructor(
    readonly anchor: Point,
    private readonly from: Point,
    private readonly max: number,
    /** How far the character may move each way before leaving the visible area. */
    private readonly bounds: PullBounds,
    private readonly startedAt: number,
    readonly disturbed: boolean,
  ) {}

  moveTo(pointer: Point): void {
    if (this.returning) return;
    const dx = pointer.x - this.from.x;
    const dy = pointer.y - this.from.y;
    const distance = Math.hypot(dx, dy);
    const reach = stretch(distance, this.max);
    const ratio = distance > 0 ? reach / distance : 0;
    const { left, right, top, bottom } = this.bounds;
    this.target = {
      x: Math.min(right, Math.max(left, dx * ratio)),
      y: Math.min(bottom, Math.max(top, dy * ratio)),
    };
    this.tension = reach / this.max;
    this.peak = Math.max(this.peak, this.tension);
  }

  release(): void {
    this.returning = true;
  }

  step(now: number, dt: number): void {
    const { position, velocity } = this;
    if (!this.returning) {
      this.held = now - this.startedAt;
      if (this.peak >= CONFIG.pull.extreme) this.struggling ??= now;
      const give = this.struggling === null ? 1 : 1 - struggle(now - this.struggling);
      position.x = approach(position.x, this.target.x * give, dt, 22);
      position.y = approach(position.y, this.target.y * give, dt, 22);
      return;
    }
    const { stiffness, damping } = CONFIG.pull;
    // Small fixed steps keep the spring stable whatever the frame rate.
    const steps = Math.max(1, Math.ceil(Math.min(dt, 250) / 4));
    const h = Math.min(dt, 250) / steps / 1_000;
    for (let i = 0; i < steps; i += 1) {
      velocity.x += (-stiffness * position.x - damping * velocity.x) * h;
      velocity.y += (-stiffness * position.y - damping * velocity.y) * h;
      position.x += velocity.x * h;
      position.y += velocity.y * h;
    }
    const distance = Math.hypot(position.x, position.y);
    this.tension = Math.min(1, distance / this.max);
    if (distance < 0.3 && Math.hypot(velocity.x, velocity.y) < 8) {
      this.position = { x: 0, y: 0 };
      this.done = true;
    }
  }

  /** Stretch along the direction of the pull, or of travel while springing back. */
  deformation(): { angle: number; along: number; across: number } {
    const { position, velocity } = this;
    const axis = this.returning ? velocity : position;
    const amount = this.returning
      ? Math.min(0.07, Math.hypot(velocity.x, velocity.y) / 16_000)
      : this.tension * 0.07;
    return { angle: Math.atan2(axis.y, axis.x), along: 1 + amount, across: 1 - amount * 0.6 };
  }
}
