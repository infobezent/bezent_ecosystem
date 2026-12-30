import { useState } from 'react';
import { AiCompanion, Tooltip } from '../../design-system/components';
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
 *
 * While the AI drawer is open the button is invisible and its companion rests:
 * the drawer shows the same character, which carries on with the chat states.
 */
export function AiAssistantButton({ onClick, active = false }: AiAssistantButtonProps) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  /** Counts clicks, so each one mounts a fresh ripple; 0 when none is showing. */
  const [ripple, setRipple] = useState(0);

  const handleClick = () => {
    setRipple((count) => count + 1);
    onClick();
  };

  return (
    <div className="ai-assistant-button-anchor">
      {ripple > 0 && (
        <span
          key={ripple}
          className="ai-assistant-button__ripple"
          aria-hidden="true"
          onAnimationEnd={() => setRipple(0)}
        />
      )}
      <button
        type="button"
        className={`ai-assistant-button ${active ? 'is-active' : ''}`.trim()}
        aria-label="BEZENT AI"
        aria-pressed={active}
        onClick={handleClick}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={(event) => setFocused(event.currentTarget.matches(':focus-visible'))}
        onBlur={() => setFocused(false)}
      >
        <span className="ai-assistant-button__body">
          <AiCompanion live={!active} />
        </span>
      </button>
      {(hovered || focused) && !active && <Tooltip label="How can I help?" direction="left" />}
    </div>
  );
}
