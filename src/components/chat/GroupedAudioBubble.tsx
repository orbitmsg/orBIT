import { memo, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { MediaItem, Message, useChatStore } from '../../store/useChatStore';
import { useAudioStore } from '../../store/useAudioStore';
import { useUploadProgressStore } from '../../store/useUploadProgressStore';
import { AudioCoverWithPlay, AudioCoverState } from '../audio/AudioCoverWithPlay';
import { PlaybackWaveRing } from '../audio/PlaybackWaveRing';
import { useDecryptedMedia } from '../../lib/media-utils';

interface GroupedAudioBubbleProps {
  items: MediaItem[];
  sharedSecret: string | undefined;
  msg: Message;
  chatId?: string;
  timeNode?: React.ReactNode;
  isOwn?: boolean;
  onCancelUpload?: () => void;
}

const AudioTrackRow = memo(({
  item,
  index,
  sharedSecret,
  isCurrentTrack,
  isPlaying,
  msg,
  chatId,
  isOwn = false,
  onPlayToggle,
  onCancelUpload,
  isSingle = false,
}: {
  item: MediaItem;
  index: number;
  sharedSecret: string | undefined;
  isCurrentTrack: boolean;
  isPlaying: boolean;
  msg: Message;
  chatId?: string;
  isOwn?: boolean;
  onPlayToggle: (resolvedCover: string | null, resolvedDuration: number, resolvedTitle: string, resolvedArtist: string) => void;
  onCancelUpload?: () => void;
  isSingle?: boolean;
}) => {
  const msgId = msg.id;
  const resolvedChatId = chatId || (msg as any).chatId || (msg as any).chat_id || useChatStore.getState().activeChatId || undefined;
  const { t } = useTranslation();
  const fileFallbackTitle = item.name?.replace(/\.[^.]+$/, '') || t('chatWindow.audio', 'Аудио');
  const [cover, setCover] = useState<string | null>(item.audioMetadata?.cover || null);
  const [duration, setDuration] = useState<number>(item.audioMetadata?.duration || item.duration || 0);
  const [title, setTitle] = useState<string>(item.audioMetadata?.title || fileFallbackTitle);
  const [artist, setArtist] = useState<string>(item.audioMetadata?.artist || '');

  const autoLoad = useChatStore((state) => state.shouldAutoLoadMedia('audio', item.size || item.audioMetadata?.size, isOwn));

  const { blobUrl, load, isLoading: mediaLoading, progress } = useDecryptedMedia(
    item.url,
    item.key || sharedSecret,
    item.name,
    item.mime || 'audio/mpeg',
    resolvedChatId,
    msgId,
    autoLoad
  );

  useEffect(() => {
    if (item.audioMetadata?.cover && !cover) {
      setCover(item.audioMetadata.cover);
    }
    if ((item.audioMetadata?.duration || item.duration) && duration === 0) {
      setDuration(item.audioMetadata?.duration || item.duration || 0);
    }
    if (item.audioMetadata?.title && (title === fileFallbackTitle || !title || title === t('chatWindow.audio', 'Аудио'))) {
      setTitle(item.audioMetadata.title);
    }
    if (item.audioMetadata?.artist && !artist) {
      setArtist(item.audioMetadata.artist);
    }
  }, [item.audioMetadata, item.duration, cover, duration, title, artist, t, fileFallbackTitle]);

  useEffect(() => {
    if (!blobUrl) return;
    let cancelled = false;

    if (typeof window.jsmediatags !== 'undefined' && (!item.audioMetadata?.title || !item.audioMetadata?.artist || (!cover && !item.audioMetadata?.cover))) {
      fetch(blobUrl)
        .then((res) => res.blob())
        .then((blob) => {
          window.jsmediatags?.read(blob, {
            onSuccess: (tag: any) => {
              if (cancelled) return;
              const tags = tag.tags;
              if (tags?.title && (title === fileFallbackTitle || !title || title === t('chatWindow.audio', 'Аудио'))) {
                setTitle(tags.title);
              }
              if (tags?.artist && !artist) {
                setArtist(tags.artist);
              }
              const picture = tags?.picture;
              if (picture) {
                let binary = '';
                for (let i = 0; i < picture.data.length; i++) {
                  binary += String.fromCharCode(picture.data[i]);
                }
                setCover(`data:${picture.format};base64,${window.btoa(binary)}`);
              }
            },
            onError: () => {},
          });
        })
        .catch(() => {});
    }

    if (duration === 0 && !item.duration && !item.audioMetadata?.duration) {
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
  }, [blobUrl, cover, duration, title, artist, t]);

  const formatTime = (seconds: number) => {
    if (!seconds || isNaN(seconds) || !isFinite(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const isUploading = Boolean(
    item.uploading && (msg.status === 'sending' || msg.status === 'pending')
  );

  const handleRowClick = () => {
    if (isUploading) return;
    if (!blobUrl) {
      if (!mediaLoading) load();
      return;
    }
    onPlayToggle(cover, duration, title, artist);
  };

  const itemTotalSize = item.size || (item.audioMetadata?.size || 0);
  const liveProgress = useUploadProgressStore((s) => msg.id ? (s.progressByKey[`${msg.id}_${index}`] ?? s.progressByKey[msg.id]) : undefined);
  const uploadProgress = liveProgress
    ? Math.max(0, liveProgress.fraction)
    : (itemTotalSize > 0 ? Math.min(1, Math.max(0, ((item.uploadedMb || 0) * 1024 * 1024) / itemTotalSize)) : 0);
  const uploadedMbStr = liveProgress ? liveProgress.uploadedMb.toFixed(1) : (item.uploadedMb || 0).toFixed(1);
  const sizeMbStr = liveProgress && liveProgress.totalMb > 0
    ? liveProgress.totalMb.toFixed(1)
    : (itemTotalSize > 0 ? (itemTotalSize / (1024 * 1024)).toFixed(1) : '0.0');

  const coverState: AudioCoverState = isUploading
    ? 'uploading'
    : (!blobUrl
      ? (mediaLoading ? 'downloading' : 'download')
      : (isCurrentTrack && isPlaying ? 'pause' : 'play'));

  return (
    <div
      onClick={handleRowClick}
      className={`flex items-center gap-2.5 w-full cursor-pointer rounded-lg ${isSingle ? 'py-0 px-0 pr-12' : 'py-1 px-1'}`}
      style={{
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      <div className="relative shrink-0 flex items-center justify-center" style={{ width: 48, height: 48 }}>
        <PlaybackWaveRing isPlaying={isCurrentTrack && isPlaying} size={48} isOwn={isOwn} />
        <div style={{ position: 'relative', zIndex: 2 }}>
          <AudioCoverWithPlay
            cover={cover}
            isPlayingTrack={isCurrentTrack && isPlaying}
            size={48}
            onClick={handleRowClick}
            onCancel={onCancelUpload}
            state={coverState}
            progress={isUploading ? uploadProgress : (mediaLoading ? progress : undefined)}
            isOwn={isOwn}
            ariaLabel={mediaLoading ? 'Cancel download' : (!blobUrl ? 'Download audio' : (isCurrentTrack && isPlaying ? 'Pause' : 'Play'))}
          />
        </div>
      </div>

      <div className="flex flex-col min-w-0 flex-1 justify-center overflow-hidden">
        <span className="truncate text-[13px] font-semibold leading-snug" style={{ color: isOwn ? '#ffffff' : 'var(--text-main)' }}>
          {artist ? `${artist} – ${title}` : title}
        </span>
        {isUploading ? (
          <span className="text-[11px] font-medium mt-0.5 tabular-nums" style={{ color: isOwn ? 'rgba(255, 255, 255, 0.8)' : 'var(--text-dim)' }}>
            {`${uploadedMbStr} / ${sizeMbStr} MB`}
          </span>
        ) : (
          <span className="text-[11px] font-medium mt-0.5 tabular-nums" style={{ color: isOwn ? 'rgba(255, 255, 255, 0.8)' : 'var(--text-dim)' }}>
            {formatTime(duration)}
          </span>
        )}
      </div>
    </div>
  );
});

AudioTrackRow.displayName = 'AudioTrackRow';

export const GroupedAudioBubble = memo(({
  items,
  sharedSecret,
  msg,
  chatId,
  timeNode,
  isOwn = false,
  onCancelUpload,
}: GroupedAudioBubbleProps) => {
  const resolvedChatId = chatId || (msg as any).chatId || (msg as any).chat_id || useChatStore.getState().activeChatId || '';
  const currentTrack = useAudioStore((state) => state.currentTrack);
  const isGlobalPlaying = useAudioStore((state) => state.isPlaying);
  const play = useAudioStore((state) => state.play);
  const pause = useAudioStore((state) => state.pause);
  const setQueue = useAudioStore((state) => state.setQueue);

  const handlePlayToggle = (
    item: MediaItem,
    index: number,
    resolvedCover: string | null,
    resolvedDuration: number,
    resolvedTitle: string,
    resolvedArtist: string
  ) => {
    const isThisTrack = Boolean(
      currentTrack && (currentTrack.url === item.url || (item.name && currentTrack.title === item.name))
    );
    if (isThisTrack) {
      if (isGlobalPlaying) {
        pause();
      } else {
        play();
      }
      return;
    }

    const playlist = items.map((it, idx) => {
      const isSelected = idx === index;
      return {
        id: `${msg.id || 'msg'}_audio_${idx}`,
        chatId: resolvedChatId,
        title: isSelected ? resolvedTitle : (it.audioMetadata?.title || it.name?.replace(/\.[^.]+$/, '') || 'Аудио'),
        artist: isSelected ? resolvedArtist : (it.audioMetadata?.artist || ''),
        duration: isSelected ? resolvedDuration : (it.audioMetadata?.duration || it.duration || 0),
        cover: isSelected ? resolvedCover : (it.audioMetadata?.cover || null),
        url: it.url,
        sharedSecret: it.key || msg.mediaKey || sharedSecret || '',
        message: msg,
      };
    });

    setQueue(playlist);
    const selectedTrack = playlist[index];
    if (selectedTrack) {
      play(selectedTrack);
    }
  };

  const isSingle = items.length === 1 && !msg.text;

  return (
    <div
      className="grouped-audio-bubble flex flex-col w-[330px] max-w-full select-none"
      style={{
        width: '330px',
        maxWidth: '100%',
        padding: isSingle ? '8px 12px 8px 8px' : '6px 8px 6px 8px',
        height: isSingle ? '64px' : 'auto',
        minHeight: isSingle ? '64px' : undefined,
        justifyContent: isSingle ? 'center' : undefined,
        position: 'relative',
        boxSizing: 'border-box',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      <style>{`
        .grouped-audio-bubble,
        .grouped-audio-bubble * {
          -webkit-user-select: none !important;
          -moz-user-select: none !important;
          -ms-user-select: none !important;
          user-select: none !important;
          -webkit-user-drag: none !important;
        }
      `}</style>
      <div className={`flex flex-col gap-1 w-full ${isSingle ? 'h-full justify-center' : ''}`}>
        {items.map((item, index) => {
          const isThisTrack = Boolean(
            currentTrack && (currentTrack.url === item.url || (item.name && currentTrack.title === item.name))
          );
          return (
            <AudioTrackRow
              key={index}
              item={item}
              index={index}
              sharedSecret={sharedSecret}
              isCurrentTrack={isThisTrack}
              isPlaying={isGlobalPlaying}
              msg={msg}
              chatId={resolvedChatId || undefined}
              isOwn={isOwn}
              onCancelUpload={onCancelUpload}
              onPlayToggle={(resolvedCover, resolvedDuration, resolvedTitle, resolvedArtist) =>
                handlePlayToggle(item, index, resolvedCover, resolvedDuration, resolvedTitle, resolvedArtist)
              }
              isSingle={isSingle}
            />
          );
        })}
      </div>

      {msg.text ? (
        <div className="flex items-end justify-between gap-3 px-1 pt-1 pb-0.5 select-none">
          <div className="text-[13.5px] text-[var(--text-main)] leading-snug break-words flex-1 select-none">
            {msg.text}
          </div>
          <div className="flex items-center justify-end gap-1 flex-shrink-0 mb-0.5 select-none">
            {timeNode}
          </div>
        </div>
      ) : (
        <div
          className="select-none message-time-badge pointer-events-none"
          style={{
            position: isSingle ? 'absolute' : 'relative',
            bottom: isSingle ? (isOwn ? '3px' : '5px') : undefined,
            right: isSingle ? (isOwn ? '4px' : '8px') : undefined,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            marginTop: isSingle ? 0 : '2px',
            marginRight: isSingle ? 0 : (isOwn ? '-2px' : '0px'),
            marginBottom: isSingle ? 0 : '-2px',
            gap: '2px',
            lineHeight: 1,
            userSelect: 'none',
            WebkitUserSelect: 'none',
            zIndex: 2,
          }}
        >
          {timeNode}
        </div>
      )}
    </div>
  );
});

GroupedAudioBubble.displayName = 'GroupedAudioBubble';
