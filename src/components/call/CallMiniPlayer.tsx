import { useCallStore } from '../../store/useCallStore';
import { useChatStore } from '../../store/useChatStore';
import { useTranslation } from 'react-i18next';
import { Mic, MicOff } from 'lucide-react';

interface CallMiniPlayerProps {
  isMobileView?: boolean;
}

export const CallMiniPlayer = ({ isMobileView = false }: CallMiniPlayerProps) => {
  const { t } = useTranslation();
  const activeCall = useCallStore((state) => state.activeCall);
  const callState = useCallStore((state) => state.callState);
  const duration = useCallStore((state) => state.duration);
  const isMicEnabled = useCallStore((state) => state.isMicEnabled);
  const statusMessage = useCallStore((state) => state.statusMessage);
  const endCall = useCallStore((state) => state.endCall);
  const initiateCall = useCallStore((state) => state.initiateCall);
  const toggleMic = useCallStore((state) => state.toggleMic);
  const setMinimized = useCallStore((state) => state.setMinimized);

  const activeChatId = useChatStore((state) => state.activeChatId);
  const chat = useChatStore((state) =>
    activeCall ? state.chats.find((c) => c.id === activeCall.chatId) : null
  );
  const otherName = chat?.name || activeCall?.chatId || '';

  if (!activeCall) return null;
  if (activeCall.chatType === 'group' || chat?.type === 'group' || activeCall.chatId === activeChatId) return null;

  const isPreparing = callState === 'preparing';
  const isConnected = callState === 'connected';

  const formatDuration = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div
      className="w-full flex-shrink-0 pointer-events-none select-none"
      style={{
        padding: isMobileView ? 0 : '8px 16px 0 16px',
        boxSizing: 'border-box',
      }}
    >
      <div
        onClick={() => setMinimized(false)}
        className="global-call-mini-player flex items-center select-none cursor-pointer pointer-events-auto"
        style={{
          maxWidth: isMobileView ? '100%' : '720px',
          width: '100%',
          margin: '0 auto',
          height: '48px',
          minHeight: '48px',
          borderRadius: isMobileView ? '16px' : '9999px',
          backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
          backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
          WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
          boxShadow: 'var(--tg-menu-shadow, 0 8px 28px rgba(0, 0, 0, 0.35))',
          overflow: 'hidden',
          border: 'none',
          paddingLeft: '14px',
          paddingRight: '8px',
          position: 'relative',
          zIndex: 10,
          boxSizing: 'border-box',
          transition: 'filter 0.15s ease',
        }}
      >
        <style>{`
          .global-call-mini-player {
            --call-mini-accent: var(--accent-color, #a995ec);
            --call-mini-btn-hover: var(--surface-hover, rgba(255, 255, 255, 0.08));
          }
          .global-call-mini-player:hover {
            filter: brightness(1.04);
          }
          [data-theme="light"] .global-call-mini-player,
          [data-theme-light="true"] .global-call-mini-player {
            --call-mini-accent: var(--accent-color, #2c6bed);
            --call-mini-btn-hover: var(--surface-hover, rgba(0, 0, 0, 0.06));
          }
          .global-call-mini-btn {
            background: transparent;
            transition: background-color 0.15s ease, transform 0.15s ease;
          }
          .global-call-mini-btn:hover {
            background-color: var(--call-mini-btn-hover);
          }
        `}</style>
      <div className="flex items-center gap-3 z-10 min-w-0 flex-1">
        <div
          className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--call-mini-accent) 16%, transparent)',
            color: 'var(--call-mini-accent)',
          }}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 512 512"
            width="18"
            height="18"
          >
            <path
              fill="currentColor"
              d="M472 432h-48a24 24 0 0 1-24-24V104a24 24 0 0 1 24-24h48a24 24 0 0 1 24 24v304a24 24 0 0 1-24 24m-128 0h-48a24 24 0 0 1-24-24V184a24 24 0 0 1 24-24h48a24 24 0 0 1 24 24v224a24 24 0 0 1-24 24m-128 0h-48a24 24 0 0 1-24-24V248a24 24 0 0 1 24-24h48a24 24 0 0 1 24 24v160a24 24 0 0 1-24 24m-128 0H40a24 24 0 0 1-24-24v-96a24 24 0 0 1 24-24h48a24 24 0 0 1 24 24v96a24 24 0 0 1-24 24"
            />
          </svg>
        </div>

        <div className="flex flex-col min-w-0 flex-1 justify-center" style={{ gap: '1px' }}>
          <span
            className="truncate font-semibold text-[13.5px] leading-[1.2]"
            style={{ color: 'var(--text-main, #ffffff)' }}
          >
            {otherName}
          </span>
          {(statusMessage || isConnected) && (
            <span
              className="text-[11.5px] leading-[1.2] tabular-nums font-medium truncate"
              style={{ color: statusMessage ? 'var(--text-dim, #8a96a3)' : 'var(--call-mini-accent)' }}
            >
              {statusMessage || formatDuration(duration)}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 ml-2 flex-shrink-0 z-10">
        <button
          type="button"
          aria-label={isMicEnabled ? t('call.mic') : t('call.mic_off')}
          onClick={(e) => {
            e.stopPropagation();
            toggleMic();
          }}
          className="global-call-mini-btn w-9 h-9 rounded-full flex items-center justify-center cursor-pointer border-0 outline-none"
          style={{
            padding: 0,
            color: isMicEnabled ? 'var(--call-mini-accent)' : 'var(--text-dim, #8a96a3)',
          }}
        >
          {isMicEnabled ? <Mic size={19} /> : <MicOff size={19} />}
        </button>

        {isPreparing ? (
          <button
            type="button"
            aria-label={t('call.call')}
            onClick={(e) => {
              e.stopPropagation();
              initiateCall();
            }}
            className="global-call-mini-btn w-9 h-9 rounded-full flex items-center justify-center cursor-pointer border-0 outline-none"
            style={{
              padding: 0,
              color: 'var(--call-mini-accent)',
            }}
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="19" height="19" className="w-[19px] h-[19px]">
              <path fill="currentColor" d="m19.23 15.26l-2.54-.29a1.99 1.99 0 0 0-1.64.57l-1.84 1.84a15.05 15.05 0 0 1-6.59-6.59l1.85-1.85c.43-.43.64-1.03.57-1.64l-.29-2.52a2 2 0 0 0-1.99-1.77H5.03c-1.13 0-2.07.94-2 2.07c.53 8.54 7.36 15.36 15.89 15.89c1.13.07 2.07-.87 2.07-2v-1.73c.01-1.01-.75-1.86-1.76-1.98" />
            </svg>
          </button>
        ) : (
          <button
            type="button"
            aria-label={t('call.hang_up')}
            onClick={(e) => {
              e.stopPropagation();
              endCall();
            }}
            className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer border-0 outline-none transition-transform hover:scale-105 active:scale-95"
            style={{
              padding: 0,
              color: '#ff595a',
              backgroundColor: 'rgba(255, 89, 90, 0.14)',
            }}
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="19" height="19" className="w-[19px] h-[19px]">
              <path fill="currentColor" d="m4.51 15.48l2-1.59c.48-.38.76-.96.76-1.57v-2.6c3.02-.98 6.29-.99 9.32 0v2.61c0 .61.28 1.19.76 1.57l1.99 1.58c.8.63 1.94.57 2.66-.15l1.22-1.22c.8-.8.8-2.13-.05-2.88c-6.41-5.66-16.07-5.66-22.48 0c-.85.75-.85 2.08-.05 2.88l1.22 1.22c.71.72 1.85.78 2.65.15" />
            </svg>
          </button>
        )}
      </div>
      </div>
    </div>
  );
};
