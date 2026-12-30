// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiCompanion, type CompanionActivity } from '../AiCompanion';
import {
  angleDelta,
  GestureDetector,
  type CompanionGesture,
} from '../AiCompanion/companionGestures';
import { CompanionMood } from '../AiCompanion/companionMood';
import { perform } from '../AiCompanion/companionActing';
import { BEHAVIOURS } from '../AiCompanion/companionBehaviours';
import { COMPANION_CONFIG } from '../AiCompanion/companionConfig';
import { EYE, eyePath, FACE, mouthPath } from '../AiCompanion/companionFace';
import {
  pullAftermath,
  pullExpression,
  pullIntensity,
  pullPose,
  stretch,
} from '../AiCompanion/companionPull';
import {
  blinkCover,
  COMPANION_POSES,
  type CompanionExpression,
  eyeOffset,
  gazeTowards,
  headTilt,
  MAX_HEAD_TILT,
  resolveExpression,
} from '../AiCompanion/companionModel';

describe('companion model', () => {
  const eye = { x: 500, y: 500 };

  it('aims the gaze along the real vector to the pointer, in every direction', () => {
    for (let degrees = 0; degrees < 360; degrees += 15) {
      const angle = (degrees * Math.PI) / 180;
      const gaze = gazeTowards(eye, {
        x: eye.x + Math.cos(angle) * 300,
        y: eye.y + Math.sin(angle) * 300,
      });
      expect(gaze.x * Math.cos(angle)).toBeGreaterThanOrEqual(0);
      expect(gaze.y * Math.sin(angle)).toBeGreaterThanOrEqual(0);
      // Undo the elliptical reach: the direction is exactly the pointer's.
      expect(Math.cos(Math.atan2(gaze.y / 5, gaze.x / 8) - angle)).toBeCloseTo(1, 6);
    }
    expect(gazeTowards(eye, eye)).toEqual({ x: 0, y: 0 });
  });

  const EXPRESSIONS = Object.keys(COMPANION_POSES) as CompanionExpression[];
  const points = (path: string) =>
    path
      .slice(1, -1)
      .split('L')
      .map((point) => point.split(' ').map(Number) as [number, number]);

  it('keeps both eyes inside the face screen throughout every performance', () => {
    const outside = new Set<string>();
    for (const name of EXPRESSIONS) {
      for (let t = 0; t <= 3_000; t += 150) {
        const pose = perform(name, t, 1);
        const outlines = ([-1, 1] as const).map((side) => ({
          side,
          rim: points(eyePath(side, pose)),
        }));
        for (let degrees = 0; degrees < 360; degrees += 45) {
          const angle = (degrees * Math.PI) / 180;
          const far = { x: Math.cos(angle) * 5000, y: Math.sin(angle) * 5000 };
          const offset = eyeOffset(gazeTowards({ x: 0, y: 0 }, far), pose);
          for (const { side, rim } of outlines) {
            for (const [rimX, rimY] of rim) {
              const x = side * EYE.offsetX + offset.x + rimX;
              const y = EYE.offsetY + pose.eyesY + offset.y + rimY;
              const cornerX = Math.max(0, Math.abs(x) - (FACE.halfWidth - FACE.radius));
              const cornerY = Math.max(0, Math.abs(y) - (FACE.halfHeight - FACE.radius));
              if (Math.hypot(cornerX, cornerY) > FACE.radius) outside.add(name);
            }
          }
        }
      }
    }
    expect([...outside]).toEqual([]);
  });

  it('draws every face from the same number of points, so any two can blend', () => {
    const poses = EXPRESSIONS.map((name) => COMPANION_POSES[name]);
    const eyes = poses.flatMap((pose) => [
      eyePath(-1, pose),
      eyePath(1, pose),
      eyePath(1, pose, 1),
    ]);
    expect(new Set(eyes.map((path) => points(path).length)).size).toBe(1);
    expect(new Set(poses.map((pose) => points(mouthPath(pose)).length)).size).toBe(1);
    expect(eyes.join('') + poses.map(mouthPath).join('')).not.toContain('NaN');
  });

  it('gives every expression a face of its own', () => {
    const faces = EXPRESSIONS.map((name) => JSON.stringify(COMPANION_POSES[name]));
    expect(new Set(faces).size).toBe(EXPRESSIONS.length);
  });

  it('opens the mouth for a yawn and nothing else', () => {
    const open = EXPRESSIONS.filter((name) =>
      [0, 200, 500, 900, 1_500, 2_500].some((t) => perform(name, t, 1).mouthOpen > 0),
    );
    expect(open).toEqual(['yawning']);
  });

  it('keeps every kind of moment within its intensity, and sleepers asleep at any', () => {
    const { idle, hover, play, strong, pull } = COMPANION_CONFIG.intensity;
    expect([idle, hover, play, strong, pull.to]).toEqual(
      [idle, hover, play, strong, pull.to].sort((a, b) => a - b),
    );
    expect(strong).toBeLessThanOrEqual(0.65);
    expect(pullIntensity(1)).toBeLessThanOrEqual(0.75);
    expect(perform('sleeping', 5_000, idle).upperLid).toBe(1);
  });

  it('feels an emotion by degrees', () => {
    const tilt = (intensity: number) => perform('angry', 1_000, intensity).browTilt;
    expect(tilt(0)).toBeCloseTo(COMPANION_POSES.idle.browTilt);
    expect(tilt(0.5)).toBeGreaterThan(tilt(0.2));
    expect(tilt(1)).toBeGreaterThan(tilt(0.5));
  });

  it('never tilts the head beyond its limit', () => {
    for (const pose of Object.values(COMPANION_POSES)) {
      expect(Math.abs(headTilt(8, pose))).toBeLessThanOrEqual(MAX_HEAD_TILT);
      expect(Math.abs(headTilt(-8, pose))).toBeLessThanOrEqual(MAX_HEAD_TILT);
    }
  });

  it('closes the eyes within a blink and leaves them open either side of it', () => {
    expect(blinkCover(0, 160)).toBe(0);
    expect(blinkCover(64, 160)).toBeCloseTo(1);
    expect(blinkCover(160, 160)).toBe(0);
  });

  it('ranks work, then pulling, then behaviours, sleep and hover', () => {
    const all = { pulled: null, acting: 'happy', hovered: true, rest: 'sleeping' } as const;
    expect(resolveExpression({ ...all, activity: 'thinking', pulled: 'raging' })).toBe('thinking');
    expect(resolveExpression({ ...all, activity: 'idle', pulled: 'raging' })).toBe('raging');
    expect(resolveExpression({ ...all, activity: 'idle' })).toBe('happy');
    expect(resolveExpression({ ...all, activity: 'idle', acting: null })).toBe('sleeping');
    const drowsy = { activity: 'idle', pulled: null, acting: null, rest: 'bored' } as const;
    expect(resolveExpression({ ...drowsy, hovered: true })).toBe('hovered');
    expect(resolveExpression({ ...drowsy, hovered: false })).toBe('bored');
  });
});

