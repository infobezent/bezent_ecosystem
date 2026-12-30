import { COMPANION_CONFIG as CONFIG } from './companionConfig';

/** A pointer position relative to the companion's centre. */
export interface PointerSample {
  at: number;
  x: number;
  y: number;
}

export type CompanionGesture =
  | { type: 'spin'; turns: number; direction: 1 | -1 }
  | { type: 'tickle' }
  /** The pointer came onto the character, or left it. */
  | { type: 'enter' }
  | { type: 'leave' }
  /** A fast approach from a distance. */
  /** A fast retreat from close by. */
  | { type: 'flee' };

/** Shortest signed angle from `from` to `to`, across the ±π boundary. */
export function angleDelta(from: number, to: number): number {
  const delta = to - from;
  return Math.atan2(Math.sin(delta), Math.cos(delta));
}

/** Counts complete turns traced around the companion in one direction. */
export class SpinTracker {
  private last: (PointerSample & { angle: number }) | null = null;
  private direction: 1 | -1 | 0 = 0;
  private swept = 0;
  private backtracked = 0;
  private turns = 0;
  private minRadius = Infinity;
  private maxRadius = 0;

  add(sample: PointerSample): CompanionGesture | null {
    const { spin } = CONFIG;
    const radius = Math.hypot(sample.x, sample.y);
    if (radius < spin.minRadius || radius > spin.maxRadius) {
      this.reset();
      return null;
    }
    const last = this.last;
    const angle = Math.atan2(sample.y, sample.x);
    this.last = { ...sample, angle };
    if (!last) return null;

    const delta = angleDelta(last.angle, angle);
    const step = Math.hypot(sample.x - last.x, sample.y - last.y);
    if (
      sample.at - last.at > spin.timeout ||
      Math.abs(delta) > spin.maxStepAngle ||
      step > spin.maxStepDistance
    ) {
      this.restart(0);
      return null;
    }
    if (delta === 0) return null;

    const direction = delta > 0 ? 1 : -1;
    if (this.direction === 0) this.direction = direction;
    if (direction !== this.direction) {
      this.backtracked += Math.abs(delta);
      if (this.backtracked > spin.maxBacktrack) this.restart(direction);
      return null;
    }
    // Ground covered again after a wobble backwards is not new ground.
    const repeated = Math.min(this.backtracked, Math.abs(delta));
    this.backtracked -= repeated;
    this.swept += Math.abs(delta) - repeated;
    this.minRadius = Math.min(this.minRadius, radius);
    this.maxRadius = Math.max(this.maxRadius, radius);
    if (this.maxRadius > this.minRadius * spin.maxRadiusRatio) {
      this.restart(0);
      return null;
    }
    if (this.swept < Math.PI * 2) return null;

    this.swept -= Math.PI * 2;
    this.turns += 1;
    this.minRadius = this.maxRadius = radius;
    return { type: 'spin', turns: this.turns, direction };
  }

  reset(): void {
    this.last = null;
    this.restart(0);
  }

  private restart(direction: 1 | -1 | 0): void {
    this.direction = direction;
    this.swept = 0;
    this.backtracked = 0;
    this.turns = 0;
    this.minRadius = Infinity;
    this.maxRadius = 0;
  }
}

/** Recognises rubbing: quick strokes back and forth along one axis, across the character. */
export class TickleTracker {
  private extreme: number | null = null;
  /** Where the previous stroke ended. */
  private turnedAt: number | null = null;
  private direction = 0;
  private closest = Infinity;
  private reversals: number[] = [];

  constructor(private readonly axis: 'x' | 'y') {}

  add(sample: PointerSample): boolean {
    const { tickle } = CONFIG;
    const radius = Math.hypot(sample.x, sample.y);
    if (radius > tickle.radius) {
      this.reset();
      return false;
    }
    const value = sample[this.axis];
    this.closest = Math.min(this.closest, radius);
    if (this.extreme === null) {
      this.extreme = value;
      return false;
    }
    const travelled = value - this.extreme;
    if (this.direction === 0 || Math.sign(travelled) === this.direction) {
      // Still the same stroke: carry its far end along.
      if (this.direction !== 0 || Math.abs(travelled) >= tickle.minStroke) {
        this.direction = Math.sign(travelled);
        this.extreme = value;
      }
      return false;
    }
    if (Math.abs(travelled) < tickle.minStroke) return false;

    // Rubbing crosses the body from side to side. Passing around it is a circle, and
    // dipping in and out on one side is teasing.
    const across = this.turnedAt === null || this.turnedAt * this.extreme < 0;
    const rubbed = across && this.closest <= tickle.bodyRadius;
    this.turnedAt = this.extreme;
    this.reversals = rubbed ? [...this.reversals, sample.at] : [];
    this.reversals = this.reversals.filter((at) => sample.at - at <= tickle.within);
    this.direction = Math.sign(travelled);
    this.extreme = value;
    this.closest = radius;
    if (this.reversals.length < tickle.reversals) return false;
    this.reversals = [];
    return true;
  }

  reset(): void {
    this.extreme = null;
    this.turnedAt = null;
    this.direction = 0;
    this.closest = Infinity;
    this.reversals = [];
  }
}

/**
 * Turns pointer samples into gestures. Samples live in memory only for the
 * fraction of a second a gesture needs and are never stored or sent anywhere.
 */
export class GestureDetector {
  private readonly spin = new SpinTracker();
  private readonly tickles = [new TickleTracker('x'), new TickleTracker('y')];
  private recent: { at: number; distance: number }[] = [];
  private over = false;
  private nearAt = -Infinity;

  /** Speed towards the companion over the last moments; negative when retreating. */
  closingSpeed = 0;

  add(sample: PointerSample): CompanionGesture[] {
    const { over, near, speedWindow, flee } = CONFIG;
    const found: CompanionGesture[] = [];
    const distance = Math.hypot(sample.x, sample.y);

    this.recent = this.recent.filter((item) => sample.at - item.at <= speedWindow);
    this.recent.push({ at: sample.at, distance });
    const first = this.recent[0]!;
    const elapsed = sample.at - first.at;
    this.closingSpeed = elapsed > 0 ? (first.distance - distance) / elapsed : 0;

    if (distance < near) this.nearAt = sample.at;
    if (
      distance > flee.beyond &&
      sample.at - this.nearAt < flee.within &&
      -this.closingSpeed >= flee.speed
    ) {
      this.nearAt = -Infinity;
      found.push({ type: 'flee' });
    }

    if (!this.over && distance <= over.enter) {
      this.over = true;
      found.push({ type: 'enter' });
    } else if (this.over && distance > over.leave) {
      this.over = false;
      found.push({ type: 'leave' });
    }

    const spin = this.spin.add(sample);
    if (spin) found.push(spin);
    if (this.tickles.map((tickle) => tickle.add(sample)).some(Boolean)) {
      found.push({ type: 'tickle' });
    }
    return found;
  }

  /** The pointer left the page: forget the gesture in progress. */
  reset(): CompanionGesture[] {
    const wasOver = this.over;
    this.over = false;
    this.recent = [];
    this.closingSpeed = 0;
    this.nearAt = -Infinity;
    this.spin.reset();
    this.tickles.forEach((tickle) => tickle.reset());
    return wasOver ? [{ type: 'leave' }] : [];
  }
}
