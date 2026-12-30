import { COMPANION_CONFIG as CONFIG } from './companionConfig';

/**
 * Short-term emotional memory: -1 (fed up) to 1 (delighted). It always drifts
 * back to neutral, so the companion can never stay cross.
 */
export class CompanionMood {
  private value = 0;
  private at = 0;
  private visits = 0;
  private lastVisit = -Infinity;

  read(now: number): number {
    return this.value * 0.5 ** ((now - this.at) / CONFIG.mood.halfLife);
  }

  nudge(amount: number, now: number): void {
    this.value = Math.max(-1, Math.min(1, this.read(now) + amount));
    this.at = now;
  }

  /** How many times running the user has teased by coming and going; grumpiness counts extra. */
  visit(now: number): number {
    if (now - this.lastVisit > CONFIG.teasing.forgetAfter) this.visits = 0;
    this.visits += 1;
    this.lastVisit = now;
    return this.visits + (this.read(now) < CONFIG.mood.grumpyBelow ? 1 : 0);
  }
}
