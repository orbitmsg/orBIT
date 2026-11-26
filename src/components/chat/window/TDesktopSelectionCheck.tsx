import React, { useEffect, useId, useRef, useState } from 'react';

interface TDesktopSelectionCheckProps {
  isSelectionMode: boolean;
  isSelected: boolean;
}

const CHECKBOX_SIZE = 22;
const BG_DURATION_RATIO = 0.65;
const FG_DURATION_RATIO = 0.55;
const ANIMATION_MS = 180;

export const TDesktopSelectionCheck: React.FC<TDesktopSelectionCheckProps> = React.memo(({
  isSelectionMode,
  isSelected,
}) => {
  const rawId = useId();
  const maskId = `td-chk-mask-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const clipId = `td-chk-clip-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const [progress, setProgress] = useState<number>(isSelected ? 1 : 0);
  const progressRef = useRef<number>(isSelected ? 1 : 0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const target = isSelected ? 1 : 0;
    const from = progressRef.current;
    if (from === target) return;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const startTime = performance.now();
    const duration = ANIMATION_MS * Math.abs(target - from);

    const step = (now: number) => {
      const elapsed = duration > 0 ? Math.min(1, (now - startTime) / duration) : 1;
      const eased = 1 - Math.pow(1 - elapsed, 3);
      const next = from + (target - from) * eased;
      progressRef.current = next;
      setProgress(next);

      if (elapsed < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isSelected]);

  const roundProgress = progress >= BG_DURATION_RATIO ? 1 : progress / BG_DURATION_RATIO;
  const checkProgress =
    1 - progress >= FG_DURATION_RATIO ? 0 : 1 - (1 - progress) / FG_DURATION_RATIO;

  const innerRadius = CHECKBOX_SIZE / 2 - 1;
  const cutoutRadius = Math.max(0, innerRadius * (1 - roundProgress));
  const checkClipWidth = Math.max(0, Math.min(CHECKBOX_SIZE, checkProgress * CHECKBOX_SIZE));
  const outerScale = roundProgress > 0 && roundProgress < 1 ? 1 + Math.sin(roundProgress * Math.PI) * 0.08 : 1;

  return (
    <div
      style={{
        position: 'absolute',
        left: '10px',
        bottom: '4px',
        width: `${CHECKBOX_SIZE}px`,
        height: `${CHECKBOX_SIZE}px`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: isSelectionMode ? 1 : 0,
        transform: isSelectionMode
          ? `translateX(0px) scale(${outerScale})`
          : 'translateX(-12px) scale(0.82)',
        transition:
          'opacity 160ms cubic-bezier(0.2, 0, 0, 1), transform 180ms cubic-bezier(0.2, 0, 0, 1)',
        pointerEvents: 'none',
        zIndex: 10,
      }}
    >
      <svg
        width={CHECKBOX_SIZE}
        height={CHECKBOX_SIZE}
        viewBox={`0 0 ${CHECKBOX_SIZE} ${CHECKBOX_SIZE}`}
        style={{ overflow: 'visible', display: 'block' }}
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width={CHECKBOX_SIZE} height={CHECKBOX_SIZE} fill="#ffffff" />
            {cutoutRadius > 0.05 && (
              <circle
                cx={CHECKBOX_SIZE / 2}
                cy={CHECKBOX_SIZE / 2}
                r={cutoutRadius}
                fill="#000000"
              />
            )}
          </mask>
          <clipPath id={clipId}>
            <rect x="0" y="0" width={checkClipWidth} height={CHECKBOX_SIZE} />
          </clipPath>
        </defs>

        <circle
          cx={CHECKBOX_SIZE / 2}
          cy={CHECKBOX_SIZE / 2}
          r={innerRadius}
          fill="rgba(0, 0, 0, 0.22)"
          stroke="rgba(255, 255, 255, 0.85)"
          strokeWidth="1.6"
        />

        {roundProgress > 0.01 && (
          <circle
            cx={CHECKBOX_SIZE / 2}
            cy={CHECKBOX_SIZE / 2}
            r={CHECKBOX_SIZE / 2}
            fill="var(--accent-color, #4EA8FF)"
            mask={`url(#${maskId})`}
          />
        )}

        {checkProgress > 0.01 && (
          <path
            d="M 6.2 11.4 L 9.6 14.8 L 16.0 7.6"
            fill="none"
            stroke="var(--accent-on-color, #ffffff)"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            clipPath={`url(#${clipId})`}
          />
        )}
      </svg>
    </div>
  );
});
