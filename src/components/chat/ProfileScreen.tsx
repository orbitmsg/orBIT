import { useState, useRef, useCallback, memo, useMemo, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { aivenRelayService } from '../../services/aivenRelayService';
import { ArrowLeft } from 'lucide-react';
import { DeveloperBadge, DeveloperToast } from '../ui/DeveloperBadge';
import { VerifiedBadge } from '../common/VerifiedBadge';
import { SUPPORT_AVATAR_URL } from '../../services/supportService';
import { formatLastSeen } from '../../utils/messageUtils';
import { handleScrollbarThumbMouseDown, handleScrollbarTrackMouseDown } from '../../utils/scrollbarDrag';
import { useHorizontalScroll } from '../../utils/horizontalScroll';
import { useChatStore, type Chat } from '../../store/useChatStore';
import { useAuthStore } from '../../store/useAuthStore';
import { Avatar, optimizeAvatarUrl } from '../common/Avatar';
import { OnlineIndicator } from '../common/OnlineIndicator';
import { NotesAvatar } from '../common/NotesAvatar';
import { getOrbitaMediaUrl } from '../../lib/media-utils';
import { useShallow } from 'zustand/react/shallow';
import { TelegramMediaViewer, type MediaViewerItem } from './TelegramMediaViewer';
import { type MediaOriginRect, captureOriginRect, tryOpenInSeparateMediaWindow } from './media-viewer/types';
import {
  type MediaGridItem,
  type ProfileScreenProps,
} from './profile/types';
import { computeMediaGroups } from './profile/mediaGrouping';
import {
  ProfileMediaGridTile,
  ProfileFileListItem,
  ProfileAudioListItem,
  ProfileVoiceListItem,
  ProfileLinkListItem,
} from './profile/ProfileMediaItems';
import { ProfileInfoCard } from './profile/ProfileInfoCard';
import { resolveProfileId } from './profile/resolveProfileId';
import { isVideoAvatarUrl } from '../../utils/staticImageValidation';
import { ProfileMusicBar } from '../profile/ProfileMusicBar';
import { ProfilePhotoGallery } from '../profile/ProfilePhotoGallery';
import { getProfileAvatarsList } from '../../utils/profileAvatars';
import { maskChatTitle } from '../../utils/screenshotMask';
import { useToastStore } from '../../store/useToastStore';
import { writeClipboardTextSafe } from '../../utils/clipboardToast';
import { GroupInfoPanel } from '../group/GroupInfoPanel';
import { useCallStore } from '../../store/useCallStore';

type ProfileMediaCapsuleTab = 'media' | 'files' | 'links' | 'audio' | 'gif' | 'voice';

export const ProfileScreen = memo(({ chatId, onClose, isMobileView = false, isDocked = false, onLinkClick }: ProfileScreenProps) => {
  const { t, i18n } = useTranslation();
  const [activeMediaTab, setActiveMediaTab] = useState<ProfileMediaCapsuleTab>(() => {
    return (window as any).__ORBITA_PENDING_PROFILE_TAB__ || 'media';
  });

  useEffect(() => {
    const pending = (window as any).__ORBITA_PENDING_PROFILE_TAB__;
    if (pending) {
      delete (window as any).__ORBITA_PENDING_PROFILE_TAB__;
      setActiveMediaTab(pending);
    }
    const handler = (e: Event) => {
      const tab = (e as CustomEvent)?.detail?.tab;
      if (tab) {
        delete (window as any).__ORBITA_PENDING_PROFILE_TAB__;
        setActiveMediaTab(tab);
      }
    };
    window.addEventListener('orbita:open-chat-profile', handler);
    return () => window.removeEventListener('orbita:open-chat-profile', handler);
  }, []);
  const [viewerState, setViewerState] = useState<{
    isOpen: boolean;
    items: MediaViewerItem[];
    initialIndex: number;
    originRect?: MediaOriginRect | null;
  }>({
    isOpen: false,
    items: [],
    initialIndex: 0,
    originRect: null,
  });

  const [devToastOpen, setDevToastOpen] = useState(false);

  const triggerDevToast = useCallback(() => {
    setDevToastOpen(true);
    setTimeout(() => setDevToastOpen(false), 3000);
  }, []);
  const updateChat = useChatStore((state) => state.updateChat);
  const toggleChatMuted = useChatStore((state) => state.toggleChatMuted);
  const isScreenshotMaskActive = useChatStore((state) => state.isScreenshotMaskActive);

  const chat = useChatStore((state) => state.chats.find(c => c.id === chatId));

  const profileScrollRef = useRef<HTMLDivElement>(null);
  const capsuleTabsRef = useRef<HTMLDivElement>(null);
  const capsuleScrollHandlers = useHorizontalScroll(capsuleTabsRef, [chatId, activeMediaTab]);
  const [isDeferredMediaReady, setIsDeferredMediaReady] = useState(false);
  const [profileThumb, setProfileThumb] = useState<{ top: number; height: number } | null>(null);
  const [isProfileActive, setIsProfileActive] = useState(false);
  const [scrollOffset, setScrollOffset] = useState(0);
  const [isAvatarExpanded, setIsAvatarExpanded] = useState(false);
  const [currentPhotoIndex, setCurrentPhotoIndex] = useState(0);
  const isAvatarExpandedRef = useRef(false);
  isAvatarExpandedRef.current = isAvatarExpanded;
  const profileActiveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const peerAvatars = useMemo(
    () => (chat && !chat.isDeletedAccount && chat.name !== '__ORBITA_DELETED__'
      ? getProfileAvatarsList(chat.avatarUrl, chat.avatars)
      : []),
    [chat?.avatarUrl, chat?.avatars, chat?.isDeletedAccount, chat?.name]
  );
  const hasExpandableAvatar = Boolean(peerAvatars.length > 0 && chatId !== 'notes');

  useEffect(() => {
    if (!isAvatarExpanded) {
      setCurrentPhotoIndex(0);
    }
  }, [isAvatarExpanded]);

  useEffect(() => {
    if (currentPhotoIndex > 0 && currentPhotoIndex >= peerAvatars.length) {
      setCurrentPhotoIndex(Math.max(0, peerAvatars.length - 1));
    }
  }, [currentPhotoIndex, peerAvatars.length]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsDeferredMediaReady(true);
    }, 260);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    setIsAvatarExpanded(false);
    setScrollOffset(0);
    setActiveMediaTab('media');
    if (profileScrollRef.current) {
      profileScrollRef.current.scrollTop = 0;
    }
    if (capsuleTabsRef.current) {
      capsuleTabsRef.current.scrollLeft = 0;
    }
  }, [chatId]);

  const updateProfileThumb = useCallback(() => {
    const el = profileScrollRef.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    setScrollOffset(scrollTop);
    if (scrollTop > 8 && isAvatarExpandedRef.current) {
      setIsAvatarExpanded(false);
    }
    if (scrollHeight <= clientHeight + 8) {
      setProfileThumb(null);
      return;
    }
    const trackHeight = clientHeight - 12;
    const thumbHeight = Math.max(24, (clientHeight / scrollHeight) * trackHeight);
    const maxTop = trackHeight - thumbHeight;
    const scrollableDistance = scrollHeight - clientHeight;
    const ratio = scrollableDistance > 0 ? scrollTop / scrollableDistance : 0;
    setProfileThumb({ top: maxTop * ratio, height: thumbHeight });
  }, []);

  const triggerProfileActive = useCallback(() => {
    updateProfileThumb();
    const el = profileScrollRef.current;
    if (el && el.scrollHeight > el.clientHeight + 8) {
      setIsProfileActive(true);
      if (profileActiveTimerRef.current) clearTimeout(profileActiveTimerRef.current);
      profileActiveTimerRef.current = setTimeout(() => {
        setIsProfileActive(false);
      }, 1000);
    } else {
      setIsProfileActive(false);
    }
  }, [updateProfileThumb]);

  const handleProfileMouseLeave = useCallback(() => {
    if (profileActiveTimerRef.current) clearTimeout(profileActiveTimerRef.current);
    setIsProfileActive(false);
  }, []);

  useEffect(() => {
    updateProfileThumb();
  }, [updateProfileThumb]);

  useEffect(() => {
    const el = profileScrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => updateProfileThumb());
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateProfileThumb]);


  const messages = useChatStore(useShallow((s) => s.messagesByChatId[chatId] || []));
  const myNickname = useAuthStore((state) => state.nickname) || 'YOU';
  const myUserId = useAuthStore((state) => state.userId);

  useEffect(() => {
    if (!chatId || chatId === 'notes' || !chat) return;
    let cancelled = false;
    const myCode = useChatStore.getState().myCode;
    const resolved = resolveProfileId(chat, chatId);
    const peer = resolved && resolved !== myCode ? resolved : null;
    const updateFriendBanner = (url?: string | null) => {
      if (cancelled || !url) return;
      if (url !== chat.bannerUrl) {
        useChatStore.getState().updateChat(chatId, { bannerUrl: url });
      }
    };
    if (peer) {
      aivenRelayService.lookupPublicProfile(peer).then((p) => {
        if (!cancelled && p?.banner_url) updateFriendBanner(p.banner_url);
      }).catch(() => {});
    }
    if (chat.username) {
      aivenRelayService.lookupProfileByUsername(chat.username).then((p) => {
        if (!cancelled && p?.banner_url) updateFriendBanner(p.banner_url);
      }).catch(() => {});
    }
    aivenRelayService.getLatestProfileUpdate(chatId, myCode || undefined).then((u) => {
      if (cancelled || !u) return;
      const isMyOwnUpdate = Boolean(
        (myCode && u.sender_code === myCode) ||
          (myUserId && (u.user_id === myUserId || u.sender_id === myUserId))
      );
      if (!isMyOwnUpdate && u.banner_url) updateFriendBanner(u.banner_url);
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [chatId, chat?.peerCode, chat?.originalPeerCode, chat?.username, myUserId]);

  const profileId = useMemo(() => resolveProfileId(chat, chatId), [chat, chatId]);

  const formattedProfileId = useMemo(() => {
    if (!profileId) return '';
    return profileId;
  }, [profileId]);

  useEffect(() => {
    if (!chat) {
      onClose();
    }
  }, [chat, onClose]);

  const handleCopyKey = useCallback(async (customId?: string | React.MouseEvent) => {
    const idToCopy = (typeof customId === 'string' && customId) ? customId : chat?.id;
    if (!idToCopy) return;
    await writeClipboardTextSafe(idToCopy);
    const toastMessage = idToCopy.startsWith('@')
      ? t('common.username_copied', 'Имя пользователя скопировано в буфер обмена.')
      : idToCopy.includes('://') || idToCopy.includes('orBIT')
        ? t('common.link_copied_toast', 'Ссылка скопирована в буфер обмена.')
        : t('common.id_copied', 'ID аккаунта скопирован в буфер обмена.');
    useToastStore.getState().showToast(toastMessage, 'copy');
  }, [chat?.id, t]);

  useEffect(() => {
    if (!chat || chat.type !== 'private' || chatId === 'notes') return;
    const myCode = useChatStore.getState().myCode;
    const resolved = resolveProfileId(chat, chatId);
    const targetCode = resolved && resolved !== myCode ? resolved : undefined;

    let isMounted = true;
    (async () => {
      try {
        let updateNick: string | undefined = undefined;
        let updateAvatar: string | undefined = undefined;
        let updateAvatarCleared = false;
        let updateAvatars: string[] | undefined = undefined;
        let updateBanner: string | undefined = undefined;
        let updateUsername: string | undefined = undefined;
        let updateBirthday: string | undefined = undefined;
        let updateBio: string | undefined = undefined;
        let updateMusic = chat.profileMusic;
        let hasMusicResult = false;
        let bestMusicTs = -1;
        let pubNumericId: string | null | undefined = undefined;
        let pubCreatedAt: string | undefined = undefined;
        let pubByUnameUserCode: string | undefined = undefined;

        const considerMusic = (musicVal: any, updatedAt?: string | null) => {
          if (musicVal === undefined) return;
          const ts = updatedAt ? (Date.parse(updatedAt) || 0) : 0;
          if (!hasMusicResult || ts > bestMusicTs || (ts === bestMusicTs && musicVal && !updateMusic)) {
            updateMusic = musicVal || null;
            bestMusicTs = ts;
            hasMusicResult = true;
          }
        };

        const update = await aivenRelayService.getLatestProfileUpdate(chat.id, myCode || undefined);
        const myUserId = useAuthStore.getState().userId;
        const isMyOwnUpdate = Boolean(
          update &&
            ((myCode && update.sender_code === myCode) ||
              (myUserId && (update.user_id === myUserId || update.sender_id === myUserId)))
        );
        let validUpdate = update && !isMyOwnUpdate ? update : null;
        if (isMyOwnUpdate && update?.sender_code) {
          try {
            const peerUpdate = await aivenRelayService.getLatestProfileUpdate(chat.id, update.sender_code);
            if (!isMounted) return;
            const peerUpdateIsOwn = Boolean(
              peerUpdate &&
                ((myCode && peerUpdate.sender_code === myCode) ||
                  (myUserId && (peerUpdate.user_id === myUserId || peerUpdate.sender_id === myUserId)))
            );
            if (peerUpdate && !peerUpdateIsOwn) {
              validUpdate = peerUpdate;
            }
          } catch {}
        }

        if (validUpdate) {
          if (validUpdate.nickname) updateNick = validUpdate.nickname;
          if (validUpdate.avatar_url) updateAvatar = validUpdate.avatar_url;
          else if (validUpdate.avatar_url === null) updateAvatarCleared = true;
          if (Array.isArray(validUpdate.avatars)) updateAvatars = validUpdate.avatars;
          if (validUpdate.banner_url) updateBanner = validUpdate.banner_url;
          if (validUpdate.username) updateUsername = validUpdate.username;
          if (validUpdate.birthday) updateBirthday = validUpdate.birthday;
          if (validUpdate.bio) updateBio = validUpdate.bio;
          if (validUpdate.created_at) pubCreatedAt = validUpdate.created_at;
          considerMusic(validUpdate.profile_music, validUpdate.updated_at);
        }

        if (targetCode) {
          const pub = await aivenRelayService.lookupPublicProfile(targetCode);
          if (pub?.nickname && !updateNick) updateNick = pub.nickname;
          if (pub?.avatar_url && !updateAvatar) updateAvatar = pub.avatar_url;
          else if (pub && pub.avatar_url === null && !updateAvatar) updateAvatarCleared = true;
          if (Array.isArray(pub?.avatars) && !updateAvatars) updateAvatars = pub.avatars;
          if (pub?.banner_url && !updateBanner) updateBanner = pub.banner_url;
          if (pub?.username && !updateUsername) updateUsername = pub.username;
          if (pub?.birthday && !updateBirthday) updateBirthday = pub.birthday;
          if (pub?.bio && !updateBio) updateBio = pub.bio;
          if (pub?.numeric_id) pubNumericId = pub.numeric_id;
          if (pub?.created_at) pubCreatedAt = pub.created_at;
          if (pub) considerMusic(pub.profile_music, pub.updated_at);
        }

        if (chat.username) {
          const pubByUname = await aivenRelayService.lookupProfileByUsername(chat.username);
          if (pubByUname?.nickname && !updateNick) updateNick = pubByUname.nickname;
          if (pubByUname?.avatar_url && !updateAvatar) updateAvatar = pubByUname.avatar_url;
          if (pubByUname?.banner_url && !updateBanner) updateBanner = pubByUname.banner_url;
          if (pubByUname?.username && !updateUsername) updateUsername = pubByUname.username;
          if (pubByUname?.birthday && !updateBirthday) updateBirthday = pubByUname.birthday;
          if (pubByUname?.bio && !updateBio) updateBio = pubByUname.bio;
          if (pubByUname?.numeric_id && !pubNumericId) pubNumericId = pubByUname.numeric_id;
          if (pubByUname?.created_at && !pubCreatedAt) pubCreatedAt = pubByUname.created_at;
          if (pubByUname?.user_code && pubByUname.user_code !== myCode) pubByUnameUserCode = pubByUname.user_code;
          if (pubByUname) considerMusic(pubByUname.profile_music, pubByUname.updated_at);
        }

        if (!isMounted) return;

        const chatUpdates: Partial<Chat> = {};
        if (!chat.peerCode && chat.originalPeerCode) {
          chatUpdates.peerCode = chat.originalPeerCode;
        } else if (!chat.peerCode && validUpdate?.sender_code && validUpdate.sender_code !== myCode) {
          chatUpdates.peerCode = validUpdate.sender_code;
          chatUpdates.originalPeerCode = validUpdate.sender_code;
        } else if (!chat.peerCode && pubByUnameUserCode) {
          chatUpdates.peerCode = pubByUnameUserCode;
          chatUpdates.originalPeerCode = pubByUnameUserCode;
        }
        if (validUpdate?.numeric_id && validUpdate.numeric_id !== chat.numericId) {
          chatUpdates.numericId = validUpdate.numeric_id;
        }
        if (pubNumericId && pubNumericId !== chat.numericId) {
          chatUpdates.numericId = pubNumericId;
        }
        if (pubCreatedAt && pubCreatedAt !== chat.registeredAt) {
          chatUpdates.registeredAt = pubCreatedAt;
        }
        if (updateNick && updateNick !== chat.name) {
          chatUpdates.name = updateNick;
        }
        if (updateAvatar && updateAvatar !== chat.avatarUrl) {
          chatUpdates.avatarUrl = updateAvatar;
        } else if (updateAvatarCleared && !updateAvatar && chat.avatarUrl) {
          (chatUpdates as any).avatarUrl = null;
        }
        if (updateAvatars && JSON.stringify(updateAvatars) !== JSON.stringify(chat.avatars || [])) {
          chatUpdates.avatars = updateAvatars;
        }
        if (updateUsername && updateUsername !== chat.username) {
          chatUpdates.username = updateUsername;
        }
        if (updateBirthday && updateBirthday !== chat.birthday) {
          chatUpdates.birthday = updateBirthday;
        }
        if (updateBio && updateBio !== chat.description) {
          chatUpdates.description = updateBio;
        }
        if (updateBanner && updateBanner !== chat.bannerUrl) {
          chatUpdates.bannerUrl = updateBanner;
        }
        if (hasMusicResult && JSON.stringify(updateMusic || null) !== JSON.stringify(chat.profileMusic || null)) {
          chatUpdates.profileMusic = updateMusic || null;
        }
        if (Object.keys(chatUpdates).length > 0) {
          updateChat(chat.id, chatUpdates);
        }
      } catch {}
    })();

    return () => {
      isMounted = false;
    };
  }, [chat?.id, chat?.type, chat?.peerCode, chat?.originalPeerCode, chat?.username, updateChat]);

  const innerContentRef = useRef<HTMLDivElement>(null);
  const [targetHeight, setTargetHeight] = useState<number | null>(null);

  useEffect(() => {
    if (isDocked || isMobileView) {
      setTargetHeight(null);
      return;
    }

    const measure = () => {
      if (innerContentRef.current) {
        const measured = innerContentRef.current.offsetHeight || innerContentRef.current.scrollHeight;
        if (measured > 0) {
          setTargetHeight(measured + 52);
        }
      }
    };

    const rafId = requestAnimationFrame(measure);
    const timer = setTimeout(measure, 30);

    let ro: ResizeObserver | null = null;
    if (innerContentRef.current) {
      ro = new ResizeObserver(measure);
      ro.observe(innerContentRef.current);
    }

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timer);
      ro?.disconnect();
    };
  }, [isMobileView, chat?.id, activeMediaTab]);

  const mediaGroups = useMemo(() => {
    return computeMediaGroups(chat, messages, i18n.language);
  }, [chat, messages, i18n.language]);

  const combinedMediaItems = useMemo(() => {
    return [...(mediaGroups?.photos?.gridItems || []), ...(mediaGroups?.videos?.gridItems || [])].sort((a, b) => b.time - a.time);
  }, [mediaGroups]);

  const gifGridItems = useMemo(() => {
    return [...(mediaGroups?.gif?.gridItems || [])].sort((a, b) => b.time - a.time);
  }, [mediaGroups]);

  const mediaTabs = useMemo(() => {
    const tabs: { id: ProfileMediaCapsuleTab; label: string; count: number }[] = [];
    if (combinedMediaItems.length > 0) {
      tabs.push({ id: 'media', label: t('profile.media', 'Медиа'), count: combinedMediaItems.length });
    }
    if ((mediaGroups?.files?.count || 0) > 0) {
      tabs.push({ id: 'files', label: t('profile.files', 'Файлы'), count: mediaGroups.files.count });
    }
    if ((mediaGroups?.links?.count || 0) > 0) {
      tabs.push({ id: 'links', label: t('profile.links', 'Ссылки'), count: mediaGroups.links.count });
    }
    if ((mediaGroups?.audio?.count || 0) > 0) {
      tabs.push({ id: 'audio', label: t('profile.music', 'Музыка'), count: mediaGroups.audio.count });
    }
    if ((mediaGroups?.gif?.count || 0) > 0) {
      tabs.push({ id: 'gif', label: t('profile.gif', 'GIF'), count: mediaGroups.gif.count });
    }
    if ((mediaGroups?.voice?.count || 0) > 0) {
      tabs.push({ id: 'voice', label: t('profile.voice_short', 'Голосовые'), count: mediaGroups.voice.count });
    }
    return tabs;
  }, [combinedMediaItems.length, mediaGroups, t]);

  useEffect(() => {
    if (mediaTabs.length > 0 && !mediaTabs.some((tab) => tab.id === activeMediaTab)) {
      setActiveMediaTab(mediaTabs[0].id);
    }
  }, [mediaTabs, activeMediaTab]);

  const handleSoundClick = useCallback(() => {
    toggleChatMuted(chatId);
  }, [chatId, toggleChatMuted]);

  const openViewerItems = useCallback((items: MediaViewerItem[], initialIndex: number, originEl?: HTMLElement | null) => {
    if (
      useChatStore.getState().openMediaInSeparateWindow &&
      tryOpenInSeparateMediaWindow({
        items,
        initialIndex,
        sharedSecret: chat?.sharedSecret,
        chatId: chat?.id,
        usersById: useChatStore.getState().usersById,
        myUserId: useAuthStore.getState().userId || undefined,
        myNickname: useAuthStore.getState().nickname || undefined,
      })
    ) {
      return;
    }
    const activeItem = items[initialIndex];
    const originRect = captureOriginRect(originEl, activeItem?.id);
    setViewerState({
      isOpen: true,
      items,
      initialIndex,
      originRect,
    });
  }, [chat]);

  const handleMediaClick = useCallback((clickedItem: MediaGridItem, itemsList: MediaGridItem[]) => {
    const usersById = useChatStore.getState().usersById || {};
    const viewerItems: MediaViewerItem[] = itemsList.map((it, idx) => {
      const effectiveSecret = it.key || chat?.sharedSecret;
      const directUrl = getOrbitaMediaUrl(it.url, effectiveSecret, chat?.id, it.messageId, it.name) || undefined;
      const targetMsg = messages?.find((m) => m.id === it.messageId);
      const isOut = targetMsg ? Boolean(targetMsg.isOutgoing || (targetMsg as any).isOwn || (targetMsg as any).outgoing) : false;
      const senderId = it.senderId || targetMsg?.senderId || (isOut ? myUserId : undefined);
      const actualSender = (senderId ? (senderId === myUserId ? myNickname : usersById[senderId]?.nickname) : undefined) || it.sender;
      return {
        id: it.id || String(idx),
        url: it.url,
        directUrl,
        chatId: chat?.id,
        type: it.type,
        name: it.name,
        sender: actualSender,
        senderId,
        isOwn: isOut,
        time: it.time,
        messageId: it.messageId,
        duration: it.duration,
        caption: it.text,
        key: it.key,
        sharedSecret: effectiveSecret,
      };
    });
    const index = viewerItems.findIndex((it) => it.id === clickedItem.id || it.url === clickedItem.url);
    openViewerItems(viewerItems, index !== -1 ? index : 0);
  }, [chat, messages, myUserId, myNickname, openViewerItems]);

  if (!chat) {
    return null;
  }

  const isDeletedPeer = Boolean(chat.isDeletedAccount || chat.name === '__ORBITA_DELETED__');

  const statusText = (chatId === 'notes' || chat.type === 'bot')
    ? ''
    : chat.type === 'group'
      ? (() => {
          const total = chat.memberCount || chat.members?.length || 1;
          const onlineCount = (chat.members || []).filter((m) => m.isOnline).length;
          return onlineCount > 0
            ? t('group.membersOnlineHeader', { total, online: onlineCount, defaultValue: `${total} участников, ${onlineCount} в сети` })
            : t('group.membersCountHeader', { total, defaultValue: `${total} участников` });
        })()
    : isDeletedPeer
      ? t('profile.deleted_last_seen', 'был(а) очень давно')
      : chat.online
        ? t('userStatus.online')
        : formatLastSeen(chat.lastSeen, t);

  const openAvatarLightbox = (originEl?: HTMLElement | null) => {
    const photos = peerAvatars;
    if (photos.length === 0) return;
    const isNotes = chatId === 'notes';
    const avatarSenderId = isNotes ? myUserId : (chat.peerCode || (chat.id && /^\d{8}$/.test(chat.id) ? chat.id : undefined));
    const usersById = useChatStore.getState().usersById || {};
    const actualSender = (avatarSenderId ? (avatarSenderId === myUserId ? myNickname : usersById[avatarSenderId]?.nickname) : undefined) || chat.name;
    const avatarItems = photos.map((url, idx) => {
      const avatarThumb = optimizeAvatarUrl(url, 128) || url;
      const avatarBlur = optimizeAvatarUrl(url, 64) || url;
      return {
        id: `avatar_${chat.id || ''}_${idx}_${url}`,
        url,
        directUrl: url,
        type: (isVideoAvatarUrl(url) ? 'video' : 'photo') as 'video' | 'photo',
        width: 600,
        height: 600,
        name: isVideoAvatarUrl(url) ? `${chat.name || 'Avatar'}.mp4` : `${chat.name || 'Avatar'}.jpg`,
        sender: actualSender,
        senderId: avatarSenderId,
        time: Date.now(),
        preview: avatarThumb,
        thumbnail: avatarThumb,
        blurPreview: avatarBlur,
        isAvatar: true,
      };
    });
    const safeStartIdx = Math.min(Math.max(0, currentPhotoIndex), avatarItems.length - 1);
    openViewerItems(avatarItems, safeStartIdx, originEl);
  };

  const renderMainContent = () => (
    <div
      style={{
        padding: isAvatarExpanded ? '0 0 24px' : '12px 0 24px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        position: 'relative',
        boxSizing: 'border-box',
        width: '100%',
        flexShrink: 0,
        transition: 'padding-top 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      <div
        style={{
          position: 'relative',
          width: isAvatarExpanded ? '100%' : '104px',
          height: isAvatarExpanded ? (isDocked ? '380px' : '360px') : '104px',
          marginBottom: isAvatarExpanded ? '14px' : '12px',
          borderRadius: isAvatarExpanded ? '0px' : '50%',
          overflow: 'hidden',
          flexShrink: 0,
          cursor: chat.avatarUrl ? 'pointer' : 'default',
          backgroundColor: 'var(--surface-container-strong, #2a2b30)',
          transition: 'width 0.28s cubic-bezier(0.22, 1, 0.36, 1), height 0.28s cubic-bezier(0.22, 1, 0.36, 1), border-radius 0.28s cubic-bezier(0.22, 1, 0.36, 1), margin 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
          zIndex: 10,
        }}
        onClick={(e) => {
          if (!hasExpandableAvatar) return;
          if (!isAvatarExpanded) {
            setIsAvatarExpanded(true);
          } else {
            openAvatarLightbox(e.currentTarget);
          }
        }}
      >
        {chatId === 'notes' ? (
          <NotesAvatar className="w-full h-full" style={{ width: '100%', height: '100%', borderRadius: 0 }} />
        ) : isAvatarExpanded && peerAvatars.length > 0 ? (
          <ProfilePhotoGallery
            photos={peerAvatars}
            currentIndex={currentPhotoIndex}
            onChangeIndex={setCurrentPhotoIndex}
            alt={chat.name}
          />
        ) : (
          <Avatar
            src={isDeletedPeer ? undefined : (chat.id === 'system_support' ? (chat.avatarUrl || SUPPORT_AVATAR_URL) : chat.avatarUrl)}
            alt={isDeletedPeer ? t('profile.deleted_account', 'Удаленный аккаунт') : chat.name}
            size={0}
            className="w-full h-full"
            style={{ width: '100%', height: '100%', borderRadius: 0, fontSize: isAvatarExpanded ? '72px' : '38px' }}
          />
        )}

        {isAvatarExpanded && (
          <>
            <div
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                height: statusText ? '122px' : '100px',
                background: 'linear-gradient(to top, rgba(0, 0, 0, 0.94) 0%, rgba(0, 0, 0, 0.78) 38%, rgba(0, 0, 0, 0.42) 70%, rgba(0, 0, 0, 0) 100%)',
                pointerEvents: 'none',
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: '16px',
                right: '16px',
                bottom: '12px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                pointerEvents: 'none',
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', maxWidth: '100%', pointerEvents: 'auto' }}>
                <span
                  className="truncate select-text cursor-text"
                  onClick={(e) => {
                    if (window.getSelection()?.toString()?.trim()) {
                      e.stopPropagation();
                    }
                  }}
                  style={{
                    fontSize: '20px',
                    fontWeight: 700,
                    color: '#ffffff',
                    lineHeight: 1.25,
                    textShadow: '0 1px 4px rgba(0,0,0,0.45)',
                  }}
                >
                  {chatId === 'notes'
                    ? t('connectModal.notes')
                    : isScreenshotMaskActive
                    ? maskChatTitle(chat.type, t)
                    : isDeletedPeer
                    ? t('profile.deleted_account', 'Удаленный аккаунт')
                    : chat.name}
                </span>
                {!isDeletedPeer && (chat.isOfficial || chat.id === 'system_support') && (
                  <VerifiedBadge size={18} className="flex-shrink-0" />
                )}
                {!isScreenshotMaskActive && !isDeletedPeer && (
                  <DeveloperBadge
                    userId={chat.peerCode || (chat.name && /^\d{8}$/.test(chat.name.trim()) ? chat.name.trim() : undefined) || (chatId !== 'notes' ? chatId : undefined)}
                    nickname={chat.name}
                    size={28}
                    onClick={triggerDevToast}
                  />
                )}
              </div>
              {statusText && (
                <span
                  className="truncate"
                  style={{
                    fontSize: '13px',
                    color: 'rgba(255, 255, 255, 0.85)',
                    fontWeight: 400,
                    lineHeight: 1.25,
                    marginTop: '2px',
                    textShadow: '0 1px 4px rgba(0,0,0,0.45)',
                  }}
                >
                  {statusText}
                </span>
              )}
            </div>
          </>
        )}

        {!isAvatarExpanded && !isDeletedPeer && chat.type === 'private' && chatId !== 'notes' && chat.id !== 'system_support' && (
          <OnlineIndicator
            online={chat.online}
            showOffline={false}
            size="lg"
            ringColor="#212121"
            ariaLabel={t('userStatus.online', 'В сети')}
          />
        )}
      </div>

      {!isAvatarExpanded && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 20px',
            marginBottom: '16px',
            width: '100%',
            boxSizing: 'border-box',
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', maxWidth: '100%' }}>
            <span
              className="truncate select-text cursor-text"
              style={{
                fontSize: '20px',
                fontWeight: 700,
                color: 'var(--text-main)',
                lineHeight: 1.25,
              }}
            >
              {chatId === 'notes'
                ? t('connectModal.notes')
                : isScreenshotMaskActive
                ? maskChatTitle(chat.type, t)
                : isDeletedPeer
                ? t('profile.deleted_account', 'Удаленный аккаунт')
                : chat.name}
            </span>
            {!isDeletedPeer && (chat.isOfficial || chat.id === 'system_support') && (
              <VerifiedBadge size={18} className="flex-shrink-0" />
            )}
            {!isScreenshotMaskActive && !isDeletedPeer && (
              <DeveloperBadge
                userId={chat.peerCode || (chat.name && /^\d{8}$/.test(chat.name.trim()) ? chat.name.trim() : undefined) || (chatId !== 'notes' ? chatId : undefined)}
                nickname={chat.name}
                size={30}
                onClick={triggerDevToast}
              />
            )}
          </div>
          {statusText && (
            <span
              className="truncate"
              style={{
                fontSize: '13px',
                color: (!isDeletedPeer && chatId !== 'notes' && chat.online) ? 'var(--accent-color)' : 'var(--text-dim)',
                fontWeight: (!isDeletedPeer && chatId !== 'notes' && chat.online) ? 600 : 400,
                lineHeight: 1.25,
                marginTop: '3px',
              }}
            >
              {statusText}
            </span>
          )}
        </div>
      )}

      {chat.type === 'group' ? (
        <GroupInfoPanel
          chat={chat}
          onStartCall={(callType = 'audio') => {
            const nick = useAuthStore.getState().nickname || 'User';
            useCallStore.getState().startCall(chat.id, callType, nick);
          }}
          onCloseProfile={onClose}
        />
      ) : (
        <>
          {!isDeletedPeer && chat.type === 'private' && chat.profileMusic && (
            <ProfileMusicBar
              music={chat.profileMusic}
              chatId={chat.id}
              ownerName={chat.name}
              variant="screen"
            />
          )}

          <ProfileInfoCard
            chat={chat}
            profileId={profileId}
            formattedProfileId={formattedProfileId}
            onCopyKey={(text) => handleCopyKey(text)}
            notificationsMuted={Boolean(chat.muted)}
            onToggleNotifications={chatId !== 'notes' ? handleSoundClick : undefined}
            i18nLang={i18n.language}
          />
        </>
      )}

      {mediaTabs.length > 0 && (
        <div
          style={{
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            boxSizing: 'border-box',
          }}
        >
          <div
            ref={capsuleTabsRef}
            className="tg-profile-capsule-tabs"
            {...capsuleScrollHandlers}
            style={{
              backgroundColor: 'var(--surface-container-soft, rgba(0, 0, 0, 0.22))',
              width: 'calc(100% - 20px)',
              margin: '0 10px 10px 10px',
              padding: '4px',
              borderRadius: '9999px',
              display: 'flex',
              alignItems: 'center',
              gap: '2px',
              overflowX: 'auto',
              touchAction: 'pan-x',
              boxSizing: 'border-box',
            }}
          >
            {mediaTabs.map((tab) => {
              const isActive = activeMediaTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveMediaTab(tab.id)}
                  aria-label={tab.label}
                  className={`tg-profile-capsule-btn${isActive ? ' is-active' : ''}`}
                  style={{
                    padding: '7px 14px',
                    borderRadius: '9999px',
                    backgroundColor: isActive ? 'color-mix(in srgb, var(--accent-color, #8774e1) 18%, transparent)' : 'transparent',
                    border: 'none',
                    color: isActive ? 'var(--accent-color, #9b7dd4)' : 'var(--text-dim, #9ca3af)',
                    fontSize: '13.5px',
                    fontWeight: isActive ? 600 : 500,
                    lineHeight: 1.25,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    cursor: 'pointer',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {(activeMediaTab === 'media' || activeMediaTab === 'gif') && (() => {
            const gridItems = activeMediaTab === 'gif' ? gifGridItems : combinedMediaItems;
            if (gridItems.length === 0) return null;
            const visibleGridItems = isDeferredMediaReady ? gridItems : gridItems.slice(0, 9);
            return (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: '3px',
                  width: '100%',
                  padding: '0 10px',
                  boxSizing: 'border-box',
                }}
              >
                {visibleGridItems.map((item) => (
                  <ProfileMediaGridTile
                    key={item.id}
                    item={item}
                    sharedSecret={chat.sharedSecret || ''}
                    type={activeMediaTab === 'gif' ? 'gif' : (item.type === 'videos' ? 'videos' : 'photos')}
                    chatId={chat.id}
                    isViewerOpen={viewerState.isOpen}
                    onMediaClick={(clicked) => handleMediaClick(clicked, gridItems)}
                  />
                ))}
              </div>
            );
          })()}

          {(activeMediaTab === 'files' || activeMediaTab === 'audio' || activeMediaTab === 'voice' || activeMediaTab === 'links') && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                width: 'calc(100% - 20px)',
                margin: '0 10px',
                borderRadius: '18px',
                overflow: 'hidden',
                backgroundColor: 'var(--surface-container-soft, rgba(0, 0, 0, 0.22))',
                boxSizing: 'border-box',
              }}
            >
              {(isDeferredMediaReady
                ? [...mediaGroups[activeMediaTab].messages].sort((a, b) => b.time - a.time)
                : [...mediaGroups[activeMediaTab].messages].sort((a, b) => b.time - a.time).slice(0, 8)
              ).map((msg) => {
                  if (activeMediaTab === 'files') {
                    return <ProfileFileListItem key={msg.id} msg={msg} sharedSecret={chat.sharedSecret || ''} i18nLang={i18n.language} chatId={chat.id} />;
                  }
                  if (activeMediaTab === 'audio') {
                    return <ProfileAudioListItem key={msg.id} msg={msg} sharedSecret={chat.sharedSecret || ''} i18nLang={i18n.language} chatId={chat.id} />;
                  }
                  if (activeMediaTab === 'voice') {
                    return <ProfileVoiceListItem key={msg.id} msg={msg} sharedSecret={chat.sharedSecret || ''} i18nLang={i18n.language} chatId={chat.id} />;
                  }
                  return <ProfileLinkListItem key={msg.id} msg={msg} onLinkClick={onLinkClick} />;
                })}
            </div>
          )}
        </div>
      )}
    </div>
  );



  const profileCardStyle: React.CSSProperties = {
    position: 'relative',
    width: '100%',
    height: isDocked ? '100%' : (isMobileView ? '100%' : undefined),
    maxWidth: isDocked || isMobileView ? '100%' : '420px',
    maxHeight: isDocked || isMobileView ? '100%' : 'min(85vh, 750px)',
    display: 'flex',
    flexDirection: 'column',
    margin: isDocked || isMobileView ? '0' : '0 16px',
    marginTop: 0,
    backgroundColor: isDocked || isMobileView ? 'var(--bg-secondary, #212121)' : 'var(--settings-surface, #232428)',
    borderRadius: isDocked || isMobileView ? 0 : 18,
    boxShadow: isDocked || isMobileView ? 'none' : '0 20px 60px rgba(0,0,0,0.5)',
    color: 'var(--text-main, #fff)',
    overflow: 'hidden',
    border: 'none',
    outline: 'none',
  };

  const profileCardInner = (
    <>
            <div
              style={{
                width: '100%',
                height: 52,
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 12px',
                zIndex: 30,
                backgroundColor: isDocked || isMobileView ? 'var(--bg-secondary, #212121)' : 'var(--settings-surface, #232428)',
                borderBottom: 'none',
                boxSizing: 'border-box',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  minWidth: 0,
                  flex: 1,
                }}
              >
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={isMobileView ? t('common.back', 'Назад') : t('common.close', 'Закрыть')}
                  className="tg-btn-icon"
                  style={{
                    color: isMobileView ? 'var(--text-main)' : 'var(--text-dim)',
                    width: '34px',
                    height: '34px',
                    padding: 0,
                    flexShrink: 0,
                  }}
                >
                  {isMobileView ? (
                    <ArrowLeft size={21} />
                  ) : (
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="22" height="22">
                      <path fill="currentColor" d="M6.225 4.811a1 1 0 0 0-1.414 1.414L10.586 12L4.81 17.775a1 1 0 1 0 1.414 1.414L12 13.414l5.775 5.775a1 1 0 0 0 1.414-1.414L13.414 12l5.775-5.775a1 1 0 0 0-1.414-1.414L12 10.586z" />
                    </svg>
                  )}
                </button>
                <span
                  className="truncate"
                  style={{
                    fontSize: '18px',
                    fontWeight: 600,
                    color: 'var(--text-main)',
                    lineHeight: 1.2,
                  }}
                >
                  {(!isAvatarExpanded && scrollOffset > 140)
                    ? (chatId === 'notes' ? t('connectModal.notes') : chat.name)
                    : t('profile.info', 'Информация')}
                </span>
              </div>
            </div>

          <div
            style={{
              position: 'relative',
              width: '100%',
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
              flex: 1,
              overflow: 'hidden',
            }}
            onMouseMove={triggerProfileActive}
            onMouseEnter={triggerProfileActive}
            onMouseLeave={handleProfileMouseLeave}
          >
            <div
              ref={profileScrollRef}
              onScroll={triggerProfileActive}
              style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                minHeight: 0,
                flex: 1,
                overflowY: 'auto',
                overflowX: 'hidden',
              }}
              className="chat-list-scrollbar"
            >
              <div
                ref={innerContentRef}
                style={{
                  width: '100%',
                  height: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  minHeight: 0,
                  flex: 'none',
                }}
              >
                {renderMainContent()}
              </div>
            </div>

            {profileThumb && (
              <>
                <div
                  className="overlay-scroll-track"
                  onMouseDown={(e) => handleScrollbarTrackMouseDown(e, profileScrollRef.current)}
                  style={{
                    top: '6px',
                    bottom: '6px',
                    opacity: isProfileActive ? 1 : 0,
                  }}
                />
                <div
                  className="overlay-scroll-thumb"
                  onMouseDown={(e) => handleScrollbarThumbMouseDown(e, profileScrollRef.current)}
                  style={{
                    top: profileThumb.top + 6,
                    height: profileThumb.height,
                    opacity: isProfileActive ? 1 : 0,
                  }}
                />
              </>
            )}
          </div>

          <DeveloperToast isOpen={devToastOpen} nickname={chat?.name} />
    </>
  );

  const profileCardContent = isDocked ? (
    <div onClick={(e) => e.stopPropagation()} style={profileCardStyle}>
      {profileCardInner}
    </div>
  ) : isMobileView ? (
    <motion.div
      onClick={(e) => e.stopPropagation()}
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      style={profileCardStyle}
    >
      {profileCardInner}
    </motion.div>
  ) : (
    <motion.div
      onClick={(e) => e.stopPropagation()}
      initial={{
        opacity: 1,
        scale: 1,
        height: typeof window !== 'undefined' ? Math.min(window.innerHeight * 0.85, 750) : 750,
      }}
      animate={{
        opacity: 1,
        scale: 1,
        height: targetHeight !== null
          ? Math.min(targetHeight, typeof window !== 'undefined' ? Math.min(window.innerHeight * 0.85, 750) : 750)
          : (typeof window !== 'undefined' ? Math.min(window.innerHeight * 0.85, 750) : 750),
      }}
      transition={{
        height: { duration: 0.25, ease: [0.16, 1, 0.3, 1] },
        opacity: { duration: 0 },
        scale: { duration: 0 },
      }}
      style={profileCardStyle}
    >
      {profileCardInner}
    </motion.div>
  );

  return (
    <>
      {isDocked ? (
        profileCardContent
      ) : isMobileView ? (
        <div
          style={{
            position: 'fixed',
            top: 28,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 200,
            display: 'flex',
            backgroundColor: 'var(--bg-secondary, #212121)',
            overflow: 'hidden',
          }}
        >
          {profileCardContent}
        </div>
      ) : (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 200,
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            backgroundColor: 'rgba(0, 0, 0, 0.55)',
            backdropFilter: 'none',
            WebkitBackdropFilter: 'none',
            border: 'none',
            padding: 'min(7.5vh, 64px) 16px 16px',
          }}
          onClick={onClose}
        >
          {profileCardContent}
        </div>
      )}


      {viewerState.isOpen && (
        <TelegramMediaViewer
          key={`${viewerState.items[0]?.url || viewerState.items[0]?.id || ''}_${chat.id || ''}_${viewerState.initialIndex || 0}`}
          isOpen={viewerState.isOpen}
          items={viewerState.items}
          initialIndex={viewerState.initialIndex}
          sharedSecret={chat.sharedSecret}
          showCarouselAlways={true}
          originRect={viewerState.originRect}
          onClose={() => setViewerState({ isOpen: false, items: [], initialIndex: 0, originRect: null })}
        />
      )}
    </>
  );
});