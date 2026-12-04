import React, { useState, useCallback, useRef, useEffect, memo, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, Pencil, Star, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../store/useAuthStore';
import { useShallow } from 'zustand/react/shallow';
import { useChatStore } from '../../store/useChatStore';
import { Avatar, optimizeAvatarUrl } from '../common/Avatar';
import { DeveloperBadge, DeveloperToast } from '../ui/DeveloperBadge';
import { useToastStore } from '../../store/useToastStore';
import { hasActiveSelection, triggerCopyMarkerFlash, writeClipboardTextSafe } from '../../utils/clipboardToast';
import { NicknameEditModal } from '../settings/ProfileEditModals';
import { EmojiAvatarModal } from '../settings/EmojiAvatarModal';
import { AvatarCropperModal } from '../settings/AvatarCropperModal';
import { TelegramMediaViewer } from './TelegramMediaViewer';
import { type MediaOriginRect, captureOriginRect, tryOpenInSeparateMediaWindow } from './media-viewer/types';
import { QrCodeView } from './QrCodeView';
import { handleScrollbarThumbMouseDown, handleScrollbarTrackMouseDown } from '../../utils/scrollbarDrag';
import { mediaManager } from '../../services/mediaManager';
import { aivenRelayService } from '../../services/aivenRelayService';
import { formatBirthday } from '../../utils/birthday';
import { formatLastSeen } from '../../utils/messageUtils';
import { useConnectionStore } from '../../store/useConnectionStore';
import { isStaticImageDataUrl, isStaticImageFile, MAX_AVATAR_BANNER_SIZE, isAnimatedMedia, SUPPORTED_MEDIA_EXTENSIONS, isVideoAvatarUrl, compressAvatarDataUrl, buildMediaPublicId } from '../../utils/staticImageValidation';
import { pickAndAddTrackToMyProfile, removeTrackFromMyProfilePlaylist, setPrimaryTrackInMyProfilePlaylist } from '../../utils/profileMusic';
import { broadcastProfileUpdate } from '../settings/broadcastProfileUpdate';
import { ProfileMusicBar } from '../profile/ProfileMusicBar';
import { ProfilePhotoGallery } from '../profile/ProfilePhotoGallery';
import { DeleteProfilePhotoModal } from '../profile/DeleteProfilePhotoModal';
import { addMyProfileAvatar, getProfileAvatarsList, removeMyProfileAvatar, setPrimaryMyProfileAvatar } from '../../utils/profileAvatars';
import { maskPersonName } from '../../utils/screenshotMask';

const sendProfileUpdate = broadcastProfileUpdate;

const QrCodeMiniIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = 'currentColor' }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width={size} height={size}>
    <path fill={color} d="M5 11h4c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v4c0 1.1.9 2 2 2m0-6h4v4H5zm0 16h4c1.1 0 2-.9 2-2v-4c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v4c0 1.1.9 2 2 2m0-6h4v4H5zm8-10v4c0 1.1.9 2 2 2h4c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-4c-1.1 0-2 .9-2 2m6 4h-4V5h4zm2 11.5v-1c0-.28-.22-.5-.5-.5h-1c-.28 0-.5.22-.5.5v1c0 .28.22.5.5.5h1c.28 0 .5-.22.5-.5m-8-7v1c0 .28.22.5.5.5h1c.28 0 .5-.22.5-.5v-1c0-.28-.22-.5-.5-.5h-1c-.28 0-.5.22-.5.5m3.5 1.5h-1c-.28 0-.5.22-.5.5v1c0 .28.22.5.5.5h1c.28 0 .5-.22.5-.5v-1c0-.28-.22-.5-.5-.5M13 17.5v1c0 .28.22.5.5.5h1c.28 0 .5-.22.5-.5v-1c0-.28-.22-.5-.5-.5h-1c-.28 0-.5.22-.5.5m2.5 3.5h1c.28 0 .5-.22.5-.5v-1c0-.28-.22-.5-.5-.5h-1c-.28 0-.5.22-.5.5v1c0 .28.22.5.5.5m2-2h1c.28 0 .5-.22.5-.5v-1c0-.28-.22-.5-.5-.5h-1c-.28 0-.5.22-.5.5v1c0 .28.22.5.5.5m1-6h-1c-.28 0-.5.22-.5.5v1c0 .28.22.5.5.5h1c.28 0 .5-.22.5-.5v-1c0-.28-.22-.5-.5-.5m1 4h1c.28 0 .5-.22.5-.5v-1c0-.28-.22-.5-.5-.5h-1c-.28 0-.5.22-.5.5v1c0 .28.22.5.5.5" />
  </svg>
);

interface MyProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  isMobileView?: boolean;
}