describe('companion pull', () => {
  it('resists more and more, and never passes its limit', () => {
    let last = 0;
    let give = Infinity;
    for (let distance = 20; distance <= 2_000; distance += 20) {
      const now = stretch(distance, 120);
      expect(now - last).toBeLessThan(give);
      expect(now).toBeLessThanOrEqual(120);
      give = now - last;
      last = now;
    }
  });

  it('tightens the face continuously rather than in jumps', () => {
    const mouth = (tension: number) => pullPose(tension).mouthOpen;
    for (let tension = 0.01; tension <= 1; tension += 0.01) {
      expect(Math.abs(mouth(tension) - mouth(tension - 0.01))).toBeLessThan(0.6);
    }
  });

  it('screams when stretched or held too much, and rages at a full stretch', () => {
    const calm = { peak: 0.2, held: 0, disturbed: false };
    expect(pullExpression(calm)).toBe('strained');
    expect(pullExpression({ ...calm, disturbed: true })).toBe('shocked');
    expect(pullExpression({ ...calm, peak: 0.6 })).toBe('screaming');
    expect(pullExpression({ ...calm, peak: 0.9 })).toBe('raging');
    expect(pullExpression({ ...calm, held: 6_000 })).toBe('screaming');
  });

  it('answers any one action with two faces at most, and a pull with one on top of its two', () => {
    for (const [name, { steps }] of Object.entries(BEHAVIOURS)) {
      expect(steps.length, name).toBeLessThanOrEqual(name.startsWith('pulled') ? 1 : 2);
    }
  });

  it('takes a pull harder the further, longer, more often or more rudely it comes', () => {
    const calm = { peak: 0.15, held: 200, disturbed: false, count: 1 };
    expect(pullAftermath(calm)).toBe('pulledLightly');
    expect(pullAftermath({ ...calm, disturbed: true })).toBe('pulledAbout');
    expect(pullAftermath({ ...calm, peak: 0.7 })).toBe('pulledHard');
    expect(pullAftermath({ ...calm, peak: 0.95 })).toBe('pulledFuriously');
    expect(pullAftermath({ ...calm, count: 4 })).toBe('pulledAgain');
  });
});

