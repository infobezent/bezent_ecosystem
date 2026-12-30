import { hasPerformance, perform, PoseSpring, tempo } from './companionActing';
import { BEHAVIOURS, type Behaviour, type BehaviourName } from './companionBehaviours';
import { COMPANION_CONFIG as CONFIG } from './companionConfig';
import { EYE, type CompanionPose } from './companionFace';
import { GestureDetector, type CompanionGesture, type PointerSample } from './companionGestures';
import {
  approach,
  blinkCover,
  defaultLevel,
  gazeTowards,
  GAZE_LIMIT,
  isBusy,
  resolveExpression,
  restStage,
  type CompanionActivity,
  type CompanionExpression,
  type Point,
  type RestStage,
} from './companionModel';
import { CompanionMood } from './companionMood';
import {
  ElasticPull,
  pullAftermath,
  pullExpression,
  pullIntensity,
  pullPose,
} from './companionPull';
import { CompanionRenderer } from './companionRenderer';

const EYE_TAU = 65;
const EYE_RETURN_TAU = 380;
const HEAD_TAU = 210;
/** The size the distances in the configuration are written for. */
const BUTTON_SIZE = 56;
const REST: Point = { x: 0, y: 0 };

/** Last pointer position on the page, so a companion that has just mounted looks the right way. */
let lastPointer: Point | null = null;

type TimerName =
  | 'blink'
  | 'doubleBlink'
  | 'idle'
  | 'glance'
  | 'rest'
  | 'step'
  | 'next'
  | 'phase'
  | 'still'
  | 'crowded'
  | 'awkward'
  | 'swallow';

interface Blink {
  start: number;
  duration: number;
  wink: boolean;
}

/**
 * The companion's one controller: senses the user, decides what to show by
 * priority, and animates the SVG directly (React never re-renders for motion).
 * The frame loop runs only while something moves, and everything stops while
 * the tab is hidden.
 *
 * Playful behaviour never covers real thinking, responding, success or error
 * states, and the companion only falls asleep while the chat is closed.
 */
export class CompanionEngine {
  private readonly renderer: CompanionRenderer;
  private readonly gestures = new GestureDetector();
  private readonly mood = new CompanionMood();
  private readonly timers = new Map<TimerName, number>();
  private readonly abort = new AbortController();
  private readonly motionQuery: MediaQueryList | null;

  private acting: { name: BehaviourName; behaviour: Behaviour; step: number; at: number } | null =
    null;
  private readonly playedAt = new Map<BehaviourName, number>();
  private hovered = false;
  private rest: RestStage = 'awake';
  private expression: CompanionExpression;
  private expressionAt = performance.now();

  private readonly face: PoseSpring;
  private leftGaze: Point = { ...REST };
  private rightGaze: Point = { ...REST };
  private headGaze: Point = { ...REST };
  private blinks: Blink[] = [];
  private glance: Point | null = null;
  /** Where the pointer was when it left the page. */
  private vanished: Point | null = null;

  private frame = 0;
  private lastFrame = 0;
  private atRest = true;
  private rect: DOMRect | null = null;
  private rectAt = 0;
  private stillAt: Point | null = null;
  private over = false;
  /** A press that may yet turn out to be a click or a pull. */
  private press: { id: number; from: Point; disturbed: boolean } | null = null;
  private pull: ElasticPull | null = null;
  private pulls: number[] = [];
  private swallowClick = false;
  private seekUntil = -Infinity;
  private clicks: number[] = [];
  private scrolled: { at: number; distance: number }[] = [];

  /** Last interaction near the companion; the rest of the page does not keep it awake. */
  private lastCompany = performance.now();
  private lastPointerMove = -Infinity;
  private hiddenAt = 0;

