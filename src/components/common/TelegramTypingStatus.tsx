import React, { memo, useEffect, useRef } from 'react';
import lottie, { type AnimationItem } from 'lottie-web';
import './TelegramTypingStatus.css';

const tgsCache = new Map<string, Promise<any>>();

function loadTgsJson(url: string): Promise<any> {
  const cached = tgsCache.get(url);
  if (cached) return cached;

  const promise = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const ds = new DecompressionStream('gzip');
    const decompressedStream = res.body!.pipeThrough(ds);
    const text = await new Response(decompressedStream).text();
    return JSON.parse(text);
  })();

  tgsCache.set(url, promise);
  return promise;
}

interface TgsStatusIconProps {
  tgsUrl: string;
  size: number;
  className?: string;
  shouldUseTextColor?: boolean;
}

export const TgsStatusIcon: React.FC<TgsStatusIconProps> = memo(({
  tgsUrl,
  size,
  className = '',
  shouldUseTextColor = true,
}) => {
  const containerRef = useRef<HTMLSpanElement>(null);
  const animRef = useRef<AnimationItem | null>(null);

  useEffect(() => {
    let mounted = true;
    const host = containerRef.current;
    if (!host) return;

    loadTgsJson(tgsUrl)
      .then((animationData: any) => {
        if (!mounted || !host || !animationData) return;
        if (animRef.current) {
          try {
            animRef.current.destroy();
          } catch {}
          animRef.current = null;
        }
        host.innerHTML = '';
        animRef.current = lottie.loadAnimation({
          container: host,
          renderer: 'svg',
          loop: true,
          autoplay: true,
          animationData: JSON.parse(JSON.stringify(animationData)),
          rendererSettings: {
            preserveAspectRatio: 'xMidYMid meet',
          },
        });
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
  }, [tgsUrl]);

  return (
    <span
      ref={containerRef}
      aria-hidden="true"
      className={`${className} ${shouldUseTextColor ? 'tt-use-text-color' : ''}`.trim()}
      style={{ width: size, height: size, display: 'inline-flex' }}
    />
  );
});

export const RecordingDotIcon: React.FC<{ className?: string }> = memo(({ className = '' }) => (
  <span className={`tt-recording-dot ${className}`.trim()} aria-hidden="true" />
));

export const DotAnimation: React.FC<{ content: string; className?: string }> = memo(({
  content,
  className = '',
}) => (
  <span className={`DotAnimation ${className}`.trim()}>
    {content}
    <span className="ellipsis" aria-hidden="true" />
  </span>
));