describe('companion gestures', () => {
  type Path = (progress: number) => [number, number];
  /** Runs a path through a detector at 60 samples a second. */
  const trace = (path: Path, duration: number, detector = new GestureDetector(), start = 0) => {
    const found: CompanionGesture[] = [];
    for (let at = 0; at <= duration; at += 16) {
      const [x, y] = path(at / duration);
      found.push(...detector.add({ at: start + at, x, y }));
    }
    return found;
  };
  const circle =
    (turns: number, radius = 100, squash = 1): Path =>
    (progress) => {
      const angle = progress * turns * Math.PI * 2;
      return [Math.cos(angle) * radius, Math.sin(angle) * radius * squash];
    };
  const spins = (found: CompanionGesture[]) =>
    found.flatMap((gesture) =>
      gesture.type === 'spin' ? [gesture.turns * gesture.direction] : [],
    );
  const types = (found: CompanionGesture[]) => found.map((gesture) => gesture.type);

  it('normalises angles across the ±π boundary', () => {
    expect(angleDelta(3.1, -3.1)).toBeCloseTo(Math.PI * 2 - 6.2);
    expect(angleDelta(-3.1, 3.1)).toBeCloseTo(6.2 - Math.PI * 2);
  });

  it('counts full turns in either direction, and nothing short of one', () => {
    expect(spins(trace(circle(0.95), 900))).toEqual([]);
    expect(spins(trace(circle(3.1), 2_400))).toEqual([1, 2, 3]);
    expect(spins(trace(circle(-3.1), 2_400))).toEqual([-1, -2, -3]);
    expect(spins(trace(circle(1.1, 110, 0.6), 900))).toEqual([1]);
  });

  it('starts over when the direction changes, the pointer pauses or strays', () => {
    const back: Path = (p) => circle(1)(p < 0.5 ? p * 1.6 : (1 - p) * 1.6);
    expect(spins(trace(back, 1_600))).toEqual([]);

    const paused = new GestureDetector();
    trace(circle(0.7), 700, paused);
    const rest: Path = (p) => circle(1)(0.7 + p * 0.7);
    expect(spins(trace(rest, 700, paused, 3_000))).toEqual([]);

    expect(spins(trace(circle(3, 400), 2_400))).toEqual([]);
    expect(spins(trace(circle(3, 12), 2_400))).toEqual([]);
  });

  it('does not mistake lines or random movement for circles', () => {
    const passing: Path = (p) => [-200 + p * 400, 40];
    const toAndFro: Path = (p) => [Math.sin(p * 40) * 200, 45];
    expect(spins(trace(passing, 600))).toEqual([]);
    expect(spins(trace(toAndFro, 3_000))).toEqual([]);

    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let run = 0; run < 40; run += 1) {
      const stops = Array.from({ length: 12 }, () => [random() * 440 - 220, random() * 440 - 220]);
      const wander: Path = (p) => {
        const at = Math.min(p * 11, 10.999);
        const [from, to] = [stops[Math.floor(at)]!, stops[Math.floor(at) + 1]!];
        const mix = at % 1;
        return [from[0]! + (to[0]! - from[0]!) * mix, from[1]! + (to[1]! - from[1]!) * mix];
      };
      const turns = spins(trace(wander, 5_000));
      expect(Math.max(0, ...turns.map(Math.abs))).toBeLessThan(2);
    }
  });

  it('recognises rubbing across the character, not a single pass or a circle', () => {
    expect(types(trace((p) => [Math.sin(p * Math.PI * 8) * 30, 3], 1_300))).toContain('tickle');
    expect(types(trace((p) => [-80 + p * 160, 0], 300))).not.toContain('tickle');
    expect(types(trace(circle(4, 60), 1_300))).not.toContain('tickle');
  });

  it('notices a quick retreat, but not a stroll', () => {
    const away: Path = (p) => [-100 - p * 500, 0];
    expect(types(trace(away, 2_000))).not.toContain('flee');
    expect(trace(away, 300)).toContainEqual({ type: 'flee' });
  });
});

