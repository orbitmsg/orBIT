import React from 'react';
import { useTranslation } from 'react-i18next';
import { PhoneCall, Video } from 'lucide-react';
import { Avatar } from '../common/Avatar';
import type { Chat } from '../../store/useChatStore';

interface GroupCallTopBannerProps {
  chat: Chat;
  isMobileView?: boolean;
  onJoinCall: (callType: 'audio' | 'video') => void;
}

export const GroupCallTopBanner: React.FC<GroupCallTopBannerProps> = ({
  chat,
  isMobileView = false,
  onJoinCall,
}) => {
  const { t } = useTranslation();
  const activeCall = chat.activeCall;
  if (!activeCall) return null;

  const participants = activeCall.participants || [];
  const count = participants.length;
  const isVideo = activeCall.callType === 'video';

  return (
    <div
      className="w-full flex justify-center pointer-events-none select-none"
      style={{ padding: isMobileView ? '6px 10px 0 10px' : '6px 16px 0 16px' }}
    >
      <div
        className="w-full flex items-center justify-between gap-3 pointer-events-auto"
        style={{
          maxWidth: isMobileView ? '100%' : '720px',
          minHeight: '44px',
          padding: '6px 10px 6px 14px',
          borderRadius: '9999px',
          backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.78))',
          backdropFilter: 'blur(40px) saturate(1.4)',
          WebkitBackdropFilter: 'blur(40px) saturate(1.4)',
          boxShadow: 'var(--tg-menu-shadow, 0 8px 24px rgba(0, 0, 0, 0.32))',
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div
            className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 animate-pulse"
            style={{
              backgroundColor: 'rgba(34, 197, 94, 0.2)',
              color: '#22c55e',
            }}
          >
            {isVideo ? <Video size={15} /> : <PhoneCall size={15} />}
          </div>
          <div className="min-w-0 flex flex-col">
            <span className="text-[13px] font-semibold text-[var(--text-main)] truncate leading-tight">
              {isVideo
                ? t('group.videoChatLive', 'Видеочат')
                : t('group.voiceChatLive', 'Голосовой чат')}
            </span>
            <span className="text-[11.5px] text-[var(--text-dim)] truncate leading-tight">
              {t('group.callParticipantsCount', { count, defaultValue: `${count} участников` })}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {participants.length > 0 && (
            <div className="flex items-center -space-x-2">
              {participants.slice(0, 4).map((p) => (
                <Avatar
                  key={p.userCode}
                  src={p.avatarUrl}
                  alt={p.nickname || p.userCode}
                  className="w-6 h-6 rounded-full ring-2 ring-[var(--bg-secondary,#212121)]"
                />
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => onJoinCall(activeCall.callType || 'audio')}
            aria-label={t('group.joinCall', 'Войти')}
            className="px-4 py-1.5 rounded-full border-none text-[12.5px] font-semibold cursor-pointer transition-transform active:scale-95"
            style={{
              backgroundColor: '#22c55e',
              color: '#ffffff',
            }}
          >
            {t('group.joinCall', 'Войти')}
          </button>
        </div>
      </div>
    </div>
  );
};
