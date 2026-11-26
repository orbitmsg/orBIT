import React, { useEffect, useRef, useState, useCallback } from 'react';
import lottie, { AnimationItem } from 'lottie-web';
import { appVisibility } from '../../utils/appVisibility';
import { emojiSyncManager } from '../../services/emojiSyncManager';
import {
  loadAnimatedEmoji,
  getPreloadedEmoji,
  clearAnimatedEmojiCache,
  pruneAnimatedEmojiCache,
} from '../../services/animatedEmojiManager';

interface TgsPlayerProps {
  src: string;
  staticWebpSrc?: string;
  size?: number | string;
  className?: string;
  style?: React.CSSProperties;
  loop?: boolean;
  autoplay?: boolean;
  isPlaying?: boolean;
  playOnHover?: boolean;
  syncId?: string;
  staticOnly?: boolean;
  renderer?: 'canvas' | 'svg';
  playbackPriority?: number;
  deferLoad?: boolean;
  placeholderChar?: string;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
}

export const tgsMasterTicker = {
  pause(): void {
    try {
      (lottie as any).freeze?.();
    } catch {}
  },
  resume(): void {
    try {
      (lottie as any).unfreeze?.();
    } catch {}
  },
};

const pendingRequests = new Map<string, Promise<any>>();

export function clearTgsCache(): void {
  pendingRequests.clear();
  clearAnimatedEmojiCache();
}

let hiddenCacheClearTimer: ReturnType<typeof setTimeout> | null = null;
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (!hiddenCacheClearTimer) {
        hiddenCacheClearTimer = setTimeout(() => {
          hiddenCacheClearTimer = null;
          if (document.hidden) {
            pruneAnimatedEmojiCache(400);
          }
        }, 180000);
      }
    } else {
      if (hiddenCacheClearTimer) {
        clearTimeout(hiddenCacheClearTimer);
        hiddenCacheClearTimer = null;
      }
    }
  });

  appVisibility.subscribe((visible) => {
    if (!visible) {
      tgsMasterTicker.pause();
      try {
        (lottie as any).freeze?.();
      } catch {}
    } else {
      tgsMasterTicker.resume();
      try {
        (lottie as any).unfreeze?.();
      } catch {}
    }
  });
}

function getFromCache(key: string): any {
  return getPreloadedEmoji(key);
}

type ObserverCallback = (isIntersecting: boolean) => void;
const observerCallbacks = new Map<Element, ObserverCallback>();
let sharedObserver: IntersectionObserver | null = null;

function getSharedObserver(): IntersectionObserver | null {
  if (typeof IntersectionObserver === 'undefined') return null;
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          const cb = observerCallbacks.get(entry.target);
          if (cb) {
            cb(entry.isIntersecting);
          }
        }
      },
      { rootMargin: '220px', threshold: 0.01 }
    );
  }
  return sharedObserver;
}

function observeElement(el: Element, cb: ObserverCallback): () => void {
  const obs = getSharedObserver();
  if (!obs) {
    cb(true);
    return () => {};
  }
  observerCallbacks.set(el, cb);
  obs.observe(el);
  return () => {
    observerCallbacks.delete(el);
    obs.unobserve(el);
  };
}

const lottieInitQueue: Array<() => void> = [];
let lottieInitScheduled = false;

function processLottieQueue() {
  const startT = performance.now();
  let count = 0;
  while (lottieInitQueue.length > 0 && count < 2 && (count === 0 || performance.now() - startT < 3.5)) {
    const fn = lottieInitQueue.shift();
    if (fn) fn();
    count++;
  }
  if (lottieInitQueue.length > 0) {
    requestAnimationFrame(processLottieQueue);
  } else {
    lottieInitScheduled = false;
  }
}

function cloneLottieData(data: any): any {
  if (!data || typeof data !== 'object') return data;
  try {
    return typeof structuredClone === 'function' ? structuredClone(data) : JSON.parse(JSON.stringify(data));
  } catch {
    return data;
  }
}

function scheduleLottieInit(fn: () => void): () => void {
  lottieInitQueue.push(fn);
  if (!lottieInitScheduled) {
    lottieInitScheduled = true;
    requestAnimationFrame(processLottieQueue);
  }
  return () => {
    const idx = lottieInitQueue.indexOf(fn);
    if (idx !== -1) {
      lottieInitQueue.splice(idx, 1);
    }
  };
}

interface PlaybackSubscriber {
  id: number;
  priority: number;
  onPlay: () => void;
  onPause: () => void;
}

