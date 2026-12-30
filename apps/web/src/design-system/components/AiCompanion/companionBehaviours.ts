import type { CompanionExpression, IntensityLevel } from './companionModel';

/** Which behaviour may interrupt which. Real assistant activity outranks them all. */
export const PRIORITY = { idle: 1, hover: 2, gesture: 3, wake: 4, click: 5 } as const;

export interface BehaviourStep {
  expression: CompanionExpression;
  duration: number;
  /** Blinks, or winks, as the step begins. */
  blink?: boolean;
  wink?: boolean;
}

export interface Behaviour {
  priority: number;
  level: IntensityLevel;
  steps: readonly BehaviourStep[];
  cooldown?: number;
  /** Starts only when nothing else is playing. */
  polite?: boolean;
}

const { idle, hover, gesture, wake, click } = PRIORITY;

const define = <T extends string>(behaviours: Record<T, Behaviour>) => behaviours;

/**
 * Everything the companion can act out. One action earns one clear face, two at
 * the very most; only a pull shows three, counting the ones made while stretched.
 */
export const BEHAVIOURS = define({
  // Clicks
  greet: { priority: click, level: 'play', steps: [{ expression: 'excited', duration: 900 }] },
  delight: { priority: click, level: 'play', steps: [{ expression: 'happy', duration: 1_300 }] },
  startledClick: {
    priority: click,
    level: 'strong',
    steps: [{ expression: 'shocked', duration: 900 }],
  },

  // Waking
  shockedWake: {
    priority: wake,
    level: 'strong',
    steps: [
      { expression: 'shocked', duration: 800 },
      { expression: 'happy', duration: 900, blink: true },
    ],
  },
  gentleWake: {
    priority: wake,
    level: 'play',
    steps: [{ expression: 'yawning', duration: 2_400 }],
  },
  welcomeBack: {
    priority: wake,
    level: 'play',
    steps: [{ expression: 'excited', duration: 1_300 }],
  },

  // After being pulled, by how upsetting it was
  pulledLightly: {
    priority: wake,
    level: 'play',
    steps: [{ expression: 'confused', duration: 1_000 }],
  },
  pulledAbout: {
    priority: wake,
    level: 'play',
    steps: [{ expression: 'annoyed', duration: 1_200 }],
  },
  pulledHard: {
    priority: wake,
    level: 'strong',
    steps: [{ expression: 'sulking', duration: 1_500 }],
  },
  pulledFuriously: {
    priority: wake,
    level: 'strong',
    steps: [{ expression: 'raging', duration: 1_600 }],
  },
  pulledAgain: {
    priority: wake,
    level: 'play',
    steps: [{ expression: 'unimpressed', duration: 1_400 }],
  },

  // Circling
  spinOnce: {
    priority: gesture,
    level: 'play',
    cooldown: 3_000,
    steps: [{ expression: 'curious', duration: 1_000 }],
  },
  spinTwice: {
    priority: gesture,
    level: 'play',
    cooldown: 3_000,
    steps: [{ expression: 'dizzy', duration: 1_500 }],
  },
  spinThrice: {
    priority: gesture,
    level: 'strong',
    cooldown: 9_000,
    steps: [{ expression: 'angry', duration: 1_600 }],
  },
  spinAgain: {
    priority: gesture,
    level: 'play',
    cooldown: 5_000,
    polite: true,
    steps: [{ expression: 'eyeroll', duration: 1_500 }],
  },

  // Other gestures
  tickled: {
    priority: gesture,
    level: 'play',
    cooldown: 2_500,
    steps: [{ expression: 'laughing', duration: 1_700 }],
  },
  search: {
    priority: hover,
    level: 'play',
    cooldown: 25_000,
    polite: true,
    steps: [{ expression: 'confused', duration: 1_400 }],
  },
  found: { priority: hover, level: 'play', steps: [{ expression: 'happy', duration: 1_000 }] },
  relief: {
    priority: gesture,
    level: 'play',
    cooldown: 12_000,
    polite: true,
    steps: [{ expression: 'smug', duration: 1_200 }],
  },
  stare: {
    priority: gesture,
    level: 'play',
    cooldown: 30_000,
    polite: true,
    steps: [
      { expression: 'staring', duration: 1_300 },
      { expression: 'embarrassed', duration: 1_300 },
    ],
  },
  scrolled: {
    priority: gesture,
    level: 'play',
    cooldown: 30_000,
    polite: true,
    steps: [{ expression: 'dizzy', duration: 1_100 }],
  },

  // Hovering
  teaseCurious: {
    priority: hover,
    level: 'hover',
    steps: [{ expression: 'curious', duration: 900 }],
  },
  teaseSuspicious: {
    priority: hover,
    level: 'play',
    steps: [{ expression: 'suspicious', duration: 1_100 }],
  },
  teaseAnnoyed: {
    priority: hover,
    level: 'play',
    steps: [{ expression: 'annoyed', duration: 1_200 }],
  },
  teaseAngry: {
    priority: hover,
    level: 'strong',
    cooldown: 6_000,
    steps: [{ expression: 'angry', duration: 1_400 }],
  },
  teaseFurious: {
    priority: hover,
    level: 'strong',
    cooldown: 12_000,
    steps: [{ expression: 'furious', duration: 1_500 }],
  },
  crowded: {
    priority: hover,
    level: 'hover',
    polite: true,
    steps: [{ expression: 'curious', duration: 1_200 }],
  },
  awkward: {
    priority: hover,
    level: 'hover',
    polite: true,
    steps: [{ expression: 'awkward', duration: 6_000 }],
  },

  // Unprompted
  drowse: {
    priority: idle,
    level: 'play',
    polite: true,
    steps: [{ expression: 'yawning', duration: 2_300 }],
  },
  yawn: {
    priority: idle,
    level: 'idle',
    polite: true,
    steps: [{ expression: 'yawning', duration: 2_300 }],
  },
  tilt: {
    priority: idle,
    level: 'idle',
    polite: true,
    steps: [{ expression: 'curious', duration: 1_100 }],
  },
  smile: {
    priority: idle,
    level: 'idle',
    polite: true,
    steps: [{ expression: 'hovered', duration: 1_200 }],
  },
  raiseBrow: {
    priority: idle,
    level: 'idle',
    polite: true,
    steps: [{ expression: 'staring', duration: 1_000 }],
  },
  tuneHeadphones: {
    priority: idle,
    level: 'idle',
    polite: true,
    steps: [{ expression: 'tuning', duration: 1_100 }],
  },
  twinkle: {
    priority: idle,
    level: 'idle',
    polite: true,
    steps: [{ expression: 'twinkling', duration: 1_200 }],
  },
  wink: {
    priority: idle,
    level: 'idle',
    polite: true,
    cooldown: 60_000,
    steps: [{ expression: 'hovered', duration: 900, wink: true }],
  },
});

export type BehaviourName = keyof typeof BEHAVIOURS;
