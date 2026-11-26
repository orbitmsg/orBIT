import React from 'react';
import { Play } from 'lucide-react';
import { useChatStore } from '../../store/useChatStore';

interface VideoNoteQuoteThumbProps {
  chatId?: string | null;
  messageId?: string;
  size?: number;
}

export const VideoNoteQuoteThumb: React.FC<VideoNoteQuoteThumbProps> = ({
  chatId,
  messageId,
  size = 15,
}) => {
  const thumb = useChatStore((s) => {
    const cid = chatId || s.activeChatId;
    if (!cid || !messageId) return null;
    const msg = (s.messagesByChatId[cid] || []).find((m) => m.id === messageId);
    return msg?.thumbnail || msg?.blurPreview || null;
  });

  return (
    <span
      className="select-none flex-shrink-0"
      aria-hidden="true"
      style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: '50%',
        overflow: 'hidden',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        backgroundColor: thumb ? '#111111' : 'color-mix(in srgb, currentColor 22%, transparent)',
        border: '1px solid color-mix(in srgb, currentColor 45%, transparent)',
        verticalAlign: 'middle',
        boxSizing: 'border-box',
      }}
    >
      {thumb ? (
        <img
          src={thumb}
          alt=""
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
          }}
        />
      ) : (
        <Play size={Math.max(7, Math.round(size * 0.5))} fill="currentColor" strokeWidth={0} style={{ marginLeft: '1px' }} />
      )}
    </span>
  );
};