class PlaybackCoordinator {
  private active = new Map<number, PlaybackSubscriber>();
  private waiting = new Map<number, PlaybackSubscriber>();
  private readonly maxConcurrent: number;

  constructor(maxConcurrent = 32) {
    this.maxConcurrent = maxConcurrent;
  }

  requestPlayback(subscriber: PlaybackSubscriber): void {
    const { id, priority, onPlay, onPause } = subscriber;

    if (this.active.has(id)) {
      this.active.set(id, subscriber);
      onPlay();
      return;
    }

    this.waiting.delete(id);

    if (this.active.size < this.maxConcurrent) {
      this.active.set(id, subscriber);
      onPlay();
      return;
    }

    if (priority > 1) {
      let lowestActive: PlaybackSubscriber | null = null;
      for (const item of this.active.values()) {
        if (!lowestActive || item.priority < lowestActive.priority) {
          lowestActive = item;
        }
      }

      if (lowestActive && lowestActive.priority < priority) {
        this.active.delete(lowestActive.id);
        lowestActive.onPause();
        this.waiting.set(lowestActive.id, lowestActive);

        this.active.set(id, subscriber);
        onPlay();
        return;
      }
    }

    this.waiting.set(id, subscriber);
    onPause();
  }

  releasePlayback(id: number): void {
    const wasActive = this.active.delete(id);
    this.waiting.delete(id);

    if (wasActive && this.active.size < this.maxConcurrent && this.waiting.size > 0) {
      let bestCandidate: PlaybackSubscriber | null = null;
      for (const item of this.waiting.values()) {
        if (!bestCandidate || item.priority > bestCandidate.priority) {
          bestCandidate = item;
        }
      }

      if (bestCandidate) {
        this.waiting.delete(bestCandidate.id);
        this.active.set(bestCandidate.id, bestCandidate);
        bestCandidate.onPlay();
      }
    }
  }

  clear(): void {
    this.active.forEach((s) => s.onPause());
    this.active.clear();
    this.waiting.clear();
  }
}

const playbackCoordinator = new PlaybackCoordinator(64);

function cleanupAnimation(
  anim: AnimationItem | null,
  container: HTMLDivElement | null
): void {
  if (anim) {
    try {
      anim.stop();
      anim.destroy();
    } catch {}
  }
  if (container) {
    try {
      container.innerHTML = '';
    } catch {}
  }
}

export function prewarmTgsAnimations(urls: string[]): void {
  let idx = 0;
  function step() {
    if (idx >= urls.length) return;
    const url = urls[idx++];
    if (!getFromCache(url)) {
      loadTgsAnimation(url).finally(() => {
        if (typeof requestIdleCallback !== 'undefined') {
          requestIdleCallback(step);
        } else {
          setTimeout(step, 30);
        }
      });
    } else {
      step();
    }
  }
  if (typeof requestIdleCallback !== 'undefined') {
    requestIdleCallback(step);
  } else {
    setTimeout(step, 50);
  }
}

export async function loadTgsAnimation(src: string): Promise<any> {
  const cached = getPreloadedEmoji(src) || getFromCache(src);
  if (cached) {
    return cached;
  }
  return loadAnimatedEmoji(src);
}

let nextPlayerId = 1;
const loadedPlaceholderWebp = new Set<string>();

