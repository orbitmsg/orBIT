import React, { memo, useState, useEffect } from 'react';
import { TgsPlayer } from './TgsPlayer';
import { getAnimatedEmojiByChar, getAnimatedEmojiById } from '../../lib/animated-emojis';

const loadedStaticUrls = new Set<string>();
const staticPreloadQueue: string[] = [];
const staticPreloadQueued = new Set<string>();
let activeStaticPreloads = 0;
const MAX_CONCURRENT_STATIC_PRELOADS = 8;

function drainStaticPreloadQueue(): void {
  if (typeof Image === 'undefined') return;
  while (activeStaticPreloads < MAX_CONCURRENT_STATIC_PRELOADS && staticPreloadQueue.length > 0) {
    const url = staticPreloadQueue.shift();
    if (!url) continue;
    staticPreloadQueued.delete(url);
    if (loadedStaticUrls.has(url)) continue;
    activeStaticPreloads++;
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    const finish = () => {
      activeStaticPreloads--;
      drainStaticPreloadQueue();
    };
    img.onload = () => {
      const dec = typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
      dec.finally(() => {
        loadedStaticUrls.add(url);
        finish();
      });
    };
    img.onerror = finish;
  }
}

export function preloadStaticEmojiImages(urls: string[]): void {
  for (let i = 0; i < urls.length; i++) {
    const u = urls[i];
    if (u && !loadedStaticUrls.has(u) && !staticPreloadQueued.has(u)) {
      staticPreloadQueued.add(u);
      staticPreloadQueue.push(u);
    }
  }
  drainStaticPreloadQueue();
}

const StaticEmojiImage: React.FC<{
  staticSrc: string;
  charGlyph?: string;
  accessibleLabel: string;
  dim: string;
  className: string;
  style?: React.CSSProperties;
  onClick?: (e: React.MouseEvent<HTMLDivElement | HTMLImageElement>) => void;
  fallback?: React.ReactNode;
}> = memo(({ staticSrc, charGlyph, accessibleLabel, dim, className, style, onClick, fallback }) => {
  const [imgLoaded, setImgLoaded] = useState(() => loadedStaticUrls.has(staticSrc));
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgLoaded(loadedStaticUrls.has(staticSrc));
    setImgError(false);
  }, [staticSrc]);

  if (imgError) {
    return (
      <span
        className={`inline-flex items-center justify-center select-none ${className}`}
        style={{
          width: dim,
          height: dim,
          minWidth: dim,
          minHeight: dim,
          fontSize: `calc(${dim} * 0.8)`,
          lineHeight: 1,
          verticalAlign: 'middle',
          ...style,
        }}
        aria-label={accessibleLabel}
        onClick={onClick}
      >
        {fallback ?? (charGlyph || null)}
      </span>
    );
  }

  return (
    <span
      className={`relative inline-flex items-center justify-center select-none ${className}`}
      style={{
        width: dim,
        height: dim,
        minWidth: dim,
        minHeight: dim,
        verticalAlign: 'middle',
        flexShrink: 0,
        userSelect: 'none',
        WebkitUserSelect: 'none',
        ...style,
      }}
      aria-label={accessibleLabel}
      onClick={onClick}
    >
      {!imgLoaded && (
        charGlyph ? (
          <span
            className="emoji-font select-none pointer-events-none absolute inset-0 flex items-center justify-center leading-none"
            style={{
              fontSize: `calc(${dim} * 0.8)`,
              lineHeight: 1,
              filter: 'var(--emoji-shadow-filter, brightness(0) invert(1) opacity(0.16))',
            }}
            aria-hidden="true"
          >
            {charGlyph}
          </span>
        ) : (
          <span
            className="select-none pointer-events-none absolute rounded-full"
            style={{
              width: '68%',
              height: '68%',
              backgroundColor: 'var(--emoji-shadow-color, rgba(255, 255, 255, 0.16))',
            }}
            aria-hidden="true"
          />
        )
      )}
      <img
        src={staticSrc}
        alt={accessibleLabel}
        decoding="async"
        loading="eager"
        className="w-full h-full object-contain pointer-events-none select-none"
        style={{
          opacity: imgLoaded ? 1 : 0,
          transition: imgLoaded ? 'opacity 80ms ease-out' : 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
        }}
        draggable={false}
        onLoad={() => {
          loadedStaticUrls.add(staticSrc);
          setImgLoaded(true);
        }}
        onError={() => {
          setImgError(true);
        }}
      />
    </span>
  );
});
StaticEmojiImage.displayName = 'StaticEmojiImage';

