import { StrictMode, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AiCompanion, Button } from '../components';
import { BEHAVIOURS, type Behaviour } from '../components/AiCompanion/companionBehaviours';
import { COMPANION_CONFIG } from '../components/AiCompanion/companionConfig';
import { perform, PoseSpring, tempo } from '../components/AiCompanion/companionActing';
import {
  COMPANION_POSES,
  defaultLevel,
  type CompanionExpression,
} from '../components/AiCompanion/companionModel';
import { CompanionRenderer } from '../components/AiCompanion/companionRenderer';
import '../styles/globals.css';
import './companionGallery.css';

/**
 * Development-only review page for the AI companion's expressions. It drives the
 * same poses, performances, springs and renderer as the product.
 */

const EXPRESSIONS = Object.keys(COMPANION_POSES) as CompanionExpression[];
/** The telling moment of each performance, for the still picture. */
const TELLING: Partial<Record<CompanionExpression, number>> = {
  laughing: 82,
  yawning: 1_100,
  eyeroll: 700,
  success: 330,
  excited: 280,
  sulking: 900,
  furious: 450,
  bored: 1_000,
  annoyed: 600,
  dizzy: 260,
};
/** The level each expression has in the product, where its card starts. */
function productIntensity(expression: CompanionExpression): number {
  const { intensity } = COMPANION_CONFIG;
  if (expression === 'strained' || expression === 'tugged') return intensity.pull.from;
  if (expression === 'screaming' || expression === 'raging') return intensity.pull.to;
  const levels = Object.values<Behaviour>(BEHAVIOURS)
    .filter(({ steps }) => steps.some((step) => step.expression === expression))
    .map(({ level }) => intensity[level]);
  return Math.max(intensity[defaultLevel(expression)], ...levels);
}
const DEMO_FOR = 3_200;
const AHEAD = { x: 0, y: 0 };

function useDriver(
  expression: CompanionExpression,
  intensity: number,
  run: number,
  still: boolean,
) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const svg = ref.current?.querySelector('svg');
    if (!svg) return;
    const renderer = new CompanionRenderer(svg);
    const face = new PoseSpring(COMPANION_POSES.idle);
    const draw = () =>
      renderer.draw({
        pose: face.pose,
        leftGaze: AHEAD,
        rightGaze: AHEAD,
        headGaze: AHEAD,
        leftBlink: 0,
        rightBlink: 0,
      });
    svg.dataset.expression = expression;
    svg.style.setProperty('--companion-intensity', String(intensity));
    if (still) {
      face.snap(perform(expression, TELLING[expression] ?? 700, intensity));
      draw();
      return;
    }
    svg.dataset.live = 'true';
    let frame = 0;
    let last = performance.now();
    const start = last + 350;
    const tick = () => {
      const now = performance.now();
      const t = now - start;
      const shown = t < 0 || t > DEMO_FOR ? 'idle' : expression;
      svg.dataset.expression = shown;
      face.step(perform(shown, Math.max(0, t), intensity), now - last, tempo(shown));
      last = now;
      draw();
      if (t < DEMO_FOR + 1_200) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [expression, intensity, run, still]);
  return ref;
}

function ExpressionCard({
  expression,
  name,
  runAll,
}: {
  expression: CompanionExpression;
  name: string;
  runAll: number;
}) {
  const [run, setRun] = useState(0);
  const [intensity, setIntensity] = useState(() => productIntensity(expression));
  const still = useDriver(expression, intensity, 0, true);
  const actual = useDriver(expression, intensity, 0, true);
  const demo = useDriver(expression, intensity, run + runAll, false);
  return (
    <section className="companion-gallery__card" aria-label={name}>
      <strong>{name}</strong>
      <div className="companion-gallery__faces">
        <div ref={still} className="companion-gallery__still">
          <AiCompanion live={false} />
        </div>
        <div ref={actual} className="companion-gallery__actual">
          <AiCompanion live={false} />
        </div>
      </div>
      <div className="companion-gallery__controls">
        <div ref={demo} className="companion-gallery__demo">
          <AiCompanion live={false} />
        </div>
        <label>
          Intensity {Math.round(intensity * 100)}%
          <br />
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={intensity}
            onChange={(event) => setIntensity(Number(event.target.value))}
          />
        </label>
        <Button size="sm" variant="secondary" onClick={() => setRun((count) => count + 1)}>
          Replay
        </Button>
      </div>
    </section>
  );
}

function CompanionGallery() {
  const [named, setNamed] = useState(true);
  const [dark, setDark] = useState(false);
  const [runAll, setRunAll] = useState(0);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);
  // Without names the order is shuffled too, so position gives nothing away.
  const order = useMemo(() => {
    if (named) return EXPRESSIONS;
    return EXPRESSIONS.map((value) => ({ value, key: Math.random() }))
      .sort((a, b) => a.key - b.key)
      .map(({ value }) => value);
  }, [named]);

  return (
    <main className="companion-gallery">
      <div className="companion-gallery__bar">
        <h1>AI companion expressions</h1>
        <Button size="sm" onClick={() => setRunAll((count) => count + 1)}>
          Replay all
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setNamed((value) => !value)}>
          {named ? 'Hide names and shuffle' : 'Show names'}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setDark((value) => !value)}>
          {dark ? 'Light theme' : 'Dark theme'}
        </Button>
      </div>
      <div className="companion-gallery__grid">
        {order.map((expression, index) => (
          <ExpressionCard
            key={expression}
            expression={expression}
            name={named ? expression : `Face ${index + 1}`}
            runAll={runAll}
          />
        ))}
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CompanionGallery />
  </StrictMode>,
);
