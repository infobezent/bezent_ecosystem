/**
 * Every threshold of the BEZENT AI companion's behaviour, in one place.
 * Durations are in ms, distances in px from the companion's centre, speeds in px per ms.
 * Distances are for the 56px floating button and scale with a larger companion.
 */
export const COMPANION_CONFIG = {
  /**
   * How strongly each kind of moment is acted, from 0 (neutral) to 1 (the full
   * cartoon). Scales the size of eyes and mouth, eyebrow angles, body movement and effects.
   */
  intensity: {
    idle: 0.22,
    hover: 0.32,
    play: 0.5,
    /** Strong teasing, and being woken suddenly. */
    strong: 0.62,
    /** The elastic pull grows between these with its tension. */
    pull: { from: 0.4, to: 0.75 },
  },

  /** Pointer distance that counts as being on the character, and as having left it again. */
  over: { enter: 28, leave: 44 },
  near: 140,

  /** Time without interaction near the companion before each stage of falling asleep. */
  rest: { bored: 40_000, sleepy: 50_000, asleep: 60_000 },
  /** Coming back to the browser tab after this long earns a welcome. */
  welcomeBackAfter: 60_000,

  wake: { radius: 130, suddenSpeed: 0.9 },

  spin: {
    minRadius: 30,
    maxRadius: 240,
    /** A turn whose radius varies more than this is not a circle. */
    maxRadiusRatio: 4,
    /** Larger steps between two samples are jumps, not a traced arc. */
    maxStepAngle: 1.75,
    maxStepDistance: 180,
    /** Turning back by more than this (radians) starts a new gesture. */
    maxBacktrack: 0.6,
    timeout: 900,
  },

  tickle: { radius: 90, bodyRadius: 26, minStroke: 14, reversals: 5, within: 1_300 },

  /** How far back the pointer's speed towards the companion is measured. */
  speedWindow: 160,
  flee: { speed: 1, beyond: 300, within: 900 },
  seekFor: 5_000,

  /** Visits further apart than this are not teasing. */
  teasing: { forgetAfter: 6_000 },
  still: { distance: 6, stareAfter: 5_000 },
  personalSpace: { curiousAfter: 4_000, awkwardAfter: 8_000 },

  clicks: { count: 4, within: 2_500 },
  scroll: { distance: 2_000, within: 900 },

  /** The elastic pull. Stages are shares of the greatest displacement. */
  pull: {
    /** Pointer travel while pressed that turns a click into a pull. */
    threshold: 8,
    max: 120,
    /** On small screens the reach is this share of the viewport's shorter side. */
    maxShare: 0.3,
    moderate: 0.21,
    strong: 0.5,
    extreme: 0.83,
    /** Held this long, it screams however little it is stretched. */
    patience: 5_000,
    /**
     * Held at a full stretch it keeps struggling: every `every` ms it spends `burst` ms
     * shaking and tugging back by up to this share of the stretch, then glares.
     */
    struggle: { every: 1_900, burst: 760, tugs: 2, share: 0.12 },
    /** Spring back at about 2.8 Hz, half damped: one overshoot and a small settling bounce. */
    stiffness: 306,
    damping: 17.5,
    forgetAfter: 20_000,
    /** From the fourth pull in a row it braces itself. */
    bracedShare: 0.75,
  },

  /** Every reaction is readable for at least this long before an equal one replaces it. */
  minimumShown: 550,

  mood: { halfLife: 15_000, grumpyBelow: -0.45, cheerfulAbove: 0.3 },

  blink: { min: 3_000, spread: 4_000, duration: 160, drowsyDuration: 340, doubleChance: 0.18 },
  /** Unprompted behaviour, and how long the pointer must rest before it. */
  idle: { min: 9_000, spread: 11_000, afterRest: 3_000 },

  respondingFor: 1_100,
  successFor: 1_900,
  measureEvery: 250,
} as const;