export interface AnimatedEmojiProps {
  emoji?: string;
  char?: string;
  id?: string | number;
  file?: string;
  src?: string;
  size?: number | string;
  playOnHover?: boolean;
  autoplay?: boolean;
  loop?: boolean;
  isPlaying?: boolean;
  staticOnly?: boolean;
  syncId?: string;
  renderer?: 'canvas' | 'svg';
  playbackPriority?: number;
  deferLoad?: boolean;
  className?: string;
  style?: React.CSSProperties;
  onClick?: (e: React.MouseEvent<HTMLDivElement | HTMLImageElement>) => void;
  onMouseEnter?: (e: React.MouseEvent<HTMLDivElement | HTMLImageElement>) => void;
  onMouseLeave?: (e: React.MouseEvent<HTMLDivElement | HTMLImageElement>) => void;
  ariaLabel?: string;
  fallback?: React.ReactNode;
}

export function resolveStaticEmojiSource(
  src?: string,
  file?: string,
  id?: string | number,
  emoji?: string,
  char?: string
): string | undefined {
  if (src) {
    if (src.includes('/stickers/RestrictedEmoji_static/')) return src;
    const match = src.match(/(\d{1,3})\.tgs/);
    if (match) {
      return `/stickers/RestrictedEmoji_static/${match[1].padStart(3, '0')}.webp`;
    }
  }

  if (file) {
    const numMatch = file.match(/(\d{1,3})/);
    if (numMatch) {
      return `/stickers/RestrictedEmoji_static/${numMatch[1].padStart(3, '0')}.webp`;
    }
  }

  if (id !== undefined && id !== null && id !== '') {
    const idStr = String(id).trim();
    const byId = getAnimatedEmojiById(idStr);
    if (byId?.file) {
      const numMatch = byId.file.match(/(\d{1,3})/);
      if (numMatch) {
        return `/stickers/RestrictedEmoji_static/${numMatch[1].padStart(3, '0')}.webp`;
      }
    }
    if (/^\d{1,3}(\.tgs)?$/.test(idStr)) {
      const numStr = idStr.replace(/\.tgs$/, '').padStart(3, '0');
      return `/stickers/RestrictedEmoji_static/${numStr}.webp`;
    }
  }

  const target = (emoji || char)?.trim();
  if (!target) return undefined;

  try {
    const match = getAnimatedEmojiByChar(target);
    if (match?.file) {
      const numMatch = match.file.match(/(\d{1,3})/);
      if (numMatch) {
        return `/stickers/RestrictedEmoji_static/${numMatch[1].padStart(3, '0')}.webp`;
      }
    }
  } catch {}

  if (/^\d{1,3}(\.tgs)?$/.test(target)) {
    const idStr = target.replace(/\.tgs$/, '').padStart(3, '0');
    return `/stickers/RestrictedEmoji_static/${idStr}.webp`;
  }

  return undefined;
}

export function resolveEmojiSource(
  src?: string,
  file?: string,
  id?: string | number,
  emoji?: string,
  char?: string
): string | undefined {
  if (src) return src;

  if (file) {
    const fileName = file.endsWith('.tgs') ? file : `${file}.tgs`;
    return `/stickers/RestrictedEmoji_tgs/${fileName}`;
  }

  if (id !== undefined && id !== null && id !== '') {
    const idStr = String(id).trim();
    const byId = getAnimatedEmojiById(idStr);
    if (byId) {
      return byId.path || `/stickers/RestrictedEmoji_tgs/${byId.file}`;
    }
    if (/^\d{1,3}(\.tgs)?$/.test(idStr)) {
      const numStr = idStr.replace(/\.tgs$/, '').padStart(3, '0');
      return `/stickers/RestrictedEmoji_tgs/${numStr}.tgs`;
    }
  }

  const target = (emoji || char)?.trim();
  if (!target) return undefined;

  try {
    const match = getAnimatedEmojiByChar(target);
    if (match) {
      return match.path || `/stickers/RestrictedEmoji_tgs/${match.file}`;
    }
  } catch {}

  if (/^\d{1,3}(\.tgs)?$/.test(target)) {
    const idStr = target.replace(/\.tgs$/, '').padStart(3, '0');
    return `/stickers/RestrictedEmoji_tgs/${idStr}.tgs`;
  }

  return undefined;
}

