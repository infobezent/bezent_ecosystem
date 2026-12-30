import { useEffect, useId, useRef } from 'react';
import { CompanionEngine } from './companionEngine';
import { browPath, EYE, eyePath, FACE, MOUTH_Y, mouthPath } from './companionFace';
import { COMPANION_POSES, type CompanionActivity } from './companionModel';
import './AiCompanion.css';

export interface AiCompanionProps {
  /**
   * What the assistant is doing right now. Finished work settles by itself:
   * `responding` plays into `success`, and `success` back into `attentive`.
   */
  activity?: CompanionActivity;
  /** Animate and follow the pointer. When false it is a still portrait with no listeners. */
  live?: boolean;
  /** React to circling, teasing, tickling and the like while the assistant has nothing to do. */
  playful?: boolean;
  className?: string;
}

const NEUTRAL = COMPANION_POSES.idle;
const EYES = [
  { name: 'left', side: -1, x: FACE.centerX - EYE.offsetX },
  { name: 'right', side: 1, x: FACE.centerX + EYE.offsetX },
] as const;
const EYE_Y = FACE.centerY + EYE.offsetY;
/** Two and a half turns outwards. */
const SWIRL = Array.from({ length: 46 }, (_, i) => {
  const angle = (i / 45) * Math.PI * 5;
  const radius = (i / 45) * 7.4;
  const x = (Math.cos(angle) * radius).toFixed(2);
  return `${i === 0 ? 'M' : 'L'}${x} ${(Math.sin(angle) * radius).toFixed(2)}`;
}).join('');
const SPARKLE = 'M0 -6.5Q0.8 -0.8 6.5 0Q0.8 0.8 0 6.5Q-0.8 0.8 -6.5 0Q-0.8 -0.8 0 -6.5Z';
const STARS = [
  [24, 17],
  [50, 9],
  [76, 17],
] as const;
/** x, y, scale */
const ZS = [
  [74, 22, 0.9],
  [83, 12, 1.2],
  [93, 1, 1.5],
] as const;

/**
 * The BEZENT AI character. Purely decorative (hidden from assistive technology),
 * so the control around it must carry the accessible name. It fills the width of
 * its container. Inside a button it reacts to that button's hover, focus and
 * clicks; otherwise to its own.
 *
 * React renders the drawing once. `CompanionEngine` moves the `data-part` layers.
 */
