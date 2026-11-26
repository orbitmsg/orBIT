import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import lottie, { type AnimationItem } from 'lottie-web';
import { loadAnimatedEmoji } from '../../services/animatedEmojiManager';

interface CacheClearingModalProps {
  isOpen: boolean;
  title: string;
  subtitle: string;
}

const CLEANING_DUCK_TGS_URL = './assets/local_storage/cleaning_cache.tgs';

function cloneTgsJson(data: any): any {
  if (!data || typeof data !== 'object') return data;
  try {
    return typeof structuredClone === 'function' ? structuredClone(data) : JSON.parse(JSON.stringify(data));
  } catch {
    return data;
  }
}

export const CacheClearingModal: React.FC<CacheClearingModalProps> = ({
  isOpen,
  title,
  subtitle,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<AnimationItem | null>(null);

  useEffect(() => {
    if (!isOpen) {
      if (animRef.current) {
        try {
          animRef.current.stop();
          animRef.current.destroy();
        } catch {}
        animRef.current = null;
      }
      return;
    }

    let mounted = true;
    loadAnimatedEmoji(CLEANING_DUCK_TGS_URL)
      .then((raw) => {
        if (!mounted || !raw || !containerRef.current) return;
        if (animRef.current) {
          try {
            animRef.current.stop();
            animRef.current.destroy();
          } catch {}
          animRef.current = null;
        }
        containerRef.current.innerHTML = '';
        const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
        const anim = lottie.loadAnimation({
          container: containerRef.current,
          renderer: 'canvas',
          loop: true,
          autoplay: true,
          animationData: cloneTgsJson(raw),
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
  }, [isOpen]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10050,
            backgroundColor: 'rgba(0, 0, 0, 0.48)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            userSelect: 'none',
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 10 }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            style={{
              width: '100%',
              maxWidth: 320,
              borderRadius: 20,
              padding: '24px 24px 26px',
              backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.85))',
              backdropFilter: 'var(--tg-menu-backdrop-filter, blur(40px)) saturate(1.4)',
              WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(40px)) saturate(1.4)',
              boxShadow: 'var(--tg-menu-shadow, 0 16px 40px rgba(0, 0, 0, 0.45))',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
            }}
          >
            <div
              ref={containerRef}
              style={{
                width: 150,
                height: 150,
                marginBottom: 14,
                pointerEvents: 'none',
              }}
            />
            <div
              style={{
                fontSize: 16,
                fontWeight: 700,
                color: 'var(--text-main, #ffffff)',
                lineHeight: 1.3,
              }}
            >
              {title}
            </div>
            <div
              style={{
                fontSize: 13,
                fontWeight: 400,
                color: 'var(--text-dim, rgba(255, 255, 255, 0.65))',
                marginTop: 6,
                lineHeight: 1.4,
              }}
            >
              {subtitle}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
