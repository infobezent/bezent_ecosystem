import {
  browPath,
  EYE,
  eyePath,
  eyeSize,
  FACE,
  MOUTH_Y,
  mouthPath,
  type CompanionPose,
  type Side,
} from './companionFace';
import { eyeOffset, headTilt, type Point } from './companionModel';
import type { ElasticPull } from './companionPull';

export interface CompanionFrame {
  pose: CompanionPose;
  leftGaze: Point;
  rightGaze: Point;
  headGaze: Point;
  /** Lid cover from blinking or winking, on top of the pose's own. */
  leftBlink: number;
  rightBlink: number;
}

const unit = (value: number) => Math.max(0, Math.min(1, value)).toFixed(2);

/** Writes one frame to the character's `data-part` layers. Knows nothing about behaviour. */
export class CompanionRenderer {
  private readonly parts: Record<string, Element> = {};

  constructor(private readonly svg: SVGSVGElement) {
    svg.querySelectorAll('[data-part]').forEach((el) => {
      this.parts[el.getAttribute('data-part')!] = el;
    });
  }

  draw({ pose, leftGaze, rightGaze, headGaze, leftBlink, rightBlink }: CompanionFrame): void {
    const shiftX = headGaze.x * pose.gazeWeight;
    const shiftY = headGaze.y * pose.gazeWeight;
    const tilt = headTilt(headGaze.x, pose);
    const scaleX = pose.headScale * (1 + pose.headSquash * 0.7);
    const scaleY = pose.headScale * (1 - pose.headSquash);
    // Nearer layers travel further than farther ones, which reads as depth.
    this.move(
      'head',
      shiftX * 0.22 + pose.headX,
      shiftY * 0.35 + pose.headY,
      ` rotate(${tilt.toFixed(2)} 50 60) translate(50 70)` +
        ` scale(${scaleX.toFixed(3)} ${scaleY.toFixed(3)}) translate(-50 -70)`,
    );
    this.move('ears', shiftX * -0.16 - pose.headTurn * 0.6, 0);
    this.move('face', shiftX * 0.18 + pose.headTurn, shiftY * 0.2);

    this.drawEye('left', -1, pose, leftGaze, leftBlink);
    this.drawEye('right', 1, pose, rightGaze, rightBlink);

    const gaze = eyeOffset(headGaze, pose);
    const mouth = mouthPath(pose);
    this.move(
      'mouth',
      FACE.centerX + gaze.x * 0.5,
      FACE.centerY + MOUTH_Y + pose.mouthY + gaze.y * 0.4,
    );
    this.set('mouth-shape', 'd', mouth);
  }

  /** Moves the whole character for a pull, with its tether; null puts it back exactly. */
  drawPull(pull: ElasticPull | null): void {
    // The element around the drawing carries its shadow, so both move together.
    const mover = this.svg.parentElement;
    if (!mover) return;
    if (!pull) {
      mover.style.removeProperty('transform');
      delete mover.dataset.pulled;
      this.set('tether', 'opacity', '0');
      return;
    }
    const { x, y } = pull.position;
    const { angle, along, across } = pull.deformation();
    mover.dataset.pulled = pull.returning ? 'returning' : 'pulling';
    mover.style.transform =
      `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${angle.toFixed(4)}rad) ` +
      `scale(${along.toFixed(4)}, ${across.toFixed(4)}) rotate(${(-angle).toFixed(4)}rad)`;

    // Drawn inside the moving character, so the anchor lies back along the way it came.
    const scale = this.svg.clientWidth / 100 || 1;
    const distance = Math.hypot(x, y);
    const off = Math.atan2(y, x) - angle;
    const backX = -Math.cos(off) / along;
    const backY = -Math.sin(off) / across;
    const endX = ((backX * Math.cos(angle) - backY * Math.sin(angle)) * distance) / scale;
    const endY = ((backX * Math.sin(angle) + backY * Math.cos(angle)) * distance) / scale;
    this.set('tether-line', 'x2', endX.toFixed(2));
    this.set('tether-line', 'y2', endY.toFixed(2));
    this.set('tether-line', 'stroke-width', (6 - pull.tension * 4).toFixed(2));
    this.set('tether-anchor', 'cx', endX.toFixed(2));
    this.set('tether-anchor', 'cy', endY.toFixed(2));
    this.set('tether', 'opacity', Math.min(0.75, distance / 40).toFixed(2));
  }

  private drawEye(
    name: 'left' | 'right',
    side: Side,
    pose: CompanionPose,
    gaze: Point,
    blink: number,
  ): void {
    const offset = eyeOffset(gaze, pose);
    const x = FACE.centerX + side * EYE.offsetX + offset.x;
    const y = FACE.centerY + EYE.offsetY + pose.eyesY + offset.y;
    const { w, h } = eyeSize(side, pose);
    this.move(`eye-${name}`, x, y);

    const outline = eyePath(side, pose, blink);
    this.set(`eyeball-${name}`, 'opacity', unit(1 - pose.swirl));
    this.set(`eye-shape-${name}`, 'd', outline);
    this.set(`eye-clip-${name}`, 'd', outline);
    this.set(`swirl-${name}`, 'opacity', unit(pose.swirl));

    // The highlight leads the eye towards what it is looking at.
    const lead = { x: offset.x * 0.22, y: offset.y * 0.35 };
    this.move(`glint-${name}`, w * 0.28 + lead.x * 0.5, -h * 0.42 + lead.y * 0.5);

    const cover = Math.max(pose.upperLid + (side === 1 ? pose.lidSkew : 0), blink);
    this.set(`glow-${name}`, 'opacity', unit(pose.glow * (1 - Math.min(1, cover) * 0.8)));

    const raise = pose.browLift + (side === 1 ? pose.browRaise : 0);
    const browY = Math.max(-18.5, EYE.offsetY + pose.eyesY + offset.y * 0.6 - h - 3 - raise);
    this.move(
      `brow-${name}`,
      x - offset.x * 0.25,
      FACE.centerY + browY,
      ` rotate(${(side * -pose.browTilt).toFixed(1)})`,
    );
    this.set(`brow-${name}`, 'd', browPath(pose));
    this.set(`brow-${name}`, 'opacity', unit(pose.brow));
    this.set(`cheek-${name}`, 'opacity', unit(pose.blush));
  }

  private move(part: string, x: number, y: number, rest = ''): void {
    this.set(part, 'transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})${rest}`);
  }

  private set(part: string, name: string, value: string): void {
    this.parts[part]?.setAttribute(name, value);
  }
}