  constructor(
    private readonly svg: SVGSVGElement,
    /** The element whose hover, focus and clicks the companion reacts to. */
    private readonly host: Element,
    private activity: CompanionActivity,
    private readonly canPlay = true,
  ) {
    this.renderer = new CompanionRenderer(svg);
    this.motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
    this.expression = this.resolve();
    this.face = new PoseSpring(perform(this.expression, 0, this.intensity));
    this.listen();
    this.svg.dataset.live = 'true';
    this.svg.dataset.expression = this.expression;
    this.enterActivity();
    // The chat has just opened: carry on from the click that opened it.
    if (activity === 'attentive') this.act('greet');
    if (document.hidden) this.pause();
    else this.schedule();
    this.refresh();
  }

  setActivity(activity: CompanionActivity): void {
    if (activity === this.activity) return;
    this.activity = activity;
    this.stopActing();
    this.glance = null;
    this.keepCompany();
    this.enterActivity();
    this.refresh();
  }

  destroy(): void {
    this.dropPull();
    this.abort.abort();
    this.clearTimers();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    delete this.svg.dataset.live;
    delete this.svg.dataset.paused;
    delete this.svg.dataset.expression;
    this.svg.style.removeProperty('--companion-intensity');
  }

  /* ── State ──────────────────────────────────────────────────────────── */

  /** Finished work settles by itself: responding → success → attentive. */
  private enterActivity(): void {
    this.clearTimer('phase');
    if (this.activity !== 'responding' && this.activity !== 'success') return;
    const responding = this.activity === 'responding';
    this.after('phase', responding ? CONFIG.respondingFor : CONFIG.successFor, () => {
      this.activity = responding ? 'success' : 'attentive';
      this.enterActivity();
      this.refresh();
    });
  }

  private resolve(): CompanionExpression {
    const { activity, acting, hovered, rest } = this;
    return resolveExpression({
      activity,
      pulled: this.pulledExpression(),
      acting: acting ? acting.behaviour.steps[acting.step]!.expression : null,
      hovered,
      rest,
    });
  }

  private refresh(): void {
    const next = this.resolve();
    if (next !== this.expression) {
      this.expression = next;
      this.expressionAt = performance.now();
      this.svg.dataset.expression = next;
    }
    // Effects such as stars and marks are as strong as the face.
    this.svg.style.setProperty('--companion-intensity', this.intensity.toFixed(2));
    this.requestFrame();
  }

  /** Acts out a behaviour unless something more important, or its own cooldown, forbids it. */
  private act(name: BehaviourName): boolean {
    const behaviour: Behaviour = BEHAVIOURS[name];
    const now = performance.now();
    if (this.reduced || isBusy(this.activity)) return false;
    if (this.acting) {
      const current = this.acting.behaviour.priority;
      if (behaviour.priority < current) return false;
      if (behaviour.polite && behaviour.priority === current) return false;
    }
    if (now - (this.playedAt.get(name) ?? -Infinity) < (behaviour.cooldown ?? 0)) return false;
    if (this.acting && behaviour.priority === this.acting.behaviour.priority) {
      // Let the current face be read first. Only the latest reaction waits its turn.
      const wait = this.acting.at + CONFIG.minimumShown - now;
      if (wait > 0) {
        this.after('next', wait, () => this.act(name));
        return true;
      }
    }
    this.clearTimer('next');

    this.playedAt.set(name, now);
    this.glance = null;
    this.acting = { name, behaviour, step: 0, at: now };
    this.playStep();
    return true;
  }

  private playStep(): void {
    const { behaviour, step } = this.acting!;
    const { duration, blink, wink } = behaviour.steps[step]!;
    this.after('step', duration, () => {
      if (step + 1 < behaviour.steps.length) {
        this.acting!.step += 1;
        this.playStep();
      } else {
        this.stopActing();
        this.refresh();
      }
    });
    this.refresh();
    if (blink) this.blink();
    if (wink) this.blink(280, true);
  }

  private stopActing(): void {
    this.acting = null;
    this.clearTimer('step');
    this.clearTimer('next');
  }

  private get reduced(): boolean {
    return this.motionQuery?.matches ?? false;
  }

  /** Teasing and antics are for a companion with nothing to do. */
  private get playful(): boolean {
    return this.canPlay && !isBusy(this.activity);
  }

