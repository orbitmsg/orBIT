import React, { useEffect, useRef, useState } from 'react';
import { MicOff, Monitor } from 'lucide-react';
import { Avatar } from '../common/Avatar';
import { liveKitService, type ParticipantInfo } from '../../services/livekitService';
import type { Chat } from '../../store/useChatStore';
import { useAuthStore } from '../../store/useAuthStore';

interface ParticipantTileProps {
  participant: ParticipantInfo;
  avatarUrl?: string | null;
  isSpotlight?: boolean;
  onClick?: () => void;
}

const ParticipantTile: React.FC<ParticipantTileProps> = ({
  participant,
  avatarUrl,
  isSpotlight = false,
  onClick,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [hasVideoTrack, setHasVideoTrack] = useState(false);

  useEffect(() => {
    const syncVideo = () => {
      const el = videoRef.current;
      if (!el) return;
      const track = participant.isLocal
        ? (participant.screenShareEnabled ? liveKitService.getScreenShareTrack() : liveKitService.getLocalVideoTrack())
        : (participant.screenShareEnabled
            ? liveKitService.getRemoteScreenShareTrack(participant.identity)
            : liveKitService.getRemoteVideoTrack(participant.identity));

      if (track && !track.isMuted && (participant.videoEnabled || participant.screenShareEnabled)) {
        try {
          track.attach(el);
          setHasVideoTrack(true);
        } catch {
          setHasVideoTrack(false);
        }
      } else {
        try {
          if (track) track.detach(el);
        } catch {}
        setHasVideoTrack(false);
      }
    };

    syncVideo();
    liveKitService.on('trackSubscribed', syncVideo);
    liveKitService.on('trackUnsubscribed', syncVideo);
    liveKitService.on('trackMuted', syncVideo);
    liveKitService.on('trackUnmuted', syncVideo);
    liveKitService.on('cameraChanged', syncVideo);
    liveKitService.on('screenShareChanged', syncVideo);

    return () => {
      liveKitService.off('trackSubscribed', syncVideo);
      liveKitService.off('trackUnsubscribed', syncVideo);
      liveKitService.off('trackMuted', syncVideo);
      liveKitService.off('trackUnmuted', syncVideo);
      liveKitService.off('cameraChanged', syncVideo);
      liveKitService.off('screenShareChanged', syncVideo);
    };
  }, [participant.identity, participant.isLocal, participant.videoEnabled, participant.screenShareEnabled]);

  const displayName = participant.name || participant.identity.split('_')[0] || 'User';

  return (
    <div
      onClick={onClick}
      className="relative rounded-2xl overflow-hidden flex items-center justify-center cursor-pointer transition-all select-none"
      style={{
        backgroundColor: 'rgba(255, 255, 255, 0.06)',
        boxShadow: participant.isSpeaking
          ? '0 0 0 2.5px var(--accent-color, #22c55e), 0 8px 24px rgba(0, 0, 0, 0.35)'
          : '0 0 0 1px rgba(255, 255, 255, 0.08)',
        minHeight: isSpotlight ? '320px' : '150px',
        aspectRatio: isSpotlight ? '16 / 9' : '4 / 3',
        width: '100%',
        maxHeight: isSpotlight ? '58vh' : '240px',
      }}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`w-full h-full ${participant.screenShareEnabled ? 'object-contain bg-black' : 'object-cover'} ${participant.isLocal && !participant.screenShareEnabled ? '-scale-x-100' : ''}`}
        style={{ display: hasVideoTrack ? 'block' : 'none' }}
      />

      {!hasVideoTrack && (
        <div className="flex flex-col items-center justify-center p-4">
          <div className="relative">
            {participant.isSpeaking && (
              <div
                className="absolute -inset-2 rounded-full animate-ping opacity-25 pointer-events-none"
                style={{ backgroundColor: 'var(--accent-color, #22c55e)' }}
              />
            )}
            <Avatar
              src={avatarUrl}
              alt={displayName}
              className={isSpotlight ? 'w-24 h-24 rounded-full' : 'w-16 h-16 rounded-full'}
            />
          </div>
        </div>
      )}

      <div
        className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none"
      >
        <div
          className="px-2.5 py-1 rounded-full text-[12px] font-medium text-white truncate max-w-[82%] flex items-center gap-1.5"
          style={{
            backgroundColor: 'rgba(0, 0, 0, 0.56)',
            backdropFilter: 'blur(8px)',
          }}
        >
          {participant.screenShareEnabled && <Monitor size={12} className="shrink-0" />}
          <span className="truncate">{displayName}</span>
        </div>

        {!participant.audioEnabled && (
          <div
            className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'rgba(239, 68, 68, 0.85)',
              color: '#ffffff',
            }}
          >
            <MicOff size={12} />
          </div>
        )}
      </div>
    </div>
  );
};

