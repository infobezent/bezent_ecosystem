import React, { useEffect, useState } from 'react';
import type { TimeOfDayPeriod } from './TimeOfDayIcon';

export interface HeroCitySceneProps {
  period: TimeOfDayPeriod;
  className?: string;
}

/**
 * Decorative inline SVG + CSS animated city skyline scene for the ESS Hero card.
 * Matches the Figma "Hero · Morning / Afternoon / Evening / Night" variants.
 */
export const HeroCityScene: React.FC<HeroCitySceneProps> = ({ period, className }) => {
  const [isTabHidden, setIsTabHidden] = useState(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibility = () => {
      setIsTabHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const isNight = period === 'night';
  const showSun = !isNight;

  const rootClassName = [
    'ess-city-scene',
    `ess-city-scene--${period}`,
    isTabHidden ? 'ess-city-scene--paused' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={rootClassName} aria-hidden="true">
      <svg
        className="ess-city-svg"
        viewBox="108 16 257 166"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMaxYMax meet"
      >
        <defs>
          {/* Sky gradients per time of day */}
          <linearGradient
            id="essCitySkyMorning"
            x1="0"
            y1="0"
            x2="365"
            y2="194"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#FFFDF9" stopOpacity="0" />
            <stop offset="52%" stopColor="#FEF7EC" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#FDE6C4" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient
            id="essCitySkyAfternoon"
            x1="0"
            y1="0"
            x2="365"
            y2="194"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#F8FBFF" stopOpacity="0" />
            <stop offset="52%" stopColor="#E6F0FF" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#CFE3FF" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient
            id="essCitySkyEvening"
            x1="180"
            y1="0"
            x2="365"
            y2="194"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#B8A3D6" stopOpacity="0.72" />
            <stop offset="55%" stopColor="#D7B2D0" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#FDE2B8" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient
            id="essCitySkyNight"
            x1="0"
            y1="0"
            x2="365"
            y2="194"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#131D36" stopOpacity="0.2" />
            <stop offset="55%" stopColor="#192847" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#1E3156" stopOpacity="1" />
          </linearGradient>

          {/* Realistic sun radial gradients */}
          <radialGradient id="essCitySunDisc" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="42%" stopColor="#FFF7D6" />
            <stop offset="78%" stopColor="#FCD34D" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.92" />
          </radialGradient>
          <radialGradient id="essCitySunHaze" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.75" />
            <stop offset="55%" stopColor="#FCD34D" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#FDE68A" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="essCityBeamGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FEF3C7" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#FDE68A" stopOpacity="0" />
          </linearGradient>

          {/* Crescent moon gradient */}
          <radialGradient id="essCityMoonDisc" cx="38%" cy="38%" r="65%">
            <stop offset="0%" stopColor="#FFFBEB" />
            <stop offset="65%" stopColor="#FEF3C7" />
            <stop offset="100%" stopColor="#FDE68A" />
          </radialGradient>
          <radialGradient id="essCityMoonGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FEF3C7" stopOpacity="0.38" />
            <stop offset="60%" stopColor="#93C5FD" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#93C5FD" stopOpacity="0" />
          </radialGradient>
          <mask id="essCityCrescentMask">
            <rect x="-40" y="-40" width="80" height="80" fill="white" />
            <circle cx="9" cy="-5" r="16" fill="black" />
          </mask>

          {/* Soft blur filter for sun haze & beams */}
          <filter id="essCityBlur" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="3.5" />
          </filter>

          {/* Tree canopy gradient */}
          <linearGradient id="essCityTreeGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8AA899" />
            <stop offset="100%" stopColor="#638475" />
          </linearGradient>
        </defs>

        {/* 1. Night Stars & Shooting Star */}
        {isNight && (
          <g className="ess-city-stars">
            <circle
              cx="148"
              cy="24"
              r="1.4"
              fill="#F8FAFC"
              className="ess-city-star ess-city-star--1"
            />
            <circle
              cx="176"
              cy="42"
              r="1.0"
              fill="#E2E8F0"
              className="ess-city-star ess-city-star--2"
            />
            <circle
              cx="204"
              cy="18"
              r="1.6"
              fill="#FFFFFF"
              className="ess-city-star ess-city-star--3"
            />
            <circle
              cx="228"
              cy="52"
              r="1.1"
              fill="#CBD5E1"
              className="ess-city-star ess-city-star--1"
            />
            <circle
              cx="256"
              cy="28"
              r="1.3"
              fill="#F8FAFC"
              className="ess-city-star ess-city-star--2"
            />
            <circle
              cx="294"
              cy="16"
              r="1.2"
              fill="#E2E8F0"
              className="ess-city-star ess-city-star--3"
            />
            <circle
              cx="338"
              cy="36"
              r="1.5"
              fill="#FFFFFF"
              className="ess-city-star ess-city-star--1"
            />
            <circle
              cx="162"
              cy="68"
              r="0.9"
              fill="#CBD5E1"
              className="ess-city-star ess-city-star--2"
            />
            <circle
              cx="242"
              cy="70"
              r="1.0"
              fill="#F8FAFC"
              className="ess-city-star ess-city-star--3"
            />

            {/* Shooting star */}
            <g className="ess-city-shooting-star">
              <line
                x1="0"
                y1="0"
                x2="26"
                y2="-10"
                stroke="#FFFFFF"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeOpacity="0.85"
              />
              <circle cx="0" cy="0" r="1.6" fill="#FFFFFF" />
            </g>
          </g>
        )}

        {/* 3. Celestial Body: Sun (Morning/Afternoon/Evening) or Crescent Moon (Night) */}
        {showSun ? (
          <g className={`ess-city-sun-wrap ess-city-sun-wrap--${period}`}>
            <g className="ess-city-sun-drift">
              {/* Haze glow */}
              <circle
                cx="0"
                cy="0"
                r="46"
                fill="url(#essCitySunHaze)"
                className="ess-city-sun-haze"
              />
              {/* Blurred rotating light beams */}
              <g className="ess-city-sun-beams" filter="url(#essCityBlur)">
                <polygon
                  points="-4,0 4,0 10,-48 -10,-48"
                  fill="url(#essCityBeamGrad)"
                  transform="rotate(0)"
                />
                <polygon
                  points="-4,0 4,0 10,-48 -10,-48"
                  fill="url(#essCityBeamGrad)"
                  transform="rotate(45)"
                />
                <polygon
                  points="-4,0 4,0 10,-48 -10,-48"
                  fill="url(#essCityBeamGrad)"
                  transform="rotate(90)"
                />
                <polygon
                  points="-4,0 4,0 10,-48 -10,-48"
                  fill="url(#essCityBeamGrad)"
                  transform="rotate(135)"
                />
                <polygon
                  points="-4,0 4,0 10,-48 -10,-48"
                  fill="url(#essCityBeamGrad)"
                  transform="rotate(180)"
                />
                <polygon
                  points="-4,0 4,0 10,-48 -10,-48"
                  fill="url(#essCityBeamGrad)"
                  transform="rotate(225)"
                />
                <polygon
                  points="-4,0 4,0 10,-48 -10,-48"
                  fill="url(#essCityBeamGrad)"
                  transform="rotate(270)"
                />
                <polygon
                  points="-4,0 4,0 10,-48 -10,-48"
                  fill="url(#essCityBeamGrad)"
                  transform="rotate(315)"
                />
              </g>
              {/* Sun disc */}
              <circle cx="0" cy="0" r="22" fill="url(#essCitySunDisc)" />
            </g>
          </g>
        ) : (
          <g className="ess-city-moon-wrap" transform="translate(292, 56)">
            <circle
              cx="0"
              cy="0"
              r="38"
              fill="url(#essCityMoonGlow)"
              className="ess-city-sun-haze"
            />
            <circle
              cx="0"
              cy="0"
              r="20"
              fill="url(#essCityMoonDisc)"
              mask="url(#essCityCrescentMask)"
            />
          </g>
        )}

        {/* 4. Drifting Clouds */}
        <g className="ess-city-clouds" opacity={isNight ? 0.25 : 0.85}>
          <g className="ess-city-cloud ess-city-cloud--slow">
            <path
              d="M150 56 C158 56 164 51 174 51 C182 51 188 55 196 56 C201 56 204 59 198 60 L146 60 C142 60 144 56 150 56 Z"
              fill={isNight ? '#64748B' : '#FFFFFF'}
            />
          </g>
          <g className="ess-city-cloud ess-city-cloud--med">
            <path
              d="M278 36 C286 36 293 30 304 30 C313 30 320 35 329 36 C334 36 337 40 330 41 L274 41 C269 41 271 36 278 36 Z"
              fill={isNight ? '#475569' : '#FFFFFF'}
            />
            <path
              d="M208 78 C215 78 220 73 229 73 C236 73 241 77 248 78 C252 78 254 81 249 82 L205 82 C201 82 203 78 208 78 Z"
              fill={isNight ? '#475569' : '#FFFFFF'}
              opacity="0.75"
            />
          </g>
        </g>

        {/* 5. Distant City Skyline (Back Layer) */}
        <g className="ess-city-skyline-back">
          <rect x="128" y="132" width="18" height="44" rx="1" />
          <rect x="148" y="114" width="22" height="62" rx="1" />
          <rect x="174" y="126" width="16" height="50" rx="1" />
          <rect x="206" y="110" width="20" height="66" rx="1" />
          <rect x="228" y="96" width="18" height="80" rx="1" />
          <rect x="262" y="118" width="24" height="58" rx="1" />
          <rect x="334" y="108" width="18" height="68" rx="1" />
        </g>

        {/* 6. Foreground City Skyline + Lit Windows */}
        <g className="ess-city-skyline-front">
          {/* Low building */}
          <rect x="153" y="138" width="38" height="38" rx="1.5" className="ess-city-bldg-main" />
          <polygon points="153,138 191,138 191,135 162,135" className="ess-city-bldg-roof" />
          <g className="ess-city-windows">
            <rect x="160" y="145" width="4" height="2.5" rx="0.5" />
            <rect
              x="167"
              y="145"
              width="4"
              height="2.5"
              rx="0.5"
              className={isNight ? 'ess-city-win--blink' : ''}
            />
            <rect x="175" y="145" width="4" height="2.5" rx="0.5" />
            <rect x="160" y="152" width="4" height="2.5" rx="0.5" />
            <rect x="172" y="152" width="5" height="2.5" rx="0.5" />
          </g>

          {/* Middle building */}
          <rect x="197" y="107" width="36" height="69" rx="1.5" className="ess-city-bldg-main" />
          <polygon points="197,107 233,107 233,102 208,104" className="ess-city-bldg-roof" />
          <g className="ess-city-windows">
            <rect x="203" y="114" width="3" height="5" rx="0.5" />
            <rect
              x="210"
              y="114"
              width="3"
              height="5"
              rx="0.5"
              className={isNight ? 'ess-city-win--blink' : ''}
            />
            <rect x="203" y="124" width="3" height="5" rx="0.5" />
            <rect x="214" y="124" width="3" height="5" rx="0.5" />
            <rect
              x="203"
              y="134"
              width="3"
              height="5"
              rx="0.5"
              className={isNight ? 'ess-city-win--blink-delay' : ''}
            />
            <rect x="210" y="134" width="3" height="5" rx="0.5" />
            <rect x="203" y="144" width="3" height="5" rx="0.5" />
          </g>

          {/* Terrace building */}
          <rect x="241" y="123" width="42" height="53" rx="1.5" className="ess-city-bldg-main" />
          <g className="ess-city-windows">
            <rect x="247" y="130" width="4" height="2.5" rx="0.5" />
            <rect
              x="255"
              y="130"
              width="4"
              height="2.5"
              rx="0.5"
              className={isNight ? 'ess-city-win--blink' : ''}
            />
            <rect x="263" y="130" width="4" height="2.5" rx="0.5" />
            <rect x="247" y="138" width="4" height="2.5" rx="0.5" />
            <rect x="259" y="138" width="5" height="2.5" rx="0.5" />
            <rect
              x="247"
              y="146"
              width="4"
              height="2.5"
              rx="0.5"
              className={isNight ? 'ess-city-win--blink-delay' : ''}
            />
            <rect x="255" y="146" width="4" height="2.5" rx="0.5" />
          </g>

          {/* Tall tower */}
          <rect x="283" y="73" width="43" height="103" rx="1.5" className="ess-city-bldg-main" />
          <polygon points="283,73 326,73 326,68 294,69" className="ess-city-bldg-roof" />
          <g className="ess-city-windows">
            <rect x="291" y="82" width="3" height="6" rx="0.5" />
            <rect
              x="298"
              y="82"
              width="3"
              height="6"
              rx="0.5"
              className={isNight ? 'ess-city-win--blink' : ''}
            />
            <rect x="291" y="93" width="3" height="6" rx="0.5" />
            <rect x="298" y="93" width="3" height="6" rx="0.5" />
            <rect
              x="291"
              y="104"
              width="3"
              height="6"
              rx="0.5"
              className={isNight ? 'ess-city-win--blink-delay' : ''}
            />
            <rect x="298" y="104" width="3" height="6" rx="0.5" />
            <rect x="291" y="116" width="3" height="6" rx="0.5" />
            <rect x="298" y="116" width="3" height="6" rx="0.5" />
            <rect
              x="291"
              y="128"
              width="3"
              height="6"
              rx="0.5"
              className={isNight ? 'ess-city-win--blink' : ''}
            />
            <rect x="291" y="140" width="3" height="6" rx="0.5" />
            <rect x="298" y="140" width="3" height="6" rx="0.5" />
          </g>

          {/* Right building */}
          <rect x="326" y="139" width="25" height="37" rx="1.5" className="ess-city-bldg-main" />
        </g>

        {/* 7. Ground strip */}
        <ellipse cx="235" cy="177.5" rx="124" ry="3.5" className="ess-city-ground" />

        {/* 8. Swaying Trees */}
        <g className="ess-city-tree ess-city-tree--1">
          <rect x="176.5" y="152" width="2" height="25" className="ess-city-trunk" />
          <ellipse cx="177.5" cy="141" rx="10" ry="15" fill="url(#essCityTreeGrad)" />
        </g>
        <g className="ess-city-tree ess-city-tree--2">
          <rect x="232.5" y="156" width="2" height="21" className="ess-city-trunk" />
          <ellipse cx="233.5" cy="147" rx="9" ry="13" fill="url(#essCityTreeGrad)" />
        </g>
        <g className="ess-city-tree ess-city-tree--3">
          <rect x="333.5" y="154" width="2" height="23" className="ess-city-trunk" />
          <ellipse cx="334.5" cy="143" rx="11" ry="15" fill="url(#essCityTreeGrad)" />
        </g>

        {/* 9. Flapping Birds (Hidden at Night) */}
        {!isNight && (
          <g className="ess-city-birds">
            <g className="ess-city-bird-flock ess-city-bird-flock--1">
              <path
                d="M0 0 Q3 -3 6 0 Q9 -3 12 0"
                stroke="#64748B"
                strokeWidth="1.2"
                strokeLinecap="round"
                fill="none"
                className="ess-city-bird-wing"
              />
              <path
                d="M16 5 Q18.5 2.5 21 5 Q23.5 2.5 26 5"
                stroke="#64748B"
                strokeWidth="1.1"
                strokeLinecap="round"
                fill="none"
                className="ess-city-bird-wing-alt"
              />
              <path
                d="M-12 6 Q-9.5 3.5 -7 6 Q-4.5 3.5 -2 6"
                stroke="#94A3B8"
                strokeWidth="1"
                strokeLinecap="round"
                fill="none"
                className="ess-city-bird-wing"
              />
            </g>
            <g className="ess-city-bird-flock ess-city-bird-flock--2">
              <path
                d="M0 0 Q2.5 -2.5 5 0 Q7.5 -2.5 10 0"
                stroke="#64748B"
                strokeWidth="1.1"
                strokeLinecap="round"
                fill="none"
                className="ess-city-bird-wing-alt"
              />
              <path
                d="M12 -4 Q14 -6 16 -4 Q18 -6 20 -4"
                stroke="#94A3B8"
                strokeWidth="1"
                strokeLinecap="round"
                fill="none"
                className="ess-city-bird-wing"
              />
            </g>
          </g>
        )}
      </svg>
    </div>
  );
};