  /* ── Rest ───────────────────────────────────────────────────────────── */

  /** Someone is here: start the way to sleep over. */
  private keepCompany(): void {
    this.lastCompany = performance.now();
    if (this.rest !== 'awake') {
      this.rest = 'awake';
      this.scheduleBlink();
      this.refresh();
    }
    if (!this.timers.has('rest')) this.scheduleRest();
  }

  /** One timer, set for the next stage; company in the meantime only moves the goal. */
  private scheduleRest(): void {
    this.clearTimer('rest');
    // An open chat keeps it awake.
    if (this.activity !== 'idle') return;
    if (this.pull) this.lastCompany = performance.now();
    const elapsed = performance.now() - this.lastCompany;
    const stage = restStage(elapsed);
    if (stage !== this.rest) {
      this.rest = stage;
      if (stage === 'sleepy') this.act('drowse');
      if (stage === 'sleeping') {
        this.stopActing();
        this.glance = null;
        this.clearTimer('blink');
        this.clearTimer('doubleBlink');
      }
      this.refresh();
    }
    if (stage === 'sleeping') return;
    const { bored, sleepy, asleep } = CONFIG.rest;
    const next = { awake: bored, bored: sleepy, sleepy: asleep }[stage];
    this.after('rest', next - elapsed, () => this.scheduleRest());
  }

  private wake(sudden: boolean): void {
    this.keepCompany();
    if (sudden) this.blinks = [];
    this.act(sudden ? 'shockedWake' : 'gentleWake');
  }

  /* ── Input ──────────────────────────────────────────────────────────── */

  private listen(): void {
    const { signal } = this.abort;
    const passive = { signal, passive: true };

    window.addEventListener('pointermove', this.onPointerMove, passive);
    window.addEventListener('wheel', this.onWheel, passive);
    // Layout may have moved the companion; measure again when the position is next needed.
    const forgetRect = () => (this.rect = null);
    window.addEventListener('resize', forgetRect, passive);
    window.addEventListener('scroll', forgetRect, { ...passive, capture: true });
    document.documentElement.addEventListener('pointerleave', this.onPointerGone, passive);
    document.addEventListener('focusin', this.onFocusElsewhere, passive);
    document.addEventListener('visibilitychange', this.onVisibility, { signal });
    this.motionQuery?.addEventListener?.('change', this.onMotionPreference, { signal });

    // First, and capturing: the click that ends a pull must reach nobody.
    this.host.addEventListener('click', this.onClickAfterPull, { signal, capture: true });
    this.host.addEventListener('pointerdown', this.onPress, { signal });
    window.addEventListener('pointerup', this.onRelease, { signal });
    window.addEventListener('pointercancel', this.onRelease, { signal });
    this.host.addEventListener('lostpointercapture', this.onRelease, { signal });
    window.addEventListener('blur', this.letGo, { signal });
    window.addEventListener('resize', this.letGo, { signal });

    this.host.addEventListener('pointerenter', this.onEnter, passive);
    this.host.addEventListener('pointerleave', this.onLeave, passive);
    // Chrome makes an SVG focusable, ring and all, once it has a focus listener.
    if (!(this.host instanceof SVGElement)) {
      this.host.addEventListener('focus', this.onFocus, { signal });
      this.host.addEventListener('blur', this.onLeave, { signal });
    }
    this.host.addEventListener('click', this.onClick, { signal });
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    this.dragTo(event);
    if (event.pointerType === 'touch') return;
    const at = performance.now();
    lastPointer = { x: event.clientX, y: event.clientY };
    this.vanished = null;
    this.lastPointerMove = at;
    // Sensed here rather than per frame, so slow frames never swallow part of a gesture.
    const center = this.reduced || this.pull ? null : this.measure(at);
    if (center) {
      const scale = this.rect!.width / BUTTON_SIZE;
      const x = (lastPointer.x - center.x) / scale;
      const y = (lastPointer.y - center.y) / scale;
      this.sense({ at, x, y });
    }
    this.requestFrame();
  };