export const TgsPlayer: React.FC<TgsPlayerProps> = ({
  src,
  staticWebpSrc,
  size,
  className = '',
  style,
  loop = true,
  autoplay = true,
  isPlaying,
  playOnHover = false,
  syncId,
  staticOnly = false,
  renderer = 'canvas',
  playbackPriority,
  deferLoad = false,
  placeholderChar,
  onClick,
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<AnimationItem | null>(null);
  const playerIdRef = useRef<number>(0);
  if (!playerIdRef.current) {
    playerIdRef.current = nextPlayerId++;
  }

  const isPlayingPropRef = useRef(isPlaying);
  isPlayingPropRef.current = isPlaying;

  const autoplayRef = useRef(autoplay);
  autoplayRef.current = autoplay;

  const loopRef = useRef(loop);
  loopRef.current = loop;

  const playOnHoverRef = useRef(playOnHover);
  playOnHoverRef.current = playOnHover;

  const syncIdRef = useRef(syncId);
  syncIdRef.current = syncId;
  const playbackPriorityRef = useRef(playbackPriority);
  playbackPriorityRef.current = playbackPriority;
  const isHoveredRef = useRef(false);
  const isIntersectingRef = useRef(false);
  const isReadyRef = useRef(false);
  const isPlaybackGrantedRef = useRef(false);
  const hasFinishedNonLoopRef = useRef(false);
  const hasStartedPlayingRef = useRef(false);
  const cancelInitRef = useRef<(() => void) | null>(null);

  const [isInViewport, setIsInViewport] = useState(true);
  const [webpLoaded, setWebpLoaded] = useState(() =>
    Boolean(staticWebpSrc && loadedPlaceholderWebp.has(staticWebpSrc))
  );

  useEffect(() => {
    setWebpLoaded(Boolean(staticWebpSrc && loadedPlaceholderWebp.has(staticWebpSrc)));
  }, [staticWebpSrc]);
  const [animData, setAnimData] = useState<any>(() => getPreloadedEmoji(src) || getFromCache(src));
  const [isReady, setIsReady] = useState(false);
  const updatePlayback = useCallback(() => {
    const anim = animRef.current;
    if (!anim || !isReadyRef.current) return;

    const isVisible =
      isIntersectingRef.current &&
      appVisibility.getIsVisible() &&
      !document.hidden;

    if (staticOnly || !isVisible) {
      playbackCoordinator.releasePlayback(playerIdRef.current);
      isPlaybackGrantedRef.current = false;
      anim.goToAndStop(0, true);
      return;
    }

    const explicitPlaying = isPlayingPropRef.current;
    const isHovered = isHoveredRef.current && playOnHoverRef.current;
    const wantsToPlay =
      explicitPlaying !== undefined
        ? explicitPlaying
        : isHovered || (autoplayRef.current && !hasFinishedNonLoopRef.current);

    if (!wantsToPlay) {
      playbackCoordinator.releasePlayback(playerIdRef.current);
      isPlaybackGrantedRef.current = false;
      if (explicitPlaying === false) {
        anim.pause();
      } else {
        anim.goToAndStop(0, true);
      }
      return;
    }

    const priority = playbackPriorityRef.current !== undefined
      ? playbackPriorityRef.current
      : (explicitPlaying === true || isHovered ? 2 : 1);

    playbackCoordinator.requestPlayback({
      id: playerIdRef.current,
      priority,
      onPlay: () => {
        isPlaybackGrantedRef.current = true;
        if (animRef.current) {
          if (!hasStartedPlayingRef.current) {
            hasStartedPlayingRef.current = true;
            if (loopRef.current) {
              animRef.current.play();
            } else {
              animRef.current.goToAndPlay(0, true);
            }
          } else {
            animRef.current.play();
          }
        }
      },
      onPause: () => {
        isPlaybackGrantedRef.current = false;
        if (animRef.current) {
          animRef.current.pause();
        }
      },
    });
  }, [staticOnly]);

  useEffect(() => {
    if (!syncId || staticOnly || !autoplay) return;

    return emojiSyncManager.register(syncId, {
      id: playerIdRef.current,
      play: () => {
        if (staticOnly || !autoplayRef.current) return;
        if (hasFinishedNonLoopRef.current) return;
        if (animRef.current) {
          isPlaybackGrantedRef.current = true;
          if (!hasStartedPlayingRef.current) {
            hasStartedPlayingRef.current = true;
            animRef.current.goToAndPlay(0, true);
          } else {
            animRef.current.play();
          }
        }
      },
      stop: () => {
        if (animRef.current) {
          isPlaybackGrantedRef.current = false;
          animRef.current.goToAndStop(0, true);
        }
      },
      replay: () => {
        if (staticOnly || !autoplayRef.current) return;
        hasFinishedNonLoopRef.current = false;
        hasStartedPlayingRef.current = true;
        if (animRef.current) {
          isPlaybackGrantedRef.current = true;
          animRef.current.goToAndPlay(0, true);
        }
      },
      isReady: () => !staticOnly && Boolean(autoplayRef.current) && isReadyRef.current && Boolean(animRef.current),
    });
  }, [syncId, staticOnly, autoplay]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) {
      isIntersectingRef.current = true;
      setIsInViewport(true);
      return;
    }

    const unobserve = observeElement(el, (isIntersecting) => {
      isIntersectingRef.current = isIntersecting;
      setIsInViewport(isIntersecting);

      if (isIntersecting) {
        if (animRef.current && (!syncIdRef.current || hasStartedPlayingRef.current)) {
          updatePlayback();
        }
      } else {
        playbackCoordinator.releasePlayback(playerIdRef.current);
        isPlaybackGrantedRef.current = false;
        if (animRef.current) {
          animRef.current.pause();
        }
      }
    });

    return () => {
      unobserve();
    };
  }, []);

  useEffect(() => {
    if (animRef.current) {
      playbackCoordinator.releasePlayback(playerIdRef.current);
      cleanupAnimation(animRef.current, containerRef.current);
      animRef.current = null;
      isReadyRef.current = false;
      setIsReady(false);
      hasStartedPlayingRef.current = false;
    }
  }, [src]);

  useEffect(() => {
    let isCurrent = true;
    hasFinishedNonLoopRef.current = false;

    const cached = getPreloadedEmoji(src) || getFromCache(src);
    if (cached) {
      setAnimData(cached);
      return;
    }

    if (deferLoad) {
      return;
    }

    loadTgsAnimation(src)
      .then((data) => {
        if (isCurrent) {
          setAnimData(data);
        }
      })
      .catch((err) => {
        console.error('[TgsPlayer] load error:', src, err);
      });

    return () => {
      isCurrent = false;
    };
  }, [src, deferLoad]);

  useEffect(() => {
    if (!isInViewport || !animData) return;

    const container = containerRef.current;
    if (!container) return;

    if (animRef.current) {
      updatePlayback();
      return;
    }

    cancelInitRef.current = scheduleLottieInit(() => {
      cancelInitRef.current = null;
      if (!containerRef.current) return;

      try {
        cleanupAnimation(animRef.current, containerRef.current);

        const hasTrackMatte = (data: any): boolean => {
          if (!data || typeof data !== 'object') return false;
          const checkLayers = (layers: any): boolean =>
            Array.isArray(layers) && layers.some((l: any) => Boolean(l?.tt || l?.td));
          if (checkLayers(data.layers)) return true;
          if (Array.isArray(data.assets)) {
            for (const asset of data.assets) {
              if (checkLayers(asset?.layers)) return true;
            }
          }
          return false;
        };

        const activeRenderer = hasTrackMatte(animData) ? 'svg' : (renderer || 'canvas');
        const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
        const anim = lottie.loadAnimation({
          container: containerRef.current,
          renderer: activeRenderer,
          loop,
          autoplay: false,
          animationData: cloneLottieData(animData),
          rendererSettings: activeRenderer === 'canvas'
            ? {
                preserveAspectRatio: 'xMidYMid meet',
                clearCanvas: true,
                progressiveLoad: false,
                dpr,
              }
            : {
                preserveAspectRatio: 'xMidYMid meet',
                progressiveLoad: false,
                hideOnTransparent: true,
              },
        });

        anim.setSubframe(false);

        const handleReady = () => {
          if (isReadyRef.current) return;
          setIsReady(true);
          isReadyRef.current = true;
          if (staticOnly || !autoplayRef.current) {
            anim.goToAndStop(0, true);
            return;
          }
          if (syncId) {
            anim.goToAndStop(0, true);
            emojiSyncManager.notifyReady(syncId);
          } else {
            updatePlayback();
          }
        };

        anim.addEventListener('DOMLoaded', handleReady);
        anim.addEventListener('data_ready', handleReady);
        if ((anim as any).isLoaded) {
          handleReady();
        }

        setTimeout(() => {
          if (animRef.current && !isReadyRef.current) {
            handleReady();
          }
        }, 50);

        anim.addEventListener('complete', () => {
          if (!loopRef.current) {
            hasFinishedNonLoopRef.current = true;
            playbackCoordinator.releasePlayback(playerIdRef.current);
            isPlaybackGrantedRef.current = false;
            anim.pause();
          }
        });

        animRef.current = anim;
        if (!syncId) {
          updatePlayback();
        }
      } catch (e) {
        console.error('[TgsPlayer] render error:', e);
      }
    });

    return () => {
      if (cancelInitRef.current) {
        cancelInitRef.current();
        cancelInitRef.current = null;
      }
    };
  }, [animData, isInViewport, loop, renderer, syncId, updatePlayback, staticOnly]);

  useEffect(() => {
    if (!syncIdRef.current || hasStartedPlayingRef.current || isPlaying !== undefined) {
      updatePlayback();
    }
  }, [isPlaying, autoplay, playOnHover, loop, updatePlayback]);

  useEffect(() => {
    const handleVisibility = (visible: boolean) => {
      if (!visible) {
        playbackCoordinator.releasePlayback(playerIdRef.current);
        isPlaybackGrantedRef.current = false;
        if (animRef.current) {
          animRef.current.pause();
        }
      } else {
        if (isIntersectingRef.current && animRef.current) {
          updatePlayback();
        }
      }
    };

    return appVisibility.subscribe(handleVisibility);
  }, [updatePlayback]);

  useEffect(() => {
    return () => {
      if (cancelInitRef.current) {
        cancelInitRef.current();
        cancelInitRef.current = null;
      }
      playbackCoordinator.releasePlayback(playerIdRef.current);
      cleanupAnimation(animRef.current, containerRef.current);
      animRef.current = null;
      isReadyRef.current = false;
      isPlaybackGrantedRef.current = false;
    };
  }, []);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (onClick) {
      onClick(e);
    }
    if (staticOnly || !autoplayRef.current) {
      return;
    }
    if (syncId) {
      emojiSyncManager.replayAll(syncId);
    } else {
      hasFinishedNonLoopRef.current = false;
      hasStartedPlayingRef.current = false;
      if (animRef.current) {
        playbackCoordinator.requestPlayback({
          id: playerIdRef.current,
          priority: 2,
          onPlay: () => {
            isPlaybackGrantedRef.current = true;
            hasStartedPlayingRef.current = true;
            if (animRef.current) {
              animRef.current.goToAndPlay(0, true);
            }
          },
          onPause: () => {
            isPlaybackGrantedRef.current = false;
            if (animRef.current) {
              animRef.current.pause();
            }
          },
        });
      }
    }
  };

  const handleMouseEnter = () => {
    if (staticOnly || !autoplayRef.current) return;
    if (playOnHover) {
      isHoveredRef.current = true;
      hasFinishedNonLoopRef.current = false;
      updatePlayback();
    }
  };

  const handleMouseLeave = () => {
    if (playOnHover) {
      isHoveredRef.current = false;
      updatePlayback();
    }
  };


  const placeholderFontSize = typeof size === 'number'
    ? `${Math.round(size * 0.85)}px`
    : (size ? `calc(${size} * 0.85)` : '75cqmin');

  return (
    <div
      ref={wrapperRef}
      className={className}
      onClick={handleClick}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        overflow: 'hidden',
        containerType: 'size',
        ...style,
      }}
    >
      {!isReady && (
        <>
          {staticWebpSrc && !webpLoaded && (
            <img
              src={staticWebpSrc}
              alt=""
              decoding="async"
              aria-hidden="true"
              onLoad={() => {
                loadedPlaceholderWebp.add(staticWebpSrc);
                setWebpLoaded(true);
              }}
              style={{
                position: 'absolute',
                width: 1,
                height: 1,
                opacity: 0,
                pointerEvents: 'none',
              }}
              draggable={false}
            />
          )}
          {staticWebpSrc && webpLoaded ? (
            <div
              className="select-none pointer-events-none absolute inset-0"
              style={{
                backgroundColor: 'var(--emoji-shadow-color, rgba(255, 255, 255, 0.16))',
                WebkitMaskImage: `url("${staticWebpSrc}")`,
                maskImage: `url("${staticWebpSrc}")`,
                WebkitMaskRepeat: 'no-repeat',
                maskRepeat: 'no-repeat',
                WebkitMaskPosition: 'center',
                maskPosition: 'center',
                WebkitMaskSize: 'contain',
                maskSize: 'contain',
              }}
              aria-hidden="true"
            />
          ) : placeholderChar ? (
            <span
              className="emoji-font select-none pointer-events-none absolute inset-0 flex items-center justify-center leading-none"
              style={{
                fontSize: placeholderFontSize,
                lineHeight: 1,
                filter: 'var(--emoji-shadow-filter, brightness(0) invert(1) opacity(0.16))',
                userSelect: 'none',
                WebkitUserSelect: 'none',
                width: '100%',
                height: '100%',
              }}
              aria-hidden="true"
            >
              {placeholderChar}
            </span>
          ) : (
            <div
              className="select-none pointer-events-none absolute rounded-full"
              style={{
                width: '64%',
                height: '64%',
                backgroundColor: 'var(--emoji-shadow-color, rgba(255, 255, 255, 0.16))',
              }}
              aria-hidden="true"
            />
          )}
        </>
      )}
      <div
        ref={containerRef}
        style={{
          width: '100%',
          height: '100%',
          position: 'absolute',
          inset: 0,
          opacity: isReady ? 1 : 0,
          transition: isReady ? 'opacity 90ms ease-out' : 'none',
          pointerEvents: 'none',
        }}
      />
    </div>
  );
};