describe('companion mood', () => {
  it('never stays cross', () => {
    const mood = new CompanionMood();
    for (let i = 0; i < 20; i += 1) mood.nudge(-0.5, 0);
    expect(mood.read(0)).toBe(-1);
    expect(mood.read(60_000)).toBeGreaterThan(-0.1);
  });

  it('counts teasing visits until they stop', () => {
    const mood = new CompanionMood();
    expect([0, 1_000, 2_000].map((at) => mood.visit(at))).toEqual([1, 2, 3]);
    expect(mood.visit(20_000)).toBe(1);
  });
});

describe('AiCompanion', () => {
  let container: HTMLDivElement;
  let root: Root;
  let reducedMotion: boolean;

  const render = (activity?: CompanionActivity, live?: boolean) =>
    act(() =>
      root.render(
        <button type="button">
          <AiCompanion activity={activity} live={live} />
        </button>,
      ),
    );
  const button = () => container.querySelector('button')!;
  const svg = () => container.querySelector('svg')!;
  const expression = () => svg().dataset.expression;
  const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const translation = (part: string) => {
    const value = svg().querySelector(`[data-part="${part}"]`)!.getAttribute('transform')!;
    const [, x, y] = /translate\((\S+) (\S+)\)/.exec(value)!;
    return { x: Number(x), y: Number(y) };
  };
  const pointer = (target: EventTarget, type: string, x = 0, y = 0, pointerType = 'mouse') =>
    act(() => {
      const event = new MouseEvent(type, { clientX: x, clientY: y });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      target.dispatchEvent(event);
    });

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        'setTimeout',
        'clearTimeout',
        'performance',
        'requestAnimationFrame',
        'cancelAnimationFrame',
      ],
    });
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    reducedMotion = false;
    vi.stubGlobal('matchMedia', () => ({
      matches: reducedMotion,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    // No double blinks, winks or directional surprises.
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return this.closest('button') ? new DOMRect(472, 472, 56, 56) : new DOMRect(0, 0, 1000, 1000);
    });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    // The pointer position outlives a companion on purpose; clear it between tests.
    document.documentElement.dispatchEvent(new Event('pointerleave'));
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('follows the pointer anywhere on the page and recentres when it leaves', () => {
    render();
    const rest = { left: translation('eye-left'), right: translation('eye-right') };

    for (const [x, y] of [
      [0, 0],
      [1000, 0],
      [0, 1000],
      [1000, 1000],
    ] as const) {
      pointer(window, 'pointermove', x, y);
      advance(1_000);
      for (const side of ['left', 'right'] as const) {
        const now = translation(`eye-${side}`);
        expect(Math.sign(now.x - rest[side].x)).toBe(x < 500 ? -1 : 1);
        expect(Math.sign(now.y - rest[side].y)).toBe(y < 500 ? -1 : 1);
      }
    }

    pointer(document.documentElement, 'pointerleave');
    advance(2_900);
    expect(translation('eye-left')).toEqual(rest.left);
  });

  it('smiles on hover, once, and settles when the pointer leaves', () => {
    render();
    pointer(button(), 'pointerenter');
    expect(expression()).toBe('hovered');
    pointer(button(), 'pointerleave');
    expect(expression()).toBe('idle');
    pointer(button(), 'pointerenter', 0, 0, 'touch');
    expect(expression()).toBe('idle');
  });

  it('blinks by itself between three and seven seconds', () => {
    render();
    const eye = () => svg().querySelector('[data-part="eye-shape-left"]')!.getAttribute('d')!;
    const height = () => {
      const ys = eye()
        .slice(1, -1)
        .split('L')
        .map((point) => Number(point.split(' ')[1]));
      return Math.max(...ys) - Math.min(...ys);
    };
    const open = eye();
    const openHeight = height();
    advance(4_900);
    expect(eye()).toBe(open);
    advance(170);
    expect(height()).toBeLessThan(openHeight * 0.5);
    advance(250);
    expect(eye()).toBe(open);
  });

  it('settles finished work by itself and holds an error', () => {
    render('thinking');
    advance(120_000);
    expect(expression()).toBe('thinking');
    render('responding');
    expect(expression()).toBe('responding');
    advance(1_200);
    expect(expression()).toBe('success');
    advance(2_000);
    expect(expression()).toBe('attentive');
    render('error');
    advance(5_000);
    expect(expression()).toBe('error');
  });

  /** Moves the pointer along a path relative to the companion's centre (500, 500). */
  const travel = (path: (progress: number) => [number, number], duration: number) => {
    for (let at = 0; at <= duration; at += 16) {
      const [x, y] = path(at / duration);
      pointer(window, 'pointermove', 500 + x, 500 + y);
      advance(16);
    }
  };
  const orbit = (turns: number) =>
    travel(
      (p) => {
        const angle = p * turns * Math.PI * 2;
        return [Math.cos(angle) * 100, Math.sin(angle) * 100];
      },
      Math.abs(turns) * 800,
    );

  it('gets bored, drowsy, then sleeps after a minute, whatever happens elsewhere', () => {
    render();
    for (let second = 0; second < 39; second += 1) {
      pointer(window, 'pointermove', second, 10);
      pointer(window, 'keydown');
      advance(1_000);
    }
    advance(1_500);
    expect(expression()).toBe('bored');
    advance(10_000);
    expect(expression()).toBe('yawning');
    advance(2_000);
    expect(expression()).toBe('sleepy');
    advance(8_000);
    expect(expression()).toBe('sleeping');
    pointer(window, 'pointermove', 10, 10);
    pointer(window, 'keydown');
    advance(5_000);
    expect(expression()).toBe('sleeping');
  });

  it('wakes gently for a slow approach and with a shock for a sudden one', () => {
    render();
    advance(61_000);
    travel((p) => [-400 + p * 300, 0], 2_000);
    expect(expression()).toBe('yawning');

    pointer(window, 'pointermove', 0, 0);
    advance(65_000);
    expect(expression()).toBe('sleeping');
    travel((p) => [-450 + p * 350, 0], 200);
    expect(expression()).toBe('shocked');
    advance(1_400);
    expect(expression()).toBe('happy');
    advance(1_600);
    expect(expression()).toBe('idle');
  });

  it('is startled by a click while asleep', () => {
    render();
    advance(61_000);
    act(() => button().click());
    expect(expression()).toBe('shocked');
    advance(1_400);
    expect(expression()).toBe('idle');
  });

  it.each([1, -1])('goes curious, dizzy, then cross when circled (direction %i)', (direction) => {
    render();
    orbit(1.05 * direction);
    expect(expression()).toBe('curious');
    advance(2_000);
    orbit(2.05 * direction);
    expect(expression()).toBe('dizzy');
    advance(3_000);
    orbit(3.05 * direction);
    advance(1_000);
    expect(expression()).toBe('angry');
    advance(3_000);
    expect(expression()).toBe('idle');
  });

  it('loses patience as the pointer keeps coming and going, then forgives', () => {
    render();
    const seen: (string | undefined)[] = [];
    for (let visit = 0; visit < 5; visit += 1) {
      travel((p) => [-100 + p * 95, 0], 300);
      seen.push(expression());
      travel((p) => [-5 - p * 95, 0], 300);
      advance(900);
    }
    expect(seen).toEqual(['idle', 'curious', 'suspicious', 'annoyed', 'angry']);
    advance(20_000);
    travel((p) => [-100 + p * 95, 0], 300);
    expect(expression()).toBe('idle');
  });

  it('laughs when tickled', () => {
    render();
    travel((p) => [Math.sin(p * Math.PI * 8) * 25, 0], 1_200);
    expect(expression()).toBe('laughing');
  });

  it('holds a stare, then grows embarrassed', () => {
    render();
    travel((p) => [-200 + p * 130, 0], 1_000);
    advance(5_100);
    expect(expression()).toBe('staring');
    advance(1_500);
    expect(expression()).toBe('embarrassed');
  });

  it('never plays around over real work', () => {
    for (const activity of ['thinking', 'error'] as const) {
      render(activity);
      orbit(3.2);
      expect(expression()).toBe(activity);
      advance(70_000);
      expect(expression()).toBe(activity);
    }
  });

  it('plays along in an open chat but never sleeps there', () => {
    render('attentive');
    advance(1_000);
    orbit(2.05);
    expect(expression()).toBe('dizzy');
    advance(100_000);
    expect(expression()).toBe('attentive');
  });

  it('scales its distances with its size', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(444, 444, 112, 112),
    );
    render();
    travel((p) => [-250 + p * 210, 0], 1_000);
    expect(expression()).toBe('idle');
    travel((p) => [Math.sin(p * Math.PI * 8) * 50, 0], 1_200);
    expect(expression()).toBe('laughing');
  });

  it('gets dizzy from fast scrolling and grumbles when a teaser runs away', () => {
    render();
    act(() => {
      for (let i = 0; i < 25; i += 1)
        window.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 }));
    });
    expect(expression()).toBe('dizzy');
    advance(1_900);
    for (let visit = 0; visit < 4; visit += 1) {
      travel((p) => [-60 + p * 55, 0], 160);
      travel((p) => [-5 - p * 55, 0], 160);
    }
    travel((p) => [-60 - p * 420, 0], 200);
    expect(expression()).toBe('smug');
  });

  it('welcomes the user back to the tab', () => {
    render();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    advance(61_000);
    hidden.mockReturnValue(false);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(expression()).toBe('excited');
  });

  it('draws every part the renderer moves', () => {
    render();
    const drawn = [...svg().querySelectorAll('[data-part]')].map((el) =>
      el.getAttribute('data-part'),
    );
    const paired = ['eye', 'eyeball', 'eye-shape', 'eye-clip', 'glint', 'glow'].concat([
      'swirl',
      'brow',
      'cheek',
    ]);
    const expected = ['head', 'ears', 'face', 'mouth', 'mouth-shape'].concat(
      ['tether', 'tether-line', 'tether-anchor'],
      paired.flatMap((part) => [`${part}-left`, `${part}-right`]),
    );
    expect(drawn.sort()).toEqual(expected.sort());
  });

  it('is excited by a click and happy about several', () => {
    render();
    act(() => button().click());
    expect(expression()).toBe('excited');
    act(() => {
      for (let i = 0; i < 3; i += 1) button().click();
    });
    advance(1_300);
    expect(expression()).toBe('happy');
    advance(2_300);
    expect(expression()).toBe('idle');
  });

  it('is not frightened by a pointer rushing at it', () => {
    render();
    travel((p) => [-450 + p * 340, 0], 180);
    expect(expression()).toBe('idle');
  });

  /* Pulling */

  const pointerEvent = (type: string, x: number, y: number, extra: object = {}) => {
    const event = new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true });
    const fields = { pointerType: 'mouse', pointerId: 7, isPrimary: true, ...extra };
    for (const [key, value] of Object.entries(fields)) Object.defineProperty(event, key, { value });
    return event;
  };
  const grab = (extra?: object) =>
    act(() => void svg().dispatchEvent(pointerEvent('pointerdown', 500, 500, extra)));
  const drag = (x: number, y: number, extra?: object) => {
    act(() => void window.dispatchEvent(pointerEvent('pointermove', 500 + x, 500 + y, extra)));
    advance(120);
  };
  const release = (extra?: object) =>
    act(() => {
      svg().dispatchEvent(pointerEvent('pointerup', 0, 0, extra));
      // Browsers follow a captured release with a click on the captor.
      button().dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    });
  const mover = () => svg().parentElement!;
  const displacement = () => {
    const found = /translate3d\((\S+)px, (\S+)px/.exec(mover().style.transform);
    return found ? Math.hypot(Number(found[1]), Number(found[2])) : 0;
  };

  it('gives way when pulled, never opens the chat, and springs back exactly', () => {
    const open = vi.fn();
    render();
    button().addEventListener('click', open);
    grab();
    drag(-40, 0);
    expect(expression()).toBe('strained');
    expect(document.body.style.userSelect).toBe('none');
    const some = displacement();
    drag(-900, 0);
    expect(expression()).toBe('raging');
    expect(displacement()).toBeGreaterThan(some);
    expect(displacement()).toBeLessThanOrEqual(120);

    release();
    expect(open).not.toHaveBeenCalled();
    expect(document.body.style.userSelect).toBe('');
    advance(1_500);
    expect(mover().style.transform).toBe('');
    expect(mover().dataset.pulled).toBeUndefined();

    act(() => button().click());
    act(() => void button().dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })));
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('keeps struggling for as long as it is held at a full stretch', () => {
    render();
    grab();
    drag(-900, 0);
    advance(4_000);
    const drawing = () => svg().querySelector('[data-part="head"]')!.getAttribute('transform');
    const eye = () => svg().querySelector('[data-part="eye-shape-left"]')!.getAttribute('d');
    const seen = { heads: new Set(), eyes: new Set(), places: [] as number[] };
    for (let i = 0; i < 40; i += 1) {
      advance(50);
      seen.heads.add(drawing());
      seen.eyes.add(eye());
      seen.places.push(displacement());
    }
    expect(expression()).toBe('raging');
    expect(seen.heads.size).toBeGreaterThan(15);
    expect(seen.eyes.size).toBeGreaterThan(5);
    expect(Math.max(...seen.places) - Math.min(...seen.places)).toBeGreaterThan(6);
    expect(Math.max(...seen.places)).toBeLessThanOrEqual(120);
    release();
    advance(1_500);
    expect(displacement()).toBe(0);
  });

  it('listens for focus on its button only, as an SVG that does becomes focusable', () => {
    const listen = vi.spyOn(EventTarget.prototype, 'addEventListener');
    const focusTargets = () =>
      listen.mock.calls.flatMap(([type], i) =>
        type === 'focus' ? [(listen.mock.contexts[i] as Element).tagName] : [],
      );
    act(() => root.render(<AiCompanion />));
    expect(svg().dataset.live).toBe('true');
    expect(focusTargets()).toEqual([]);
    render();
    expect(focusTargets()).toEqual(['BUTTON']);
    listen.mockRestore();
  });

  it('treats a press that barely moves as a click', () => {
    const open = vi.fn();
    render();
    button().addEventListener('click', open);
    grab();
    drag(5, 5);
    expect(displacement()).toBe(0);
    release();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('lets the keyboard open the chat even while it springs back', () => {
    const open = vi.fn();
    render();
    button().addEventListener('click', open);
    grab();
    drag(-60, 0);
    act(() => void svg().dispatchEvent(pointerEvent('pointerup', 0, 0)));
    act(() => button().click());
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('works by touch', () => {
    render();
    grab({ pointerType: 'touch' });
    drag(-60, -20, { pointerType: 'touch' });
    expect(displacement()).toBeGreaterThan(20);
    release({ pointerType: 'touch' });
    advance(1_500);
    expect(displacement()).toBe(0);
  });

  it('reacts to being let go by how far it was pulled, and loses patience with repeats', () => {
    render();
    const pullOnce = (distance: number) => {
      grab();
      drag(-distance, 0);
      drag(-distance, 0);
      release();
      advance(1_100);
    };
    pullOnce(18);
    expect(expression()).toBe('confused');
    advance(30_000);
    pullOnce(500);
    expect(expression()).toBe('raging');
    advance(3_000);
    pullOnce(18);
    pullOnce(18);
    pullOnce(18);
    expect(expression()).toBe('unimpressed');
    // Always forgives.
    advance(2_700);
    expect(expression()).toBe('idle');
  });

  it('is shocked when grabbed asleep', () => {
    render();
    advance(61_000);
    grab();
    drag(-30, 0);
    expect(expression()).toBe('shocked');
    drag(-100, 0);
    expect(expression()).toBe('screaming');
  });

  it('shows three faces at most from the grab until it is calm again', () => {
    render();
    const seen: string[] = [];
    const watch = (ms: number) => {
      for (let at = 0; at < ms; at += 40) {
        advance(40);
        const now = expression()!;
        if (now !== seen[seen.length - 1]) seen.push(now);
      }
    };
    grab();
    for (const distance of [15, 100, 400, 20, 200]) {
      drag(-distance, 0);
      watch(1_500);
    }
    release();
    watch(5_000);
    expect(seen).toEqual(['strained', 'screaming', 'raging', 'idle']);
  });

  it.each([
    ['the window loses focus', () => window.dispatchEvent(new Event('blur'))],
    ['the window is resized', () => window.dispatchEvent(new Event('resize'))],
    ['the pointer is cancelled', () => svg().dispatchEvent(pointerEvent('pointercancel', 0, 0))],
    ['the capture is lost', () => button().dispatchEvent(pointerEvent('lostpointercapture', 0, 0))],
  ])('goes home by itself when %s', (_, interrupt) => {
    render();
    grab();
    drag(-80, 0);
    act(() => void interrupt());
    drag(-200, 0);
    advance(1_500);
    expect(displacement()).toBe(0);
    expect(document.body.style.userSelect).toBe('');
  });

  it('leaves no trace when it disappears in the middle of a pull', () => {
    render();
    grab();
    drag(-80, 0);
    const host = mover();
    render(undefined, false);
    expect(host.style.transform).toBe('');
    expect(document.body.style.userSelect).toBe('');
  });

  it('keeps showing real work while pulled', () => {
    render('thinking');
    grab();
    drag(-90, 0);
    expect(displacement()).toBeGreaterThan(20);
    expect(expression()).toBe('thinking');
  });

  it('holds still for reduced motion but keeps its expressions', () => {
    reducedMotion = true;
    render();
    const rest = translation('eye-left');
    pointer(window, 'pointermove', 0, 0);
    advance(10_000);
    expect(translation('eye-left')).toEqual(rest);
    pointer(button(), 'pointerenter');
    expect(expression()).toBe('hovered');
  });

  it('stops when the tab is hidden, and leaves nothing running once unmounted', () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    render();
    advance(50);
    expect(svg().dataset.paused).toBe('true');
    expect(vi.getTimerCount()).toBe(0);

    hidden.mockReturnValue(false);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(svg().dataset.paused).toBeUndefined();
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    render(undefined, false);
    expect(vi.getTimerCount()).toBe(0);
    pointer(window, 'pointermove', 5, 5);
    expect(vi.getTimerCount()).toBe(0);
    expect(expression()).toBeUndefined();
  });
});