  private readonly onPointerGone = (): void => {
    this.vanished = lastPointer;
    lastPointer = null;
    this.stillAt = null;
    this.clearTimer('still');
    this.gestures.reset().forEach(this.onGesture);
    this.requestFrame();
  };

  private readonly onEnter = (event: Event): void => {
    if ((event as PointerEvent).pointerType !== 'touch') this.welcome();
  };

  private readonly onFocus = (): void => {
    if (!this.host.matches(':focus-visible')) return;
    if (this.rest === 'sleeping') this.wake(false);
    this.welcome();
  };

  private welcome(): void {
    if (this.hovered) return;
    this.hovered = true;
    this.blink();
    this.refresh();
  }

  private readonly onLeave = (): void => {
    this.hovered = false;
    this.refresh();
  };

  private readonly onClick = (): void => {
    const now = performance.now();
    const { count, within } = CONFIG.clicks;
    const asleep = this.rest === 'sleeping';
    this.keepCompany();
    this.mood.nudge(0.3, now);
    this.clicks = [...this.clicks.filter((at) => now - at < within), now];
    if (asleep) {
      this.act('startledClick');
    } else if (this.clicks.length >= count) {
      this.clicks = [];
      this.act('delight');
    } else if (this.acting?.name !== 'delight') {
      this.blink();
      this.act('greet');
    }
  };

  private readonly onWheel = (event: WheelEvent): void => {
    if (!this.playful || this.rest === 'sleeping') return;
    const at = performance.now();
    // Lines and pages (deltaMode 1 and 2) are roughly converted to pixels.
    const unit = [1, 16, 400][event.deltaMode] ?? 1;
    this.scrolled = this.scrolled.filter((item) => at - item.at < CONFIG.scroll.within);
    this.scrolled.push({ at, distance: Math.abs(event.deltaY) * unit });
    if (this.scrolled.reduce((sum, item) => sum + item.distance, 0) > CONFIG.scroll.distance) {
      this.scrolled = [];
      this.act('scrolled');
    }
  };

  /** Looks up at what a keyboard user has just moved to. */
  private readonly onFocusElsewhere = (event: FocusEvent): void => {
    const target = event.target;
    if (!(target instanceof Element) || this.host.contains(target)) return;
    if (this.rest === 'sleeping' || this.reduced) return;
    if (performance.now() - this.lastPointerMove < CONFIG.idle.afterRest) return;
    const { left, top, width, height } = target.getBoundingClientRect();
    this.lookAt({ x: left + width / 2, y: top + height / 2 }, 1_200);
  };

  private readonly onVisibility = (): void => {
    if (document.hidden) {
      this.pause();
      return;
    }
    delete this.svg.dataset.paused;
    this.enterActivity();
    this.schedule();
    if (this.playful && performance.now() - this.hiddenAt >= CONFIG.welcomeBackAfter) {
      this.keepCompany();
      this.act('welcomeBack');
    }
    this.refresh();
  };

  private readonly onMotionPreference = (): void => {
    this.settle();
    this.enterActivity();
    this.schedule();
    this.refresh();
  };

  private pause(): void {
    this.settle();
    this.hiddenAt = performance.now();
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.atRest = true;
    this.svg.dataset.paused = 'true';
  }

  /** Drops everything in progress. */
  private settle(): void {
    this.clearTimers();
    this.dropPull();
    this.swallowClick = false;
    this.acting = null;
    this.glance = null;
    this.blinks = [];
    this.stillAt = null;
    this.gestures.reset();
    this.over = false;
  }

  /* ── Pulling ────────────────────────────────────────────────────────── */

  private readonly onPress = (event: Event): void => {
    const { button, isPrimary, pointerId, clientX, clientY } = event as PointerEvent;
    this.swallowClick = false;
    if (button !== 0 || isPrimary === false || this.reduced || !this.canPlay) return;
    // Caught on its way back: it has to land before it can be grabbed again.
    if (this.pull) return;
    this.press = {
      id: pointerId,
      from: { x: clientX, y: clientY },
      disturbed: this.rest === 'sleeping',
    };
  };

