import { useState } from 'react';
import { Tooltip } from '../../design-system/components';
import aiRobot from '../../assets/bezent-ai-robot.png';
import './AiAssistantButton.css';

export interface AiAssistantButtonProps {
  onClick: () => void;
  /** True while the BEZENT AI drawer is open. */
  active?: boolean;
}

/**
 * Floating BEZENT AI button at the bottom-right of the workspace: the single
 * entry point to the assistant. It sits beside an open utility drawer, never
 * over it. Positioning and stacking come from the --shell-ai-button-* and
 * --z-ai-button tokens.
 */
export function AiAssistantButton({ onClick, active = false }: AiAssistantButtonProps) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [launching, setLaunching] = useState(false);

  const handleClick = () => {
    setLaunching(false);
    requestAnimationFrame(() => setLaunching(true));
    onClick();
  };

  return (
    <div className="ai-assistant-button-anchor">
      <button
        type="button"
        className={`ai-assistant-button ${active ? 'is-active' : ''} ${launching ? 'is-launching' : ''}`.trim()}
        aria-label="BEZENT AI"
        aria-pressed={active}
        onClick={handleClick}
        onAnimationEnd={() => setLaunching(false)}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={(event) => setFocused(event.currentTarget.matches(':focus-visible'))}
        onBlur={() => setFocused(false)}
      >
        <img src={aiRobot} alt="" className="ai-assistant-button__image" draggable={false} />
      </button>
      {(hovered || focused) && !active && <Tooltip label="BEZENT AI" direction="left" />}
    </div>
  );
}