export const MyProfileModal: React.FC<MyProfileModalProps> = memo(({ isOpen, onClose, isMobileView = false }) => {
  const { t, i18n } = useTranslation();
  const isServerConnected = useConnectionStore((s) => s.isServerConnected);
  const lastConnectedAt = useConnectionStore((s) => s.lastConnectedAt);
  const { nickname, avatarUrl, avatars, username, bio, birthday, profileMusic, userId, setNickname } = useAuthStore(useShallow((s) => ({
    nickname: s.nickname,
    avatarUrl: s.avatarUrl,
    avatars: s.avatars,
    bannerUrl: s.bannerUrl,
    username: s.username,
    bio: s.bio,
    birthday: s.birthday,
    profileMusic: s.profileMusic,
    userId: s.userId,
    setNickname: s.setNickname,
  })));
  const myAvatars = useMemo(() => getProfileAvatarsList(avatarUrl, avatars), [avatarUrl, avatars]);
  const [currentAvatarIndex, setCurrentAvatarIndex] = useState(0);
  const [deletePhotoModalOpen, setDeletePhotoModalOpen] = useState(false);
  const [isAvatarExpanded, setIsAvatarExpanded] = useState(false);

  useEffect(() => {
    if (currentAvatarIndex >= myAvatars.length) {
      setCurrentAvatarIndex(Math.max(0, myAvatars.length - 1));
    }
  }, [currentAvatarIndex, myAvatars.length]);

  useEffect(() => {
    if (!isOpen) {
      setIsAvatarExpanded(false);
      setCurrentAvatarIndex(0);
    }
  }, [isOpen]);
  const [isMusicUploading, setIsMusicUploading] = useState(false);
  const myCode = useChatStore((s) => s.myCode);
  const isScreenshotMaskActive = useChatStore((s) => s.isScreenshotMaskActive);
  const [devToastOpen, setDevToastOpen] = useState(false);
  const [nicknameEditOpen, setNicknameEditOpen] = useState(false);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [emojiModalOpen, setEmojiModalOpen] = useState(false);
  const [cropperModalOpen, setCropperModalOpen] = useState(false);
  const [cropperImageSrc, setCropperImageSrc] = useState<string | null>(null);
  const [isAvatarViewerOpen, setIsAvatarViewerOpen] = useState(false);
  const [avatarOriginRect, setAvatarOriginRect] = useState<MediaOriginRect | null>(null);
  const [activeSection, setActiveSection] = useState<'main' | 'qrCode'>('main');
  const cameraBtnRef = useRef<HTMLButtonElement>(null);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });
  const innerContentRef = useRef<HTMLDivElement>(null);
  const [targetHeight, setTargetHeight] = useState<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const targetCode = myCode || userId;
    if (!targetCode) return;

    let cancelled = false;
    (async () => {
      try {
        const [pubRes, updRes] = await Promise.allSettled([
          aivenRelayService.lookupPublicProfile(targetCode),
          aivenRelayService.getLatestProfileUpdate(targetCode),
        ]);
        if (cancelled) return;

        const pub = pubRes.status === 'fulfilled' ? pubRes.value : null;
        const upd = updRes.status === 'fulfilled' ? updRes.value : null;
        const serverUsername = upd?.username || pub?.username || null;
        const serverBirthday = upd?.birthday || pub?.birthday || null;
        const serverBio = upd?.bio || pub?.bio || null;
        const serverBanner = upd?.banner_url || pub?.banner_url || null;
        const serverAvatar = upd?.avatar_url || pub?.avatar_url || null;
        const serverNickname = upd?.nickname || pub?.nickname || null;
        const serverMusic = upd?.profile_music || pub?.profile_music || null;

        const authState = useAuthStore.getState();
        if (!authState.username && serverUsername) authState.setUsername(serverUsername);
        if (!authState.birthday && serverBirthday) authState.setBirthday(serverBirthday);
        if (!authState.bio && serverBio) authState.setBio(serverBio);
        if (!authState.bannerUrl && serverBanner) authState.setBannerUrl(serverBanner);
        if (!authState.avatarUrl && serverAvatar) authState.setAvatarUrl(serverAvatar);
        if (!authState.nickname && serverNickname) authState.setNickname(serverNickname);
        if (!authState.profileMusic && serverMusic) authState.setProfileMusic(serverMusic);

        if (myCode && myCode !== authState.userId && (serverUsername || serverBirthday || serverBio || serverBanner || serverAvatar || serverNickname)) {
          useChatStore.getState().setUserProfile(myCode, {
            nickname: authState.nickname || serverNickname || undefined,
            avatarUrl: authState.avatarUrl || serverAvatar || undefined,
            bannerUrl: authState.bannerUrl || serverBanner || undefined,
            username: authState.username || serverUsername || undefined,
            bio: authState.bio || serverBio || undefined,
            birthday: authState.birthday || serverBirthday || undefined,
          });
        }
      } catch {}
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, myCode, userId]);

  useEffect(() => {
    if (!isOpen) {
      setTargetHeight(null);
      setAvatarMenuOpen(false);
      setActiveSection('main');
      return;
    }
    if (isMobileView) return;

    const measure = () => {
      if (innerContentRef.current) {
        const measured = innerContentRef.current.offsetHeight || innerContentRef.current.scrollHeight;
        if (measured > 0) {
          const headerH = activeSection === 'qrCode' ? 56 : 0;
          const nextH = measured + headerH;
          setTargetHeight((prev) => (prev !== null && Math.abs(prev - nextH) < 2 ? prev : nextH));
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
  }, [isOpen, isMobileView, activeSection]);

  const modalScrollRef = useRef<HTMLDivElement>(null);
  const [modalThumb, setModalThumb] = useState<{ top: number; height: number } | null>(null);
  const [isModalActive, setIsModalActive] = useState(false);
  const modalActiveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const updateModalThumb = useCallback(() => {
    const el = modalScrollRef.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    if (scrollHeight <= clientHeight + 8) {
      setModalThumb(null);
      return;
    }
    const trackHeight = clientHeight - 12;
    const thumbHeight = Math.max(24, (clientHeight / scrollHeight) * trackHeight);
    const maxTop = trackHeight - thumbHeight;
    const scrollableDistance = scrollHeight - clientHeight;
    const ratio = scrollableDistance > 0 ? scrollTop / scrollableDistance : 0;
    setModalThumb({ top: maxTop * ratio, height: thumbHeight });
  }, []);

  const triggerModalActive = useCallback(() => {
    updateModalThumb();
    const el = modalScrollRef.current;
    if (el && el.scrollHeight > el.clientHeight + 8) {
      setIsModalActive(true);
      if (modalActiveTimerRef.current) clearTimeout(modalActiveTimerRef.current);
      modalActiveTimerRef.current = setTimeout(() => {
        setIsModalActive(false);
      }, 1000);
    } else {
      setIsModalActive(false);
    }
  }, [updateModalThumb]);

  const handleModalMouseLeave = useCallback(() => {
    if (modalActiveTimerRef.current) clearTimeout(modalActiveTimerRef.current);
    setIsModalActive(false);
  }, []);

  useEffect(() => {
    updateModalThumb();
  }, [activeSection, updateModalThumb]);

  useEffect(() => {
    const el = modalScrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => updateModalThumb());
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateModalThumb]);

  const triggerDevToast = useCallback(() => {
    setDevToastOpen(true);
    setTimeout(() => setDevToastOpen(false), 3000);
  }, []);

  const handleCopyLink = useCallback(async () => {
    if (hasActiveSelection()) return;
    const textToCopy = myCode || userId;
    if (!textToCopy) return;
    await writeClipboardTextSafe(textToCopy);
    useToastStore.getState().showToast(
      t('common.id_copied', 'ID аккаунта скопирован в буфер обмена.'),
      'copy'
    );
  }, [myCode, userId, t]);

  const handleCopyUsername = useCallback(async () => {
    if (hasActiveSelection()) return;
    if (!username) return;
    await writeClipboardTextSafe(`@${username}`);
    useToastStore.getState().showToast(
      t('common.username_copied', 'Имя пользователя скопировано в буфер обмена.'),
      'copy'
    );
  }, [username, t]);

  const handleSaveNickname = useCallback((newNick: string) => {
    setNickname(newNick);
    sendProfileUpdate({ nickname: newNick });
  }, [setNickname]);

  const handleToggleAvatarMenu = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (cameraBtnRef.current) {
      const rect = cameraBtnRef.current.getBoundingClientRect();
      setMenuPos({
        top: rect.top - 8,
        left: rect.right - 6,
      });
    }
    setAvatarMenuOpen((prev) => !prev);
  };

  const handleAvatarSave = async (dataUrl: string) => {
    try {
      const prepared = await compressAvatarDataUrl(dataUrl);
      let finalUrl = prepared.dataUrl;
      const { base64, ext, mime } = prepared;
      try {
        const binaryStr = atob(base64);
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);
        const avatarBlob = new Blob([bytes], { type: mime });
        mediaManager.setDirectDecryptedMedia(prepared.dataUrl, '', avatarBlob, mime);
      } catch {}

      if (typeof window !== 'undefined' && window.orbita?.writeTempFile && window.orbita?.uploadMedia) {
        const tempPath = await window.orbita.writeTempFile(base64, ext);
        if (tempPath) {
          const publicId = buildMediaPublicId('avatar', myCode || userId);
          const result = await window.orbita.uploadMedia(tempPath, publicId);
          if (result.success && result.secure_url) {
            finalUrl = result.secure_url;
            try {
              const binaryStr = atob(base64);
              const bytes = new Uint8Array(binaryStr.length);
              for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);
              const avatarBlob = new Blob([bytes], { type: mime });
              mediaManager.setDirectDecryptedMedia(finalUrl, '', avatarBlob, mime);
            } catch {}
          }
          await window.orbita.deleteTempFile(tempPath);
        }
      }

      const nextAvatars = addMyProfileAvatar(finalUrl);
      setCurrentAvatarIndex(0);
      await sendProfileUpdate({ avatarUrl: finalUrl, avatars: nextAvatars });
    } catch (err) {
      console.error('Avatar save error:', err);
      const nextAvatars = addMyProfileAvatar(dataUrl);
      setCurrentAvatarIndex(0);
      await sendProfileUpdate({ avatarUrl: dataUrl, avatars: nextAvatars });
    }
  };

  const handlePickFile = async () => {
    setAvatarMenuOpen(false);
    try {
      if (window.orbita?.pickFile) {
        const raw = await window.orbita.pickFile(SUPPORTED_MEDIA_EXTENSIONS);
        if (!raw) return;
        const filePath = Array.isArray(raw) ? raw[0] : raw;
        if (!filePath) return;

        const sizeBytes = await window.orbita.getFileSize(filePath);
        if (sizeBytes > MAX_AVATAR_BANNER_SIZE) {
          alert(t('settings.file_too_large_3mb'));
          return;
        }

        const dataUrl = await window.orbita.readFileAsDataURL(filePath);
        if (dataUrl) {
          if (!isStaticImageDataUrl(dataUrl) && !isAnimatedMedia(dataUrl)) {
            alert(t('settings.static_images_only'));
            return;
          }
          setCropperImageSrc(dataUrl);
          setCropperModalOpen(true);
        }
      } else {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime';
        input.onchange = async (e: any) => {
          const file = e.target.files?.[0];
          if (file) {
            if (file.size > MAX_AVATAR_BANNER_SIZE) {
              alert(t('settings.file_too_large_3mb'));
              return;
            }
            const check = await isStaticImageFile(file);
            const isAnim = file.type.startsWith('video/') || file.type === 'image/gif' || file.name.match(/\.(gif|mp4|webm|mov)$/i);
            if (!check.ok && !isAnim) {
              alert(t('settings.static_images_only'));
              return;
            }
            const reader = new FileReader();
            reader.onload = () => {
              const res = reader.result as string;
              if (!isStaticImageDataUrl(res) && !isAnimatedMedia(res)) {
                alert(t('settings.static_images_only'));
                return;
              }
              setCropperImageSrc(res);
              setCropperModalOpen(true);
            };
            reader.readAsDataURL(file);
          }
        };
        input.click();
      }
    } catch (err) {
      console.error('Error picking avatar file:', err);
    }
  };

  const handlePasteClipboard = async () => {
    setAvatarMenuOpen(false);
    try {
      let dataUrl: string | null = null;
      if (window.orbita?.readClipboardImage) {
        dataUrl = await window.orbita.readClipboardImage();
      }
      if (!dataUrl && navigator.clipboard?.read) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          for (const type of item.types) {
            if (type.startsWith('image/')) {
              const blob = await item.getType(type);
              dataUrl = await new Promise<string>((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result as string);
                reader.readAsDataURL(blob);
              });
              break;
            }
          }
          if (dataUrl) break;
        }
      }

      if (dataUrl) {
        if (!isStaticImageDataUrl(dataUrl) && !isAnimatedMedia(dataUrl)) {
          alert(t('settings.static_images_only'));
          return;
        }
        setCropperImageSrc(dataUrl);
        setCropperModalOpen(true);
      } else {
        alert('В буфере обмена нет изображения.');
      }
    } catch (err) {
      console.error('Error pasting clipboard image:', err);
      alert('Не удалось прочитать изображение из буфера обмена.');
    }
  };

  const handleOpenEmojiAvatar = () => {
    setAvatarMenuOpen(false);
    setEmojiModalOpen(true);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 200,
            display: 'flex',
            alignItems: isMobileView ? 'stretch' : 'flex-start',
            justifyContent: 'center',
            backgroundColor: 'rgba(0, 0, 0, 0.55)',
            backdropFilter: 'none',
            WebkitBackdropFilter: 'none',
            border: 'none',
            padding: isMobileView ? '0' : 'min(7.5vh, 64px) 16px 16px',
          }}
          onClick={onClose}
        >
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={{
              opacity: 1,
              scale: 1,
              height: isMobileView ? 'calc(100vh - 30px)' : (typeof window !== 'undefined' ? Math.min(window.innerHeight * 0.85, 750) : 750),
            }}
            animate={{
              opacity: 1,
              scale: 1,
              height: isMobileView
                ? 'calc(100vh - 30px)'
                : targetHeight !== null
                  ? Math.min(targetHeight, typeof window !== 'undefined' ? Math.min(window.innerHeight * 0.85, 750) : 750)
                  : (typeof window !== 'undefined' ? Math.min(window.innerHeight * 0.85, 750) : 750),
            }}
            transition={{
              height: { duration: 0.25, ease: [0.16, 1, 0.3, 1] },
              opacity: { duration: 0 },
              scale: { duration: 0 },
            }}
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: isMobileView ? '100vw' : '420px',
              maxHeight: isMobileView ? 'calc(100vh - 30px)' : 'min(85vh, 750px)',
              display: 'flex',
              flexDirection: 'column',
              margin: isMobileView ? '0' : '0 16px',
              marginTop: isMobileView ? '30px' : '0',
              backgroundColor: 'color-mix(in srgb, var(--bg-secondary, #1e1b2e) 96%, #000)',
              borderRadius: isMobileView ? 0 : 10,
              boxShadow: isMobileView ? 'none' : '0 20px 60px rgba(0,0,0,0.5)',
              color: 'var(--text-main, #fff)',
              overflow: 'hidden',
              userSelect: 'none',
              border: 'none',
              outline: 'none',
            }}
          >
            {activeSection === 'qrCode' ? (
              <div
                style={{
                  padding: '16px 20px 10px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: '100%',
                  boxSizing: 'border-box',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <button
                    type="button"
                    onClick={() => setActiveSection('main')}
                    aria-label={t('common.back', 'Назад')}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-dim)',
                      cursor: 'pointer',
                      padding: '4px',
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      outline: 'none',
                      transition: 'color 150ms',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-main)')}
                    onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-dim)')}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M16 22L6 12L16 2l1.775 1.775L9.55 12l8.225 8.225z" />
                    </svg>
                  </button>
                  <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                    {t('qrModal.title', 'Получить QR-код')}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t('common.close', 'Закрыть')}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-dim)',
                    cursor: 'pointer',
                    padding: '4px',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    outline: 'none',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-main)')}
                  onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-dim)')}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="22" height="22">
                    <path fill="currentColor" d="M6.225 4.811a1 1 0 0 0-1.414 1.414L10.586 12L4.81 17.775a1 1 0 1 0 1.414 1.414L12 13.414l5.775 5.775a1 1 0 0 0 1.414-1.414L13.414 12l5.775-5.775a1 1 0 0 0-1.414-1.414L12 10.586z" />
                  </svg>
                </button>
              </div>
            ) : (
              <div
                style={{
                  position: 'absolute',
                  top: 12,
                  right: 12,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  zIndex: 40,
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    useChatStore.getState().openSettings('myAccount');
                  }}
                  aria-label={t('common.edit')}
                  className="tg-btn-icon"
                  style={{
                    width: '32px',
                    height: '32px',
                    padding: 0,
                  }}
                >
                  <Pencil size={18} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t('common.close')}
                  className="tg-btn-icon"
                  style={{
                    width: '32px',
                    height: '32px',
                    padding: 0,
                  }}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="20" height="20">
                    <path fill="currentColor" d="M6.225 4.811a1 1 0 0 0-1.414 1.414L10.586 12L4.81 17.775a1 1 0 1 0 1.414 1.414L12 13.414l5.775 5.775a1 1 0 0 0 1.414-1.414L13.414 12l5.775-5.775a1 1 0 0 0-1.414-1.414L12 10.586z" />
                  </svg>
                </button>
              </div>
            )}

            <div
              style={{
                position: 'relative',
                flex: 1,
                minHeight: 0,
                width: '100%',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
              }}
              onMouseMove={triggerModalActive}
              onMouseEnter={triggerModalActive}
              onMouseLeave={handleModalMouseLeave}
            >
              <div
                ref={modalScrollRef}
                onScroll={triggerModalActive}
                style={{
                  flex: 1,
                  minHeight: 0,
                  overflowY: 'auto',
                  overflowX: 'hidden',
                  width: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                }}
                className="chat-list-scrollbar"
              >
                <div
                  ref={innerContentRef}
                  style={{
                    width: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    paddingBottom: '10px',
                  }}
                >
                  {activeSection === 'qrCode' ? (
                    <QrCodeView userId={myCode} avatarUrl={avatarUrl} nickname={nickname} />
                  ) : (
                    <>
                                            <div
                        style={{
                          padding: '20px 0 16px',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          position: 'relative',
                          boxSizing: 'border-box',
                          width: '100%',
                          flexShrink: 0,
                        }}
                      >
                        <div
                          style={{
                            position: 'relative',
                            width: isAvatarExpanded ? '100%' : 96,
                            height: isAvatarExpanded ? 290 : 96,
                            marginBottom: 10,
                            marginTop: isAvatarExpanded ? -14 : 0,
                            zIndex: 10,
                            flexShrink: 0,
                            transition: 'width 0.24s cubic-bezier(0.22, 1, 0.36, 1), height 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
                          }}
                        >
                          <div
                            style={{
                              width: '100%',
                              height: '100%',
                              cursor: myAvatars.length > 0 ? 'pointer' : 'default',
                              borderRadius: isAvatarExpanded ? '0px' : '50%',
                              backgroundColor: 'var(--settings-bg, var(--bg-secondary))',
                              boxShadow: 'none',
                              overflow: 'hidden',
                              flexShrink: 0,
                            }}
                            onClick={(e) => {
                              if (myAvatars.length === 0) return;
                              if (!isAvatarExpanded) {
                                setIsAvatarExpanded(true);
                                return;
                              }
                              const myUid = useAuthStore.getState().userId || undefined;
                              const myNick = useAuthStore.getState().nickname || nickname;
                              const viewerItems = myAvatars.map((u, idx) => {
                                const thumb = optimizeAvatarUrl(u, 128) || u;
                                const blur = optimizeAvatarUrl(u, 64) || u;
                                return {
                                  id: `my_avatar_${idx}_${u}`,
                                  url: u,
                                  directUrl: u,
                                  type: (isVideoAvatarUrl(u) ? 'video' : 'photo') as 'video' | 'photo',
                                  width: 600,
                                  height: 600,
                                  name: isVideoAvatarUrl(u) ? `${myNick || 'Avatar'}.mp4` : `${myNick || 'Avatar'}.png`,
                                  sender: myNick || 'Я',
                                  senderId: myUid,
                                  isOwn: true,
                                  time: Date.now(),
                                  preview: thumb,
                                  thumbnail: thumb,
                                  blurPreview: blur,
                                  isAvatar: true,
                                };
                              });
                              const safeIdx = Math.min(currentAvatarIndex, viewerItems.length - 1);
                              if (
                                useChatStore.getState().openMediaInSeparateWindow &&
                                tryOpenInSeparateMediaWindow({
                                  items: viewerItems,
                                  initialIndex: safeIdx,
                                  usersById: useChatStore.getState().usersById,
                                  myUserId: myUid,
                                  myNickname: myNick || undefined,
                                })
                              ) {
                                return;
                              }
                              setAvatarOriginRect(captureOriginRect(e.currentTarget));
                              setIsAvatarViewerOpen(true);
                            }}
                          >
                            {isAvatarExpanded && myAvatars.length > 0 ? (
                              <ProfilePhotoGallery
                                photos={myAvatars}
                                currentIndex={currentAvatarIndex}
                                onChangeIndex={setCurrentAvatarIndex}
                                alt={nickname || 'User'}
                              />
                            ) : (
                              <div
                                style={{
                                  width: 96,
                                  height: 96,
                                  borderRadius: '50%',
                                  overflow: 'hidden',
                                  flexShrink: 0,
                                  backgroundColor: 'var(--settings-bg, var(--bg-secondary))',
                                }}
                              >
                                <Avatar
                                  src={myAvatars[currentAvatarIndex] ?? avatarUrl}
                                  alt={nickname || 'User'}
                                  className="w-24 h-24 rounded-full"
                                  style={{ width: '96px', height: '96px', backgroundColor: 'var(--settings-bg, var(--bg-secondary))' }}
                                />
                              </div>
                            )}
                          </div>
                          {isAvatarExpanded && (
                            <div
                              style={{
                                position: 'absolute',
                                bottom: '10px',
                                left: '12px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                zIndex: 5,
                              }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              {currentAvatarIndex > 0 && myAvatars[currentAvatarIndex] && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    void setPrimaryMyProfileAvatar(myAvatars[currentAvatarIndex]);
                                    setCurrentAvatarIndex(0);
                                  }}
                                  aria-label={t('profile.set_main_photo', 'Сделать основным фото')}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    padding: '5px 10px',
                                    borderRadius: '9999px',
                                    border: 'none',
                                    backgroundColor: 'rgba(0, 0, 0, 0.58)',
                                    color: '#ffffff',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                  }}
                                >
                                  <Star size={13} />
                                  <span>{t('profile.set_main_photo_short', 'Сделать основной')}</span>
                                </button>
                              )}
                              {myAvatars[currentAvatarIndex] && (
                                <button
                                  type="button"
                                  onClick={() => setDeletePhotoModalOpen(true)}
                                  aria-label={t('profile.delete_photo', 'Удалить фото')}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    width: '28px',
                                    height: '28px',
                                    borderRadius: '9999px',
                                    border: 'none',
                                    backgroundColor: 'rgba(0, 0, 0, 0.58)',
                                    color: '#ff6b6b',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>
                          )}
                          <button
                            ref={cameraBtnRef}
                            onClick={handleToggleAvatarMenu}
                            aria-label={t('settings.change_avatar', 'Изменить аватар')}
                            style={{
                              position: 'absolute',
                              bottom: '-2px',
                              right: '-2px',
                              width: '35px',
                              height: '35px',
                              boxSizing: 'border-box',
                              borderRadius: '50%',
                              background: 'var(--accent-color)',
                              color: 'var(--accent-on-color, #ffffff)',
                              border: 'none',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: 0,
                              boxShadow: '0 0 0 3.5px var(--settings-bg, var(--bg-secondary)), 0 2px 8px rgba(0,0,0,0.35)',
                              transition: 'opacity 0.15s ease',
                              zIndex: 10,
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.opacity = '0.9')}
                            onMouseLeave={(e) => (e.currentTarget.style.opacity = '1')}
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="17" height="17">
                              <path fill="currentColor" d="M12 17.5q1.875 0 3.188-1.312T16.5 13t-1.312-3.187T12 8.5T8.813 9.813T7.5 13t1.313 3.188T12 17.5m0-2q-1.05 0-1.775-.725T9.5 13t.725-1.775T12 10.5t1.775.725T14.5 13t-.725 1.775T12 15.5M4 21q-.825 0-1.412-.587T2 19V7q0-.825.588-1.412T4 5h3.15L9 3h6l1.85 2H20q.825 0 1.413.588T22 7v12q0 .825-.587 1.413T20 21z" />
                            </svg>
                          </button>

                          {avatarMenuOpen && (
                            <>
                              <div
                                style={{ position: 'fixed', inset: 0, zIndex: 999998 }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setAvatarMenuOpen(false);
                                }}
                              />
                              <div
                                onClick={(e) => e.stopPropagation()}
                                style={{
                                  position: 'fixed',
                                  top: `${menuPos.top}px`,
                                  left: `${menuPos.left}px`,
                                  backgroundColor: 'var(--settings-bg, var(--bg-secondary))',
                                  borderRadius: '16px',
                                  border: 'none',
                                  boxShadow: '0 10px 30px rgba(0, 0, 0, 0.5), 0 2px 8px rgba(0, 0, 0, 0.3)',
                                  padding: '6px',
                                  overflow: 'hidden',
                                  minWidth: '145px',
                                  width: 'max-content',
                                  zIndex: 999999,
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '2px',
                                  animation: 'fadeIn 0.12s ease',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handlePickFile();
                                  }}
                                  className="tg-btn-menu-item"
                                  style={{
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    padding: '7px 11px',
                                    borderRadius: '12px',
                                    background: 'transparent',
                                    border: 'none',
                                    color: 'var(--text-main, #fff)',
                                    fontSize: '12.5px',
                                    fontWeight: 500,
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                    whiteSpace: 'nowrap',
                                    boxSizing: 'border-box',
                                  }}
                                >
                                  <div style={{ width: '24px', height: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" style={{ color: 'var(--text-main, rgba(255, 255, 255, 0.85))' }}>
                                      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2">
                                        <path d="M15 8h.01M3 6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z" />
                                        <path d="m3 16l5-5c.928-.893 2.072-.893 3 0l5 5" />
                                        <path d="m14 14l1-1c.928-.893 2.072-.893 3 0l3 3" />
                                      </g>
                                    </svg>
                                  </div>
                                  <span style={{ whiteSpace: 'nowrap' }}>{t('common.file', 'Файл')}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handlePasteClipboard();
                                  }}
                                  className="tg-btn-menu-item"
                                  style={{
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    padding: '7px 11px',
                                    borderRadius: '12px',
                                    background: 'transparent',
                                    border: 'none',
                                    color: 'var(--text-main, #fff)',
                                    fontSize: '12.5px',
                                    fontWeight: 500,
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                    whiteSpace: 'nowrap',
                                    boxSizing: 'border-box',
                                  }}
                                >
                                  <div style={{ width: '24px', height: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" style={{ color: 'var(--text-main, rgba(255, 255, 255, 0.85))' }}>
                                      <path fill="currentColor" d="M5 5h2v1c0 1.1.9 2 2 2h6c1.1 0 2-.9 2-2V5h2v6h2V5c0-1.1-.9-2-2-2h-4.18C14.4 1.84 13.3 1 12 1s-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h5v-2H5zm7-2c.55 0 1 .45 1 1s-.45 1-1 1s-1-.45-1-1s.45-1 1-1" />
                                      <path fill="currentColor" d="m21.29 16.29l-2.58-2.58a.996.996 0 1 0-1.41 1.41l.87.88H13c-.55 0-1 .45-1 1s.45 1 1 1h5.17l-.87.88a.996.996 0 1 0 1.41 1.41l2.58-2.58c.39-.4.39-1.03 0-1.42" />
                                    </svg>
                                  </div>
                                  <span style={{ whiteSpace: 'nowrap' }}>{t('common.from_clipboard', 'Из буфера обмена')}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenEmojiAvatar();
                                  }}
                                  className="tg-btn-menu-item"
                                  style={{
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    padding: '7px 11px',
                                    borderRadius: '12px',
                                    background: 'transparent',
                                    border: 'none',
                                    color: 'var(--text-main, #fff)',
                                    fontSize: '12.5px',
                                    fontWeight: 500,
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                    whiteSpace: 'nowrap',
                                    boxSizing: 'border-box',
                                  }}
                                >
                                  <div
                                    style={{
                                      width: '24px',
                                      height: '24px',
                                      borderRadius: '50%',
                                      background: 'linear-gradient(135deg, #f59e0b, #ef4444)',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      flexShrink: 0,
                                    }}
                                  >
                                    <span className="emoji-font" style={{ fontSize: '15px', lineHeight: 1 }}>
                                      🙈
                                    </span>
                                  </div>
                                  <span style={{ whiteSpace: 'nowrap' }}>{t('avatar.choose_emoji', 'Выбрать эмодзи')}</span>
                                </button>

                                {myAvatars.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setAvatarMenuOpen(false);
                                      setDeletePhotoModalOpen(true);
                                    }}
                                    className="tg-btn-menu-item"
                                    style={{
                                      width: '100%',
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '8px',
                                      padding: '7px 11px',
                                      borderRadius: '12px',
                                      background: 'transparent',
                                      border: 'none',
                                      color: '#ef4444',
                                      fontSize: '12.5px',
                                      fontWeight: 500,
                                      cursor: 'pointer',
                                      textAlign: 'left',
                                      whiteSpace: 'nowrap',
                                      boxSizing: 'border-box',
                                    }}
                                  >
                                    <div style={{ width: '24px', height: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                      <Trash2 size={16} />
                                    </div>
                                    <span style={{ whiteSpace: 'nowrap' }}>{t('profile.delete_photo', 'Удалить фото')}</span>
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>

                        {!isAvatarExpanded && myAvatars.length > 1 && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                            <button
                              type="button"
                              onClick={() => setCurrentAvatarIndex((i) => Math.max(0, i - 1))}
                              disabled={currentAvatarIndex === 0}
                              aria-label={t('common.previous', 'Назад')}
                              className="tg-btn-icon w-6 h-6 rounded-full flex items-center justify-center"
                              style={{ opacity: currentAvatarIndex === 0 ? 0.35 : 1, border: 'none', background: 'transparent', color: 'var(--text-main)' }}
                            >
                              <ChevronLeft size={15} />
                            </button>
                            <span style={{ fontSize: '12px', color: 'var(--text-dim)', fontVariantNumeric: 'tabular-nums' }}>
                              {currentAvatarIndex + 1} / {myAvatars.length}
                            </span>
                            <button
                              type="button"
                              onClick={() => setCurrentAvatarIndex((i) => Math.min(myAvatars.length - 1, i + 1))}
                              disabled={currentAvatarIndex >= myAvatars.length - 1}
                              aria-label={t('common.next', 'Далее')}
                              className="tg-btn-icon w-6 h-6 rounded-full flex items-center justify-center"
                              style={{ opacity: currentAvatarIndex >= myAvatars.length - 1 ? 0.35 : 1, border: 'none', background: 'transparent', color: 'var(--text-main)' }}
                            >
                              <ChevronRight size={15} />
                            </button>
                            {currentAvatarIndex > 0 && myAvatars[currentAvatarIndex] && (
                              <button
                                type="button"
                                onClick={() => {
                                  void setPrimaryMyProfileAvatar(myAvatars[currentAvatarIndex]);
                                  setCurrentAvatarIndex(0);
                                }}
                                aria-label={t('profile.set_main_photo', 'Сделать основным фото')}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  padding: '3px 8px',
                                  borderRadius: '9999px',
                                  border: 'none',
                                  backgroundColor: 'color-mix(in srgb, var(--accent-color) 16%, transparent)',
                                  color: 'var(--accent-text, var(--accent-color))',
                                  fontSize: '11.5px',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                <Star size={12} />
                                <span>{t('profile.set_main_photo_short', 'Сделать основной')}</span>
                              </button>
                            )}
                          </div>
                        )}

                        <div
                          style={{
                            position: 'relative',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            margin: '0 0 2px',
                            padding: '0 20px',
                            width: '100%',
                            boxSizing: 'border-box',
                          }}
                        >
                          <div
                            style={{
                              position: 'relative',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <h3
                              className="select-text cursor-text"
                              style={{
                                fontSize: '20px',
                                fontWeight: 700,
                                margin: 0,
                                color: 'var(--text-main)',
                                textAlign: 'center',
                              }}
                            >
                              {isScreenshotMaskActive ? maskPersonName(nickname, t('settings.masked_user', 'Пользователь')) : nickname || 'User'}
                            </h3>
                            {!isScreenshotMaskActive && (
                              <div
                                style={{
                                  position: 'absolute',
                                  left: 'calc(100% + 5px)',
                                  top: '50%',
                                  transform: 'translateY(-50%)',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                }}
                              >
                                <DeveloperBadge userId={myCode} size={34} onClick={triggerDevToast} />
                              </div>
                            )}
                          </div>
                        </div>

                        <p
                          style={{
                            fontSize: '13px',
                            color: 'var(--text-dim)',
                            margin: '2px 0 0',
                            padding: '0 20px',
                            textAlign: 'center',
                          }}
                        >
                          {isServerConnected ? t('common.online') : formatLastSeen(lastConnectedAt, t)}
                        </p>

                        <div style={{ width: '100%', marginTop: '10px' }}>
                          <ProfileMusicBar
                            music={profileMusic}
                            chatId={userId || myCode || 'me'}
                            ownerName={nickname || undefined}
                            canEdit={true}
                            isUploading={isMusicUploading}
                            onPickMusic={async () => {
                              if (isMusicUploading) return;
                              setIsMusicUploading(true);
                              try {
                                await pickAndAddTrackToMyProfile();
                              } finally {
                                setIsMusicUploading(false);
                              }
                            }}
                            onSetPrimaryTrack={async (idx) => {
                              await setPrimaryTrackInMyProfilePlaylist(idx);
                            }}
                            onRemoveMusic={async (idx = 0) => {
                              await removeTrackFromMyProfilePlaylist(idx);
                            }}
                            variant="modal"
                          />
                        </div>
                      </div>

                      {(username || bio || (myCode || userId) || birthday) && (
                        <div
                          style={{
                            backgroundColor: 'var(--md-surface, #211c2e)',
                            width: 'calc(100% - 20px)',
                            margin: '0 10px',
                            borderRadius: '16px',
                            overflow: 'hidden',
                            display: 'flex',
                            flexDirection: 'column',
                            boxSizing: 'border-box',
                          }}
                        >
                          {username && (
                            <div
                              style={{
                                padding: '12px 16px',
                                display: 'flex',
                                flexDirection: 'column',
                                boxSizing: 'border-box',
                              }}
                            >
                              <span
                                className="select-text cursor-text"
                                onClick={(e) => {
                                  if (hasActiveSelection()) return;
                                  triggerCopyMarkerFlash(e.currentTarget);
                                  handleCopyUsername();
                                }}
                                style={{
                                  fontSize: '14px',
                                  color: 'var(--accent-color, #9b7dd4)',
                                  lineHeight: '1.35',
                                  fontWeight: 500,
                                  fontFamily: '"JetBrains Mono", Consolas, Menlo, monospace',
                                  width: 'fit-content',
                                  borderRadius: '4px',
                                }}
                              >
                                {isScreenshotMaskActive ? '@••••••' : `@${username}`}
                              </span>
                              <div style={{ fontSize: '11px', color: 'var(--text-dim, #8e8e93)', marginTop: '3px', userSelect: 'none' }}>
                                {t('profile.username_label', 'Имя пользователя')}
                              </div>
                            </div>
                          )}

                          {bio && (
                            <div
                              style={{
                                padding: '12px 16px',
                                display: 'flex',
                                flexDirection: 'column',
                                userSelect: 'text',
                                boxSizing: 'border-box',
                              }}
                            >
                              <div className="select-text cursor-text" style={{ fontSize: '14px', color: 'var(--text-main, #ffffff)', lineHeight: '1.35', wordBreak: 'break-word' }}>
                                {isScreenshotMaskActive ? '••••••••••••' : bio}
                              </div>
                              <div style={{ fontSize: '11px', color: 'var(--text-dim, #8e8e93)', marginTop: '3px', userSelect: 'none' }}>
                                {t('profile.bio', 'О себе')}
                              </div>
                            </div>
                          )}

                          {(myCode || userId) && (
                            <div
                              style={{
                                padding: '12px 16px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '14px',
                                boxSizing: 'border-box',
                              }}
                            >
                              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                                <span
                                  className="select-text cursor-text"
                                  onClick={(e) => {
                                    if (hasActiveSelection()) return;
                                    triggerCopyMarkerFlash(e.currentTarget);
                                    handleCopyLink();
                                  }}
                                  style={{
                                    fontSize: '13px',
                                    fontWeight: 500,
                                    color: 'var(--accent-color, #9b7dd4)',
                                    wordBreak: 'break-all',
                                    lineHeight: 1.3,
                                    fontFamily: '"JetBrains Mono", Consolas, Menlo, monospace',
                                    width: 'fit-content',
                                    borderRadius: '4px',
                                  }}
                                >
                                  {isScreenshotMaskActive ? '••••••••••••' : myCode || userId}
                                </span>
                                <span style={{ fontSize: '11px', color: 'var(--text-dim, #8e8e93)', marginTop: '3px', userSelect: 'none' }}>
                                  {t('profile.account_id', 'ID аккаунта')}
                                </span>
                              </div>

                              <div
                                style={{ flexShrink: 0, color: 'var(--text-dim)', display: 'flex', alignItems: 'center', cursor: 'pointer' }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveSection('qrCode');
                                }}
                                aria-label={t('qrModal.title', 'Получить QR-код')}
                              >
                                <QrCodeMiniIcon size={20} />
                              </div>
                            </div>
                          )}

                          {birthday && (
                            <div
                              style={{
                                padding: '12px 16px',
                                display: 'flex',
                                flexDirection: 'column',
                                userSelect: 'text',
                                boxSizing: 'border-box',
                              }}
                            >
                              <div className="select-text cursor-text" style={{ fontSize: '14px', color: 'var(--text-main, #ffffff)', lineHeight: '1.35', fontWeight: 400 }}>
                                {formatBirthday(birthday, i18n.language)}
                              </div>
                              <div style={{ fontSize: '11px', color: 'var(--text-dim, #8e8e93)', marginTop: '3px' }}>
                                {t('profile.birthday', 'День рождения')}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              {modalThumb && (
                <>
                  <div
                    className="overlay-scroll-track"
                    onMouseDown={(e) => handleScrollbarTrackMouseDown(e, modalScrollRef.current)}
                    style={{
                      top: '6px',
                      bottom: '6px',
                      opacity: isModalActive ? 1 : 0,
                    }}
                  />
                  <div
                    className="overlay-scroll-thumb"
                    onMouseDown={(e) => handleScrollbarThumbMouseDown(e, modalScrollRef.current)}
                    style={{
                      top: modalThumb.top + 6,
                      height: modalThumb.height,
                      opacity: isModalActive ? 1 : 0,
                    }}
                  />
                </>
              )}
            </div>

            <DeveloperToast isOpen={devToastOpen} nickname={nickname || 'User'} />

            <NicknameEditModal
              open={nicknameEditOpen}
              onClose={() => setNicknameEditOpen(false)}
              currentNickname={nickname || ''}
              onSave={handleSaveNickname}
            />

            <EmojiAvatarModal
              isOpen={emojiModalOpen}
              onClose={() => setEmojiModalOpen(false)}
              onSave={handleAvatarSave}
            />

            <AvatarCropperModal
              isOpen={cropperModalOpen}
              imageSrc={cropperImageSrc}
              onClose={() => {
                setCropperModalOpen(false);
                setCropperImageSrc(null);
              }}
              onSave={handleAvatarSave}
            />

            <DeleteProfilePhotoModal
              isOpen={deletePhotoModalOpen}
              onClose={() => setDeletePhotoModalOpen(false)}
              onConfirm={() => {
                const targetUrl = myAvatars[currentAvatarIndex] || myAvatars[0] || avatarUrl;
                void removeMyProfileAvatar(targetUrl);
                setCurrentAvatarIndex(0);
                setIsAvatarExpanded(false);
              }}
            />

            {isAvatarViewerOpen && myAvatars.length > 0 && (
              <TelegramMediaViewer
                key={myAvatars.join('|')}
                isOpen={isAvatarViewerOpen}
                items={myAvatars.map((u, idx) => ({
                  id: `my_avatar_${idx}_${u}`,
                  url: u,
                  type: isVideoAvatarUrl(u) ? 'video' : 'photo',
                  width: 600,
                  height: 600,
                  name: isVideoAvatarUrl(u) ? `${nickname || 'Avatar'}.mp4` : `${nickname || 'Avatar'}.png`,
                  sender: nickname || 'Я',
                  senderId: useAuthStore.getState().userId,
                  isOwn: true,
                  time: Date.now(),
                  preview: optimizeAvatarUrl(u, 128) || u,
                  thumbnail: optimizeAvatarUrl(u, 128) || u,
                  blurPreview: optimizeAvatarUrl(u, 64) || u,
                  isAvatar: true,
                }))}
                initialIndex={Math.min(currentAvatarIndex, myAvatars.length - 1)}
                showCarouselAlways={myAvatars.length > 1}
                originRect={avatarOriginRect}
                onClose={() => {
                  setIsAvatarViewerOpen(false);
                  setAvatarOriginRect(null);
                }}
              />
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
});