  private dragTo(event: PointerEvent): void {
    const { press } = this;
    if (!press || event.pointerId !== press.id) return;
    const pointer = { x: event.clientX, y: event.clientY };
    if (!this.pull) {
      const travelled = Math.hypot(pointer.x - press.from.x, pointer.y - press.from.y);
      if (travelled <= CONFIG.pull.threshold) return;
      if (!this.startPull(press)) return;
    }
    // Touch has no hover to set this, and a pulled companion looks at its captor.
    lastPointer = pointer;
    this.pull!.moveTo(pointer);
    this.requestFrame();
  }

  private startPull(press: { id: number; from: Point; disturbed: boolean }): boolean {
    this.rect = null;
    const now = performance.now();
    const anchor = this.measure(now);
    if (!anchor) return false;

    this.stopActing();
    this.glance = null;
    this.blinks = [];
    this.gestures.reset();
    this.over = false;
    for (const name of ['still', 'crowded', 'awkward'] as const) this.clearTimer(name);
    this.keepCompany();

    const { max, maxShare, forgetAfter, bracedShare } = CONFIG.pull;
    this.pulls = this.pulls.filter((at) => now - at < forgetAfter);
    const braced = this.pulls.length >= 3 ? bracedShare : 1;
    const reach = Math.min(max, Math.min(window.innerWidth, window.innerHeight) * maxShare);
    this.pull = new ElasticPull(
      anchor,
      press.from,
      reach * braced,
      this.room(anchor),
      now,
      press.disturbed,
    );
    this.swallowClick = true;
    try {
      this.host.setPointerCapture(press.id);
    } catch {
      // The pointer is already gone; its release event still ends the pull.
    }
    document.body.style.setProperty('user-select', 'none');
    return true;
  }

  /** How far the companion can go each way and stay visible. */
  private room(anchor: Point): { left: number; top: number; right: number; bottom: number } {
    let left = 0;
    let top = 0;
    let right = window.innerWidth;
    let bottom = window.innerHeight;
    for (let el = this.host.parentElement; el; el = el.parentElement) {
      if (getComputedStyle(el).overflowY === 'visible') continue;
      const box = el.getBoundingClientRect();
      if (box.width === 0) continue;
      left = Math.max(left, box.left);
      top = Math.max(top, box.top);
      right = Math.min(right, box.right);
      bottom = Math.min(bottom, box.bottom);
    }
    const half = this.rect!.width / 2 + 4;
    return {
      left: Math.min(0, left + half - anchor.x),
      top: Math.min(0, top + half - anchor.y),
      right: Math.max(0, right - half - anchor.x),
      bottom: Math.max(0, bottom - half - anchor.y),
    };
  }

  private readonly onRelease = (event: Event): void => {
    if (this.press && (event as PointerEvent).pointerId === this.press.id) this.letGo();
  };

  private readonly letGo = (): void => {
    this.press = null;
    if (!this.pull || this.pull.returning) return;
    this.pull.release();
    document.body.style.removeProperty('user-select');
    // The click, if there is one, follows at once; later ones are the user's own.
    this.after('swallow', 60, () => (this.swallowClick = false));
    this.keepCompany();
    this.refresh();
  };

  private readonly onClickAfterPull = (event: Event): void => {
    // Keyboard activation has no pointer behind it (detail 0) and always counts.
    if (!this.swallowClick || (event as MouseEvent).detail === 0) return;
    this.swallowClick = false;
    event.stopImmediatePropagation();
    event.preventDefault();
  };

  private pulledExpression(): CompanionExpression | null {
    const { pull } = this;
    if (!pull) return null;
    return pullExpression(pull);
  }

  /** Back on the anchor: now it says what it thinks of that. */
  private land(pull: ElasticPull): void {
    const now = performance.now();
    this.dropPull();
    this.pulls.push(now);
    const { peak, held, disturbed } = pull;
    this.mood.nudge(-0.3 * peak, now);
    this.act(pullAftermath({ peak, held, disturbed, count: this.pulls.length }));
    this.refresh();
  }