export const AnimatedEmoji: React.FC<AnimatedEmojiProps> = memo(({
  emoji,
  char,
  id,
  file,
  src,
  size = 24,
  playOnHover = false,
  autoplay = true,
  loop = false,
  isPlaying,
  staticOnly = false,
  syncId,
  renderer,
  playbackPriority,
  deferLoad = false,
  className = '',
  style,
  onClick,
  onMouseEnter,
  onMouseLeave,
  ariaLabel,
  fallback,
}) => {
  const resolvedStaticSrc = resolveStaticEmojiSource(src, file, id, emoji, char);
  const resolvedSrc = resolveEmojiSource(src, file, id, emoji, char);
  const resolvedChar = char || emoji || (id !== undefined ? getAnimatedEmojiById(String(id))?.char : undefined);
  const dim = typeof size === 'number' ? `${size}px` : (size || '24px');
  const accessibleLabel = ariaLabel || emoji || char || (id ? String(id) : 'animated emoji');

  if (staticOnly) {
    const staticSrc = resolvedStaticSrc || (resolvedSrc ? resolveStaticEmojiSource(resolvedSrc) : undefined);
    const charGlyph = resolvedChar || emoji || char;
    if (staticSrc) {
      return (
        <StaticEmojiImage
          staticSrc={staticSrc}
          charGlyph={charGlyph}
          accessibleLabel={accessibleLabel}
          dim={dim}
          className={className}
          style={style}
          onClick={onClick}
          fallback={fallback}
        />
      );
    }
    return (
      <span
        className={`inline-flex items-center justify-center select-none ${className}`}
        style={{
          width: dim,
          height: dim,
          minWidth: dim,
          minHeight: dim,
          fontSize: `calc(${dim} * 0.8)`,
          lineHeight: 1,
          verticalAlign: 'middle',
          ...style,
        }}
        aria-label={accessibleLabel}
        onClick={onClick}
      >
        {fallback ?? (charGlyph || null)}
      </span>
    );
  }

  if (!resolvedSrc) {
    return (
      <span
        className={`inline-flex items-center justify-center select-none ${className}`}
        style={{
          width: dim,
          height: dim,
          minWidth: dim,
          minHeight: dim,
          fontSize: `calc(${dim} * 0.8)`,
          lineHeight: 1,
          verticalAlign: 'middle',
          ...style,
        }}
        aria-label={accessibleLabel}
        onClick={onClick}
      >
        {fallback ?? (emoji || char || null)}
      </span>
    );
  }

  const effectiveAutoplay = staticOnly ? false : (playOnHover ? false : autoplay);

  return (
    <div
      role="img"
      aria-label={accessibleLabel}
      className={`inline-flex items-center justify-center select-none ${className}`}
      style={{
        width: dim,
        height: dim,
        minWidth: dim,
        minHeight: dim,
        position: 'relative',
        overflow: 'hidden',
        verticalAlign: 'middle',
        flexShrink: 0,
        cursor: staticOnly ? 'default' : (playOnHover ? 'default' : 'pointer'),
        ...style,
      }}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <TgsPlayer
        src={resolvedSrc}
        staticWebpSrc={resolvedStaticSrc}
        size={size}
        loop={loop}
        autoplay={effectiveAutoplay}
        playOnHover={playOnHover}
        isPlaying={isPlaying}
        syncId={syncId}
        staticOnly={staticOnly}
        renderer={renderer}
        playbackPriority={playbackPriority}
        deferLoad={deferLoad}
        placeholderChar={resolvedChar}
        onClick={onClick}
        className="w-full h-full select-none"
      />
    </div>
  );
});

AnimatedEmoji.displayName = 'AnimatedEmoji';
export default AnimatedEmoji;