interface GroupCallParticipantsGridProps {
  chat: Chat | null | undefined;
  groupTitle: string;
  durationStr: string;
  knownAvatars?: Record<string, string>;
}

export const GroupCallParticipantsGrid: React.FC<GroupCallParticipantsGridProps> = ({
  chat,
  groupTitle,
  durationStr,
  knownAvatars,
}) => {
  const myAvatar = useAuthStore((s) => s.avatarUrl);
  const [participants, setParticipants] = useState<ParticipantInfo[]>(() => liveKitService.allParticipants);
  const [spotlightId, setSpotlightId] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      setParticipants([...liveKitService.allParticipants]);
    };
    sync();
    liveKitService.on('participantsChanged', sync);
    liveKitService.on('participantJoined', sync);
    liveKitService.on('participantLeft', sync);
    liveKitService.on('activeSpeakersChanged', sync);
    liveKitService.on('micChanged', sync);
    liveKitService.on('cameraChanged', sync);
    liveKitService.on('screenShareChanged', sync);
    liveKitService.on('trackMuted', sync);
    liveKitService.on('trackUnmuted', sync);

    return () => {
      liveKitService.off('participantsChanged', sync);
      liveKitService.off('participantJoined', sync);
      liveKitService.off('participantLeft', sync);
      liveKitService.off('activeSpeakersChanged', sync);
      liveKitService.off('micChanged', sync);
      liveKitService.off('cameraChanged', sync);
      liveKitService.off('screenShareChanged', sync);
      liveKitService.off('trackMuted', sync);
      liveKitService.off('trackUnmuted', sync);
    };
  }, []);

  const resolveAvatar = (p: ParticipantInfo): string | null => {
    if (p.isLocal) return myAvatar || null;
    const parts = p.identity.split('_');
    const candidateCode = parts.length >= 2 ? parts[1] : p.identity;
    if (knownAvatars?.[candidateCode]) return knownAvatars[candidateCode];
    const member = (chat?.members || []).find(
      (m) => m.userCode === candidateCode || (m.nickname && m.nickname === p.name)
    );
    return member?.avatarUrl || null;
  };

  const spotlighted = spotlightId ? participants.find((p) => p.identity === spotlightId) : null;
  const gridCols =
    participants.length <= 1
      ? 'grid-cols-1 max-w-[420px]'
      : participants.length === 2
      ? 'grid-cols-2 max-w-[740px]'
      : participants.length <= 4
      ? 'grid-cols-2 max-w-[740px]'
      : 'grid-cols-3 max-w-[920px]';

  return (
    <div className="w-full h-full flex flex-col items-center justify-center px-4 py-2 gap-4 min-h-0 overflow-y-auto custom-scrollbar">
      <div className="flex flex-col items-center text-center select-none shrink-0">
        <h2 className="text-[19px] font-bold text-white m-0 truncate max-w-[420px]">{groupTitle}</h2>
        <span className="text-[12.5px] font-medium tabular-nums" style={{ color: 'var(--accent-light, #a995ec)' }}>
          {durationStr} · {participants.length}
        </span>
      </div>

      {spotlighted ? (
        <div className="w-full max-w-[820px] flex flex-col gap-3 items-center">
          <ParticipantTile
            participant={spotlighted}
            avatarUrl={resolveAvatar(spotlighted)}
            isSpotlight={true}
            onClick={() => setSpotlightId(null)}
          />
          {participants.length > 1 && (
            <div className="flex items-center gap-2.5 overflow-x-auto max-w-full py-1 px-2">
              {participants
                .filter((p) => p.identity !== spotlighted.identity)
                .map((p) => (
                  <div key={p.identity} className="w-36 shrink-0">
                    <ParticipantTile
                      participant={p}
                      avatarUrl={resolveAvatar(p)}
                      onClick={() => setSpotlightId(p.identity)}
                    />
                  </div>
                ))}
            </div>
          )}
        </div>
      ) : (
        <div className={`grid ${gridCols} gap-3 w-full mx-auto`}>
          {participants.map((p) => (
            <ParticipantTile
              key={p.identity}
              participant={p}
              avatarUrl={resolveAvatar(p)}
              onClick={() => setSpotlightId(p.identity)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