  /** Ends any pull on the spot and removes every trace of it. */
  private dropPull(): void {
    this.press = null;
    if (!this.pull) return;
    this.pull = null;
    this.rect = null;
    document.body.style.removeProperty('user-select');
    this.renderer.drawPull(null);
  }

  /* ── Gestures ───────────────────────────────────────────────────────── */

  private sense(sample: PointerSample): void {
    const distance = Math.hypot(sample.x, sample.y);
    const found = this.gestures.add(sample);
    if (!this.playful) return;

    if (this.rest === 'sleeping') {
      if (distance <= CONFIG.wake.radius) {
        this.wake(this.gestures.closingSpeed >= CONFIG.wake.suddenSpeed);
      }
      return;
    }
    if (distance <= CONFIG.near) {
      this.keepCompany();
      if (sample.at < this.seekUntil) {
        this.seekUntil = -Infinity;
        this.act('found');
      }
    }
    this.watchStillness(sample, distance);
    found.forEach(this.onGesture);
  }

  private readonly onGesture = (gesture: CompanionGesture): void => {
    if (!this.playful) return;
    const now = performance.now();
    switch (gesture.type) {
      case 'spin':
        this.mood.nudge(-0.2, now);
        if (gesture.turns === 1) this.act('spinOnce');
        else if (gesture.turns === 2) this.act('spinTwice');
        else if (gesture.turns > 3 || !this.act('spinThrice')) this.act('spinAgain');
        break;
      case 'tickle':
        this.mood.nudge(0.3, now);
        this.act('tickled');
        break;
      case 'flee':
        if (this.mood.read(now) < -0.15) this.act('relief');
        else if (this.act('search')) this.seekUntil = now + CONFIG.seekFor;
        break;
      case 'enter':
        this.onVisit(now);
        break;
      case 'leave':
        this.over = false;
        this.clearTimer('crowded');
        this.clearTimer('awkward');
        if (this.acting?.name === 'awkward' || this.acting?.name === 'crowded') {
          this.stopActing();
          this.refresh();
        }
        break;
    }
  };

  private onVisit(now: number): void {
    this.over = true;
    const visits = this.mood.visit(now);
    this.mood.nudge(visits > 2 ? -0.25 : 0.1, now);
    this.after('crowded', CONFIG.personalSpace.curiousAfter, () => this.act('crowded'));
    this.after('awkward', CONFIG.personalSpace.awkwardAfter, () => this.act('awkward'));

    if (visits === 2) this.act('teaseCurious');
    else if (visits === 3) this.act('teaseSuspicious');
    else if (visits === 4) this.act('teaseAnnoyed');
    else if (visits > 6 && this.act('teaseFurious')) return;
    else if (visits > 4 && !this.act('teaseAngry')) this.act('teaseAnnoyed');
  }

  /** A pointer resting beside the companion becomes a staring contest. */
  private watchStillness(sample: PointerSample, distance: number): void {
    const { distance: slack, stareAfter } = CONFIG.still;
    const from = this.stillAt;
    if (from && Math.hypot(sample.x - from.x, sample.y - from.y) <= slack) return;
    this.stillAt = { x: sample.x, y: sample.y };
    this.clearTimer('still');
    if (distance > CONFIG.near) return;
    this.after('still', stareAfter, () => {
      if (!this.over) this.act('stare');
    });
  }

  /* ── Unprompted behaviour ───────────────────────────────────────────── */

  private schedule(): void {
    this.scheduleRest();
    if (this.rest !== 'sleeping') this.scheduleBlink();
    this.scheduleIdle();
  }

  private get drowsy(): boolean {
    return this.rest === 'bored' || this.rest === 'sleepy';
  }

