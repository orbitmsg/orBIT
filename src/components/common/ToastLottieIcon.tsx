import React, { useEffect, useRef, useState } from 'react';
import lottie, { type AnimationItem } from 'lottie-web';
import { loadAnimatedEmoji } from '../../services/animatedEmojiManager';

const TOAST_COPY_TGS_URL = './toast_copy.tgs';

interface ToastLottieIconProps {
  src?: string;
  size?: number;
  loop?: boolean;
}

export const ToastLottieIcon: React.FC<ToastLottieIconProps> = ({
  src = TOAST_COPY_TGS_URL,
  size = 32,
  loop = false,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<AnimationItem | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;
    loadAnimatedEmoji(src)
      .then((data) => {
        if (!mounted || !hostRef.current || !data) return;
        if (animRef.current) {
          try {
            animRef.current.stop();
            animRef.current.destroy();
          } catch {}
          animRef.current = null;
        }
        hostRef.current.innerHTML = '';
        const cloned =
          typeof structuredClone === 'function'
            ? structuredClone(data)
            : JSON.parse(JSON.stringify(data));
        const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
        const anim = lottie.loadAnimation({
          container: hostRef.current,
          renderer: 'canvas',
          loop,
          autoplay: true,
          animationData: cloned,
          rendererSettings: {
            preserveAspectRatio: 'xMidYMid meet',
            clearCanvas: true,
            progressiveLoad: false,
            dpr,
          } as any,
        });
        anim.setSubframe(false);
        anim.addEventListener('DOMLoaded', () => {
          try {
            anim.resize();
          } catch {}
        });
        try {
          anim.resize();
        } catch {}
        animRef.current = anim;
        setLoaded(true);
      })
      .catch(() => {});

    return () => {
      mounted = false;
      if (animRef.current) {
        try {
          animRef.current.stop();
          animRef.current.destroy();
        } catch {}
        animRef.current = null;
      }
    };
  }, [src, loop]);

  return (
    <div
      style={{
        width: size,
        height: size,
        position: 'relative',
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
      }}
    >
      {!loaded && (
        <svg
          width={Math.round(size * 0.72)}
          height={Math.round(size * 0.72)}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M15.5 3.5H7.2C5.98 3.5 5 4.48 5 5.7v11.6h2V5.7c0-.11.09-.2.2-.2h8.3v-2Z"
            fill="#ffffff"
          />
          <rect x="8.5" y="6.8" width="11" height="14" rx="2.2" fill="#ffffff" />
        </svg>
      )}
      <div
        ref={hostRef}
        style={{
          width: size,
          height: size,
          opacity: loaded ? 1 : 0,
          filter: 'brightness(0) invert(1)',
        }}
      />
    </div>
  );
};