export function AiCompanion({
  activity = 'idle',
  live = true,
  playful = true,
  className = '',
}: AiCompanionProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const engineRef = useRef<CompanionEngine | null>(null);
  const activityRef = useRef(activity);
  // useId contains colons, which are not safe inside url(#…).
  const id = useId().replace(/:/g, '');
  const url = (name: string) => `url(#${id}-${name})`;

  useEffect(() => {
    const svg = svgRef.current;
    if (!live || !svg) return;
    const engine = new CompanionEngine(
      svg,
      svg.closest('button') ?? svg,
      activityRef.current,
      playful,
    );
    engineRef.current = engine;
    return () => {
      engineRef.current = null;
      engine.destroy();
    };
  }, [live, playful]);

  useEffect(() => {
    activityRef.current = activity;
    engineRef.current?.setActivity(activity);
  }, [activity]);

  return (
    <svg
      ref={svgRef}
      className={`bezent-companion ${className}`.trim()}
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id={`${id}-disc`} cx="35%" cy="22%" r="85%">
          <stop offset="0" className="bezent-companion__disc-from" />
          <stop offset="1" className="bezent-companion__disc-to" />
        </radialGradient>
        <linearGradient id={`${id}-ring`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="bezent-companion__lavender" />
          <stop offset="1" className="bezent-companion__blue" />
        </linearGradient>
        <linearGradient id={`${id}-shell`} x1="0.3" y1="0" x2="0.6" y2="1">
          <stop offset="0" className="bezent-companion__shell-from" />
          <stop offset="1" className="bezent-companion__shell-to" />
        </linearGradient>
        <linearGradient id={`${id}-eye`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="bezent-companion__eye-from" />
          <stop offset="1" className="bezent-companion__eye-to" />
        </linearGradient>
        <radialGradient id={`${id}-glow`}>
          <stop offset="0" className="bezent-companion__glow-from" />
          <stop offset="1" className="bezent-companion__glow-to" />
        </radialGradient>
        <linearGradient id={`${id}-sheen`} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" className="bezent-companion__sheen-from" />
          <stop offset="0.5" className="bezent-companion__sheen-to" />
        </linearGradient>
        <clipPath id={`${id}-screen`}>
          <rect
            x={FACE.centerX - FACE.halfWidth}
            y={FACE.centerY - FACE.halfHeight}
            width={FACE.halfWidth * 2}
            height={FACE.halfHeight * 2}
            rx={FACE.radius}
          />
        </clipPath>
        {EYES.map(({ name, side }) => (
          <clipPath key={name} id={`${id}-eye-${name}`}>
            <path data-part={`eye-clip-${name}`} d={eyePath(side, NEUTRAL)} />
          </clipPath>
        ))}
      </defs>

      {/* Back to the anchor while pulled; behind everything else. */}
      <g data-part="tether" className="bezent-companion__tether" opacity="0">
        <g transform="translate(50 50)">
          <line data-part="tether-line" x1="0" y1="0" x2="0" y2="0" />
          <circle data-part="tether-anchor" r="5" />
        </g>
      </g>
      <circle cx="50" cy="50" r="49" fill={url('disc')} />
      <g className="bezent-companion__ring">
        <circle cx="50" cy="50" r="47.5" fill="none" stroke={url('ring')} strokeWidth="1.5" />
      </g>
      <circle className="bezent-companion__orbit" cx="50" cy="50" r="47.5" fill="none" />

      <circle className="bezent-companion__shock" cx="50" cy="50" r="47.5" fill="none" />

      <g className="bezent-companion__float">
        <g data-part="head">
          <g data-part="ears" className="bezent-companion__ears">
            <rect x="7" y="42" width="12" height="20" rx="5" />
            <rect x="81" y="42" width="12" height="20" rx="5" />
          </g>
          <rect
            className="bezent-companion__shell"
            x="13"
            y="23"
            width="74"
            height="56"
            rx="26"
            fill={url('shell')}
          />
          <g data-part="face">
            <rect
              className="bezent-companion__screen"
              x={FACE.centerX - FACE.halfWidth}
              y={FACE.centerY - FACE.halfHeight}
              width={FACE.halfWidth * 2}
              height={FACE.halfHeight * 2}
              rx={FACE.radius}
            />
            <g clipPath={url('screen')}>
              {EYES.map(({ name, side, x }) => (
                <ellipse
                  key={name}
                  data-part={`cheek-${name}`}
                  className="bezent-companion__cheek"
                  cx={x + side * 6.5}
                  cy={FACE.centerY + 8}
                  rx="5"
                  ry="2.8"
                  opacity="0"
                />
              ))}
              {EYES.map(({ name, side, x }) => (
                <g key={name} data-part={`eye-${name}`} transform={`translate(${x} ${EYE_Y})`}>
                  <circle data-part={`glow-${name}`} r="14" fill={url('glow')} opacity="0.6" />
                  <g data-part={`eyeball-${name}`}>
                    <path
                      data-part={`eye-shape-${name}`}
                      className="bezent-companion__eye"
                      fill={url('eye')}
                      d={eyePath(side, NEUTRAL)}
                    />
                    <g clipPath={url(`eye-${name}`)}>
                      <circle
                        data-part={`glint-${name}`}
                        className="bezent-companion__glint"
                        r="1.4"
                        transform="translate(1.34 -3.02)"
                      />
                    </g>
                  </g>
                  <g data-part={`swirl-${name}`} opacity="0">
                    <path className="bezent-companion__swirl" d={SWIRL} />
                  </g>
                </g>
              ))}
              {EYES.map(({ name, x }) => (
                <path
                  key={name}
                  data-part={`brow-${name}`}
                  className="bezent-companion__brow"
                  transform={`translate(${x} ${EYE_Y - 10})`}
                  opacity="0"
                  d={browPath(NEUTRAL)}
                />
              ))}
              <g
                data-part="mouth"
                transform={`translate(${FACE.centerX} ${FACE.centerY + MOUTH_Y})`}
              >
                <path
                  data-part="mouth-shape"
                  className="bezent-companion__mouth"
                  d={mouthPath(NEUTRAL)}
                />
              </g>
              <rect
                className="bezent-companion__scan"
                x={FACE.centerX - FACE.halfWidth}
                y={FACE.centerY - FACE.halfHeight}
                width="22"
                height={FACE.halfHeight * 2}
              />
            </g>
            <rect
              x={FACE.centerX - FACE.halfWidth}
              y={FACE.centerY - FACE.halfHeight}
              width={FACE.halfWidth * 2}
              height={FACE.halfHeight * 2}
              rx={FACE.radius}
              fill={url('sheen')}
            />
          </g>
        </g>
      </g>
      <g transform="translate(83 20)">
        <path className="bezent-companion__sparkle" d={SPARKLE} />
      </g>
      <g className="bezent-companion__stars">
        {STARS.map(([x, y]) => (
          <g key={x} transform={`translate(${x} ${y}) scale(0.75)`}>
            <path className="bezent-companion__star" d={SPARKLE} />
          </g>
        ))}
      </g>
      {/* The comic-strip vein mark for "grr". */}
      <g transform="translate(82 21)">
        <path
          className="bezent-companion__grr"
          d="M-6 -2Q-2 -2 -2 -6M2 -6Q2 -2 6 -2M6 2Q2 2 2 6M-2 6Q-2 2 -6 2"
        />
      </g>
      <g className="bezent-companion__sweat">
        <path d="M90 27Q94 33 90 35Q86 33 90 27Z" />
      </g>
      <g className="bezent-companion__zs">
        {ZS.map(([x, y, size]) => (
          <g key={x} transform={`translate(${x} ${y}) scale(${size})`}>
            <path className="bezent-companion__z" d="M-3 -3H3L-3 3H3" />
          </g>
        ))}
      </g>
    </svg>
  );
}

export default AiCompanion;