  private scheduleBlink(): void {
    const { min, spread, duration, drowsyDuration, doubleChance } = CONFIG.blink;
    this.after('blink', min + Math.random() * spread, () => {
      this.blink(this.drowsy ? drowsyDuration : duration);
      if (Math.random() < doubleChance) this.after('doubleBlink', 240, () => this.blink());
      this.scheduleBlink();
    });
  }

  private blink(duration: number = CONFIG.blink.duration, wink = false): void {
    if (this.reduced || this.pull || this.rest === 'sleeping') return;
    if (this.expression === 'shocked') return;
    this.blinks.push({ start: performance.now(), duration, wink });
    this.requestFrame();
  }

  private scheduleIdle(): void {
    this.after('idle', CONFIG.idle.min + Math.random() * CONFIG.idle.spread, () => {
      this.fidget();
      this.scheduleIdle();
    });
  }

  /** One small thing of its own accord, when nobody is asking for its attention. */
  private fidget(): void {
    const now = performance.now();
    const quiet = now - this.lastPointerMove > CONFIG.idle.afterRest;
    if (this.reduced || this.acting || this.pull || this.hovered || !quiet) return;
    if (isBusy(this.activity) || this.rest === 'sleeping' || this.rest === 'sleepy') return;

    const look = (x: number, y: number) => () =>
      this.lookTowards({ x: x * GAZE_LIMIT.x, y: y * GAZE_LIMIT.y }, 900 + Math.random() * 600);
    const looks = [look(0, -0.8), look(-0.8, 0), look(0.8, 0), look(0.6, 0.5)];
    const { vanished } = this;
    // Remembers where the pointer went and checks there now and then.
    if (vanished) looks.push(() => this.lookAt(vanished, 1_200));

    let options: (() => unknown)[] = looks;
    if (this.playful && this.rest === 'awake') {
      const antics: BehaviourName[] = ['tilt', 'raiseBrow', 'tuneHeadphones', 'yawn', 'wink'];
      antics.push('smile', 'twinkle');
      if (this.mood.read(now) > CONFIG.mood.cheerfulAbove) antics.push('smile', 'twinkle', 'wink');
      options = [...looks, ...antics.map((name) => () => this.act(name))];
    }
    options[Math.floor(Math.random() * options.length)]!();
  }

  private lookAt(target: Point, duration: number): void {
    const center = this.measure(performance.now());
    if (center) this.lookTowards(gazeTowards(center, target), duration);
  }

  private lookTowards(gaze: Point, duration: number): void {
    this.glance = gaze;
    this.after('glance', duration, () => {
      this.glance = null;
      this.requestFrame();
    });
    this.requestFrame();
  }

  /* ── Frame loop ─────────────────────────────────────────────────────── */

