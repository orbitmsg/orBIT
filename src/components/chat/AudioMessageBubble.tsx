import { useEffect, useState, useCallback, memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Message, useChatStore } from '../../store/useChatStore';
import { useUploadProgressStore } from '../../store/useUploadProgressStore';
import { useDecryptedMedia } from '../../lib/media-utils';
import { useAudioStore } from '../../store/useAudioStore';
import { AudioCoverWithPlay } from '../audio/AudioCoverWithPlay';
import { PlaybackWaveRing } from '../audio/PlaybackWaveRing';
import { MessageReactions } from './ReactionBadge';
import { formatTimeOfDay } from '../../utils/messageUtils';

const orbitFs = (px: number) => `calc(${px}px * var(--text-scale, 1))`;

interface AudioMessageBubbleProps {
  msg: Message;
  chatId?: string;
  sharedSecret: string | undefined;
  bubbleRadius: number | string;
  onContextMenu?: (e: React.MouseEvent) => void;
  timeNode?: React.ReactNode;
  isOwn?: boolean;
  onCancelUpload?: () => void;
  reactions?: Record<string, string[]>;
  onToggleReaction?: (emoji: string) => void;
}

export const AudioMessageBubble = memo(({
  msg,
  chatId,
  sharedSecret,
  bubbleRadius,
  onContextMenu,
  timeNode,
  isOwn = false,
  onCancelUpload,
  reactions,
  onToggleReaction,
}: AudioMessageBubbleProps) => {
  const { t } = useTranslation();
  const fallbackTitle = msg.mediaName?.replace(/\.[^.]+$/, '') || t('chatWindow.audio');
  const [title, setTitle] = useState<string>(msg.audioMetadata?.title || fallbackTitle);
  const [artist, setArtist] = useState<string>(msg.audioMetadata?.artist || '');
  const [cover, setCover] = useState<string | null>(msg.audioMetadata?.cover || null);
  const [duration, setDuration] = useState<number>(msg.audioMetadata?.duration || 0);
  const [isLoading, setIsLoading] = useState(false);

  const trackId = msg.id;
  const isCurrentTrack = useAudioStore((state) => state.currentTrack?.id === trackId);
  const isPlaying = useAudioStore((state) => (isCurrentTrack ? state.isPlaying : false));
  const currentTime = useAudioStore((state) => (isCurrentTrack ? state.currentTime : 0));

  const play = useAudioStore((state) => state.play);
  const pause = useAudioStore((state) => state.pause);
  const addToQueue = useAudioStore((state) => state.addToQueue);

  const autoLoad = useChatStore((state) => state.shouldAutoLoadMedia('audio', msg.fileSize || (msg as any).size, isOwn));
  const timeFormat = useChatStore((state) => state.timeFormat);
  const showSeconds = useChatStore((state) => state.showSeconds);

  useEffect(() => {
    if (msg.audioMetadata?.title) {
      setTitle(msg.audioMetadata.title);
    }
    if (msg.audioMetadata?.artist) {
      setArtist(msg.audioMetadata.artist);
    }
    if (msg.audioMetadata?.cover && !cover) {
      setCover(msg.audioMetadata.cover);
    }
    if (msg.audioMetadata?.duration && duration === 0) {
      setDuration(msg.audioMetadata.duration);
    }
  }, [msg.audioMetadata, cover, duration]);

  const effectiveSecret = msg.mediaKey || sharedSecret;

  const { blobUrl, load, isLoading: mediaLoading, progress } = useDecryptedMedia(
    msg.mediaUrl!,
    effectiveSecret,
    msg.mediaName,
    msg.mime,
    chatId || (msg as any).chatId || (msg as any).chat_id,
    msg.id,
    autoLoad
  );

  const isDownloading = isLoading || mediaLoading;

  const handleDownload = useCallback(async () => {
    if (isDownloading) return;
    setIsLoading(true);
    try {
      await load();
    } catch (err) {
      console.error('Failed to load audio:', err);
    } finally {
      setIsLoading(false);
    }
  }, [load, isDownloading]);

  useEffect(() => {
    if (!blobUrl) return;
    let cancelled = false;

    if (typeof window.jsmediatags !== 'undefined' && (!msg.audioMetadata?.title || !msg.audioMetadata?.artist || (!cover && !msg.audioMetadata?.cover))) {
      const extractCover = async () => {
        try {
          const response = await fetch(blobUrl);
          const blob = await response.blob();
          window.jsmediatags.read(blob, {
            onSuccess: (tag: any) => {
              if (cancelled) return;
              const tags = tag?.tags;
              if (tags?.title && (!msg.audioMetadata?.title || title === fallbackTitle)) {
                setTitle(tags.title);
              }
              if (tags?.artist && !artist) {
                setArtist(tags.artist);
              }
              const picture = tags?.picture;
              if (picture && !cover) {
                let binary = '';
                for (let i = 0; i < picture.data.length; i++) {
                  binary += String.fromCharCode(picture.data[i]);
                }
                setCover(`data:${picture.format};base64,${window.btoa(binary)}`);
              }
            },
            onError: () => {},
          });
        } catch {}
      };
      extractCover();
    }

    if (duration === 0 && !msg.duration && !msg.audioMetadata?.duration) {
      const audio = new Audio();
      audio.preload = 'metadata';
      audio.src = blobUrl;
      audio.addEventListener('loadedmetadata', () => {
        if (!cancelled && audio.duration && isFinite(audio.duration)) {
          setDuration(audio.duration);
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [blobUrl, duration, cover, msg.duration, msg.audioMetadata]);

  const showPause = isCurrentTrack && isPlaying;

  const handlePlay = () => {
    if (showPause) {
      pause();
    } else if (blobUrl) {
      if (isCurrentTrack) {
        play();
      } else {
        const activeChatId = useChatStore.getState().activeChatId || '';
        const chatMessages = activeChatId ? useChatStore.getState().messagesByChatId[activeChatId] || [] : [];
        const audioMsgs = chatMessages.filter(
          (m) => (m.mediaType === 'audio' || m.mediaType === 'voice') && m.mediaUrl
        );

        const currentTrackObj = {
          id: msg.id!,
          chatId: activeChatId,
          title,
          artist,
          duration,
          cover,
          url: msg.mediaUrl!,
          sharedSecret: effectiveSecret || '',
          message: msg,
        };

        if (audioMsgs.length > 0) {
          const playlist = audioMsgs.map((m) => {
            if (m.id === msg.id) return currentTrackObj;
            return {
              id: m.id!,
              chatId: activeChatId,
              title: m.audioMetadata?.title || m.mediaName?.replace(/\.[^.]+$/, '') || t('chatWindow.audio'),
              artist: m.audioMetadata?.artist || '',
              duration: m.audioMetadata?.duration || 0,
              cover: m.audioMetadata?.cover || null,
              url: m.mediaUrl!,
              sharedSecret: m.mediaKey || sharedSecret || '',
              message: m,
            };
          });
          useAudioStore.getState().setQueue(playlist);
        }

        addToQueue(currentTrackObj);
      }
    }
  };

  const formatTime = (seconds: number) => {
    if (!seconds || isNaN(seconds) || !isFinite(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  let timeDisplay: string;
  if (isCurrentTrack) {
    const current = isFinite(currentTime) ? currentTime : 0;
    timeDisplay = `${formatTime(current)} / ${formatTime(duration)}`;
  } else {
    timeDisplay = formatTime(duration);
  }

  const isUploading = Boolean(
    msg.uploading && (msg.status === 'sending' || msg.status === 'pending')
  );
  const itemTotalSize = msg.audioMetadata?.size || (msg as any).size || msg.fileSize || 0;
  const liveProgress = useUploadProgressStore((s) => msg.id ? s.progressByKey[msg.id] : undefined);
  const uploadProgress = liveProgress
    ? Math.max(0, liveProgress.fraction)
    : (itemTotalSize > 0 ? Math.min(1, Math.max(0, ((msg.uploadedMb || 0) * 1024 * 1024) / itemTotalSize)) : 0);
  const uploadedMbStr = liveProgress ? liveProgress.uploadedMb.toFixed(1) : (msg.uploadedMb || 0).toFixed(1);
  const sizeMbStr = liveProgress && liveProgress.totalMb > 0
    ? liveProgress.totalMb.toFixed(1)
    : (itemTotalSize > 0 ? (itemTotalSize / (1024 * 1024)).toFixed(1) : '0.0');

  const coverState = isUploading
    ? 'uploading'
    : (!blobUrl
      ? (isDownloading ? 'downloading' : 'download')
      : (showPause ? 'pause' : 'play'));

  const hasReactions = Boolean(
    reactions &&
      Object.keys(reactions).some(
        (k) => !k.startsWith('_') && Array.isArray(reactions[k]) && reactions[k]!.length > 0
      )
  );

  return (
    <div
      className="group relative flex flex-col"
      style={{
        borderRadius: bubbleRadius,
        background: isOwn
          ? 'var(--chat-bubble-own-bg, var(--accent-color, #7C3AED))'
          : 'var(--chat-bubble-incoming-bg, var(--surface-container))',
        border: 'none',
        padding: '8px 12px 8px 8px',
        position: 'relative',
        width: '330px',
        maxWidth: '100%',
        height: hasReactions ? 'auto' : '64px',
        minHeight: '64px',
        boxSizing: 'border-box',
        overflow: hasReactions || showPause ? 'visible' : 'hidden',
      }}
      onContextMenu={onContextMenu}
    >
      <div className="flex items-center gap-2.5 h-full pr-12">
        <div className="select-none shrink-0 relative flex items-center justify-center" style={{ width: 48, height: 48 }}>
          <PlaybackWaveRing isPlaying={showPause} size={48} isOwn={isOwn} />
          <div style={{ position: 'relative', zIndex: 2 }}>
            <AudioCoverWithPlay
              cover={cover}
              isPlayingTrack={showPause}
              size={48}
              onClick={!blobUrl ? handleDownload : handlePlay}
              onCancel={onCancelUpload}
              state={coverState}
              progress={isUploading ? uploadProgress : (isDownloading ? progress : undefined)}
              isOwn={isOwn}
              ariaLabel={isDownloading ? 'Cancel download' : (!blobUrl ? 'Download audio' : (showPause ? 'Pause' : 'Play'))}
            />
          </div>
        </div>
        <div className="flex flex-col min-w-0 flex-1 justify-center gap-0.5 overflow-hidden" style={{ maxWidth: '100%' }}>
          <div
            className="font-semibold truncate select-text cursor-text"
            onClick={(e) => {
              if (window.getSelection()?.toString()?.trim()) {
                e.stopPropagation();
              }
            }}
            style={{
              fontSize: orbitFs(13),
              color: isOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--accent-text, var(--accent-color, #917bbd))',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: '100%',
              overflowWrap: 'break-word',
            }}
          >
            {artist ? `${artist} – ${title}` : title}
          </div>
          <div
            className="select-none"
            style={{
              fontSize: orbitFs(11),
              color: isOwn ? 'color-mix(in srgb, var(--bubble-own-text, #ffffff) 80%, transparent)' : 'var(--text-dim)',
            }}
          >
            {isUploading ? `${uploadedMbStr} / ${sizeMbStr} MB` : (isLoading ? t('chatWindow.loading') : timeDisplay)}
          </div>
        </div>
      </div>

      {hasReactions && (
        <div
          className="flex items-end mt-1.5 w-full select-none"
          style={{
            userSelect: 'none',
            WebkitUserSelect: 'none',
            paddingRight: '64px',
            paddingTop: '2px',
            minHeight: '26px',
          }}
        >
          <MessageReactions
            reactions={reactions}
            onToggleReaction={(emoji) => onToggleReaction?.(emoji)}
            isOwn={isOwn}
            activeChatId={chatId}
          />
        </div>
      )}

      <div
        style={{
          position: 'absolute',
          bottom: isOwn ? '3px' : '5px',
          right: isOwn ? '4px' : '8px',
          display: 'flex',
          alignItems: 'center',
          gap: '2px',
          pointerEvents: 'none',
          userSelect: 'none',
          lineHeight: 1,
          zIndex: 2,
        }}
      >
        {timeNode ? (
          timeNode
        ) : (
          <span
            style={{
              fontSize: orbitFs(11),
              color: isOwn ? 'color-mix(in srgb, var(--bubble-own-text, #ffffff) 90%, transparent)' : 'var(--text-dim)',
            }}
          >
            {formatTimeOfDay(msg.time, timeFormat, showSeconds)}
          </span>
        )}
      </div>
    </div>
  );
});