  private requestFrame(): void {
    if (this.frame || this.abort.signal.aborted || document.hidden) return;
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (): void => {
    this.frame = 0;
    const now = performance.now();
    // Real elapsed time, so slow frames do not slow the motion; the first frame after a rest has none.
    const dt = this.atRest ? 16 : now - this.lastFrame;
    this.lastFrame = now;

    const { pull } = this;
    if (pull) {
      pull.step(now, dt);
      if (pull.done) this.land(pull);
      else {
        this.renderer.drawPull(pull);
        this.refresh();
      }
    }

    const [left, right] = this.gazeTargets(now);
    let moving = this.pull !== null;

    const ease = (from: number, to: number, tau: number, epsilon: number) => {
      const value = this.reduced ? to : approach(from, to, dt, tau);
      if (Math.abs(value - to) < epsilon) return to;
      moving = true;
      return value;
    };
    const easePoint = (point: Point, to: Point, tau: number) => {
      point.x = ease(point.x, to.x, tau, 0.02);
      point.y = ease(point.y, to.y, tau, 0.02);
    };

    const acts = hasPerformance(this.expression) && !this.reduced;
    if (this.reduced) this.face.snap(perform(this.expression, 0, this.intensity));
    else if (this.face.step(this.targetPose(now), dt, tempo(this.expression))) moving = true;

    const eyeTau = lastPointer || this.glance ? EYE_TAU : EYE_RETURN_TAU;
    easePoint(this.leftGaze, left, eyeTau);
    easePoint(this.rightGaze, right, eyeTau);
    // The head follows the same target as the eyes, only later.
    easePoint(
      this.headGaze,
      { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 },
      Math.max(HEAD_TAU, eyeTau),
    );

    this.blinks = this.blinks.filter((blink) => now - blink.start < blink.duration);
    let leftBlink = 0;
    let rightBlink = 0;
    for (const { start, duration, wink } of this.blinks) {
      const cover = blinkCover(now - start, duration);
      rightBlink = Math.max(rightBlink, cover);
      if (!wink) leftBlink = Math.max(leftBlink, cover);
    }
    const { pose } = this.face;
    const { leftGaze, rightGaze, headGaze } = this;
    // Pointer movement that changes nothing, such as while asleep, costs no drawing.
    if (moving || !this.atRest || this.reduced) {
      this.renderer.draw({ pose, leftGaze, rightGaze, headGaze, leftBlink, rightBlink });
    }

    this.atRest = !moving && !acts && this.blinks.length === 0;
    if (!this.atRest) this.requestFrame();
  };

  /** How strongly the current moment is acted; see `CONFIG.intensity`. */
  private get intensity(): number {
    const { pull, acting, expression } = this;
    if (isBusy(this.activity)) return CONFIG.intensity[defaultLevel(expression)];
    if (pull) return pullIntensity(pull.returning ? pull.peak : pull.tension);
    return CONFIG.intensity[acting?.behaviour.level ?? defaultLevel(expression)];
  }

  private targetPose(now: number): CompanionPose {
    const { pull, expression, intensity } = this;
    const elapsed = now - this.expressionAt;
    // The face tightens continuously with the stretch, not in jumps between stages.
    if (pull && !pull.returning && expression !== 'shocked' && !isBusy(this.activity)) {
      if (expression === 'raging') return perform(expression, elapsed, intensity);
      // Once it cries out it goes on, even if the stretch eases off.
      const least = expression === 'screaming' ? CONFIG.pull.strong : 0;
      return perform(expression, elapsed, intensity, pullPose(Math.max(pull.tension, least)));
    }
    return perform(expression, elapsed, intensity);
  }

  /** The companion's centre on the page, or null while it is not displayed. */
  private measure(now: number): Point | null {
    if (this.pull) {
      const { anchor, position } = this.pull;
      return { x: anchor.x + position.x, y: anchor.y + position.y };
    }
    if (!this.rect || now - this.rectAt > CONFIG.measureEvery) {
      this.rect = this.host.getBoundingClientRect();
      this.rectAt = now;
    }
    const { left, top, width, height } = this.rect;
    return width === 0 ? null : { x: left + width / 2, y: top + height / 2 };
  }

  /** Each eye aims for itself, so they converge on a pointer that is close by. */
  private gazeTargets(now: number): [Point, Point] {
    const center = lastPointer ? this.measure(now) : null;
    if (this.reduced) return [REST, REST];

    if (this.glance) return [this.glance, this.glance];
    if (!center || !lastPointer || this.expression === 'sleeping') return [REST, REST];

    const unit = (this.rect?.width ?? BUTTON_SIZE) / 100;
    const aim = (side: number) =>
      gazeTowards({ x: center.x + side * EYE.offsetX * unit, y: center.y }, lastPointer!);
    return [aim(-1), aim(1)];
  }

  /* ── Timers ─────────────────────────────────────────────────────────── */

  private after(name: TimerName, delay: number, run: () => void): void {
    this.clearTimer(name);
    this.timers.set(
      name,
      window.setTimeout(() => {
        this.timers.delete(name);
        run();
      }, delay),
    );
  }

  private clearTimer(name: TimerName): void {
    window.clearTimeout(this.timers.get(name));
    this.timers.delete(name);
  }

  private clearTimers(): void {
    this.timers.forEach((id) => window.clearTimeout(id));
    this.timers.clear();
  }
}
