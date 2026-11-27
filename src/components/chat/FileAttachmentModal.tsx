import { motion, AnimatePresence } from 'framer-motion';
import { createPortal } from 'react-dom';
import { X, FileText, MoreVertical, Smile, FileInput, Image as ImageIcon, Layers, Plus, Trash2, Pencil } from 'lucide-react';
import { SmoothPlayPauseIcon } from '../audio/SmoothPlayPauseIcon';
import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { MD3CircularSpinner } from '../common/MD3CircularSpinner';
import { AudioCoverWithPlay } from '../audio/AudioCoverWithPlay';
import { EmojiPicker } from './EmojiPicker';
import { PhotoEditorModal } from './PhotoEditorModal';

interface AudioMetadata {
  title: string;
  artist: string;
  duration: number;
  size: number;
  cover?: string | null;
}

export interface AttachedFile {
  filePath: string;
  preview: string | null;
  name: string;
  sizeMb: number;
  fileType: 'photo' | 'video' | 'audio' | 'document';
  uploadedMb: number;
  uploading: boolean;
  error: string | null;
  uploadedUrl: string | null;
  audioMetadata?: AudioMetadata;
  width?: number;
  height?: number;
  duration?: number;
  blurPreview?: string;
}

const AudioModalItemCover = ({ file }: { file: AttachedFile }) => {
  const [cover, setCover] = useState<string | null>(file.audioMetadata?.cover || null);

  useEffect(() => {
    if (file.audioMetadata?.cover) {
      setCover(file.audioMetadata.cover);
      return;
    }
    let cancelled = false;
    if (file.filePath && window.orbita?.getAudioMetadata && !file.filePath.startsWith('data:')) {
      window.orbita.getAudioMetadata(file.filePath).then((meta) => {
        if (!cancelled && meta?.cover) {
          setCover(meta.cover);
          if (file.audioMetadata) file.audioMetadata.cover = meta.cover;
        }
      }).catch(() => {});
    } else if (typeof window.jsmediatags !== 'undefined') {
      const src = file.preview || (file.filePath?.startsWith('data:') ? file.filePath : null);
      if (src) {
        fetch(src)
          .then((res) => res.blob())
          .then((blob) => {
            if (cancelled) return;
            window.jsmediatags?.read(blob, {
              onSuccess: (tag: any) => {
                if (cancelled) return;
                const pic = tag?.tags?.picture;
                if (pic && pic.data && pic.format) {
                  const base64 = btoa(
                    new Uint8Array(pic.data).reduce((data, byte) => data + String.fromCharCode(byte), '')
                  );
                  const coverUrl = `data:${pic.format};base64,${base64}`;
                  setCover(coverUrl);
                  if (file.audioMetadata) file.audioMetadata.cover = coverUrl;
                }
              },
              onError: () => {},
            });
          })
          .catch(() => {});
      }
    }
    return () => {
      cancelled = true;
    };
  }, [file.filePath, file.preview, file.audioMetadata?.cover]);

  return (
    <AudioCoverWithPlay
      cover={cover}
      isPlayingTrack={false}
      size={40}
    />
  );
};

interface FileAttachmentModalProps {
  files: AttachedFile[];
  isOpen: boolean;
  onClose: () => void;
  onAddFiles: () => void;
  onRemoveFile?: (index: number) => void;
  onUpdateFile?: (index: number, updated: AttachedFile) => void;
  onSend: (caption: string, group: boolean, asFile: boolean, qualityMode?: 'sd' | 'hd') => void;
  isSending: boolean;
}

const SEND_AS_FILE_STORAGE_KEY = 'orbita_send_as_file_pref';
const MEDIA_QUALITY_STORAGE_KEY = 'orbita_media_quality_pref';

export const FileAttachmentModal = ({
  files,
  isOpen,
  onClose,
  onAddFiles,
  onRemoveFile,
  onUpdateFile,
  onSend,
  isSending,
}: FileAttachmentModalProps) => {
  const { t, i18n } = useTranslation();
  const [caption, setCaption] = useState('');
  const [group, setGroup] = useState(true);
  const [asFile, setAsFile] = useState(() => {
    try {
      return localStorage.getItem(SEND_AS_FILE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [qualityMode, setQualityMode] = useState<'sd' | 'hd'>(() => {
    try {
      return localStorage.getItem(MEDIA_QUALITY_STORAGE_KEY) === 'hd' ? 'hd' : 'sd';
    } catch {
      return 'sd';
    }
  });
  const [initialAsFile, setInitialAsFile] = useState(false);
  const [initialGroup, setInitialGroup] = useState(true);
  const [rememberChoice, setRememberChoice] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [itemMenuIdx, setItemMenuIdx] = useState<number | null>(null);
  const [editingPhotoIdx, setEditingPhotoIdx] = useState<number | null>(null);

  const captionRef = useRef<HTMLTextAreaElement>(null);
  const emojiBtnRef = useRef<HTMLButtonElement>(null);
  const headerMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      let storedAsFile = false;
      try {
        storedAsFile = localStorage.getItem(SEND_AS_FILE_STORAGE_KEY) === 'true';
      } catch {}
      setAsFile(storedAsFile);
      setInitialAsFile(storedAsFile);
      setGroup(true);
      setInitialGroup(true);
      setRememberChoice(false);
      setHeaderMenuOpen(false);
      setItemMenuIdx(null);
      setEditingPhotoIdx(null);
    } else {
      setCaption('');
      setShowEmojiPicker(false);
      setHeaderMenuOpen(false);
      setItemMenuIdx(null);
      setEditingPhotoIdx(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (files.length > 1) {
      setGroup(true);
    }
  }, [files.length]);

  useEffect(() => {
    if (captionRef.current) {
      captionRef.current.style.height = 'auto';
      captionRef.current.style.height = Math.min(captionRef.current.scrollHeight, 100) + 'px';
    }
  }, [caption]);

  useEffect(() => {
    if (!headerMenuOpen && itemMenuIdx === null) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (headerMenuRef.current && target && headerMenuRef.current.contains(target)) {
        return;
      }
      setHeaderMenuOpen(false);
      setItemMenuIdx(null);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [headerMenuOpen, itemMenuIdx]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (editingPhotoIdx !== null) return;
      if (e.key === 'Escape') {
        if (showEmojiPicker) {
          setShowEmojiPicker(false);
          e.stopPropagation();
          return;
        }
        if (headerMenuOpen || itemMenuIdx !== null) {
          setHeaderMenuOpen(false);
          setItemMenuIdx(null);
          e.stopPropagation();
          return;
        }
        handleClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, showEmojiPicker, headerMenuOpen, itemMenuIdx, editingPhotoIdx]);

  const handleClose = () => {
    setCaption('');
    setShowEmojiPicker(false);
    setHeaderMenuOpen(false);
    setItemMenuIdx(null);
    onClose();
  };

  const handleSend = () => {
    if (rememberChoice) {
      try {
        localStorage.setItem(SEND_AS_FILE_STORAGE_KEY, String(asFile));
      } catch {}
    }
    try {
      localStorage.setItem(MEDIA_QUALITY_STORAGE_KEY, qualityMode);
    } catch {}
    onSend(caption, group, asFile, qualityMode);
    setCaption('');
  };

  if (!isOpen || files.length === 0) return null;

  const isSingleMedia = files.length === 1;
  const firstFile = files[0];
  const allPhotosOrVideos = files.every((f) => f.fileType === 'photo' || f.fileType === 'video');
  const showVisualMediaPreview = allPhotosOrVideos && !asFile;
  const wayChanged = (allPhotosOrVideos && asFile !== initialAsFile) || (files.length > 1 && group !== initialGroup);

  let title = '';
  if (isSingleMedia) {
    if (firstFile.fileType === 'photo' && !asFile) title = t('chatWindow.send_image', 'Отправить изображение');
    else if (firstFile.fileType === 'video' && !asFile) title = t('chatWindow.send_video', 'Отправить видео');
    else if (firstFile.fileType === 'audio') title = t('chatWindow.send_audio', 'Отправить аудиозапись');
    else title = t('chatWindow.send_file', 'Отправить файл');
  } else {
    const count = files.length;
    const isRu = i18n.language?.startsWith('ru');
    if (isRu) {
      const mod10 = count % 10;
      const mod100 = count % 100;
      let word = 'файлов';
      if (mod10 === 1 && mod100 !== 11) word = 'файл';
      else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) word = 'файла';
      title = `Выбрано ${count} ${word}`;
    } else {
      title = `${count} ${count === 1 ? 'file' : 'files'} selected`;
    }
  }

  const formatFileSize = (mb: number) => {
    if (mb < 1) {
      return `${(mb * 1024).toFixed(1)} KB`;
    }
    if (mb >= 1024) {
      const gb = mb / 1024;
      return `${gb >= 10 ? gb.toFixed(1) : gb.toFixed(2)} GB`;
    }
    return `${mb.toFixed(1)} MB`;
  };

  const formatDuration = (seconds?: number) => {
    if (!seconds) return '';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const TDesktopCheckbox = ({
    checked,
    label,
    onToggle,
  }: {
    checked: boolean;
    label: string;
    onToggle: () => void;
  }) => (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '14px',
        padding: '4px 0',
        background: 'transparent',
        border: 'none',
        cursor: 'pointer',
        textAlign: 'left',
        userSelect: 'none',
      }}
    >
      <span
        style={{
          width: '18px',
          height: '18px',
          borderRadius: '4px',
          backgroundColor: checked ? 'var(--accent-color, #9b7dd4)' : 'transparent',
          border: checked ? 'none' : '2px solid rgba(255, 255, 255, 0.42)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'all 0.14s ease',
          flexShrink: 0,
          boxSizing: 'border-box',
        }}
      >
        {checked && (
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        )}
      </span>
      <span style={{ fontSize: '14px', fontWeight: 400, color: 'var(--text-main, #ffffff)' }}>
        {label}
      </span>
    </button>
  );

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-[1000] flex items-center justify-center p-4 select-none"
          style={{
            backgroundColor: 'rgba(0, 0, 0, 0.58)',
            userSelect: 'none',
            WebkitUserSelect: 'none',
          }}
          onClick={() => {
            if (showEmojiPicker) {
              setShowEmojiPicker(false);
              return;
            }
            handleClose();
          }}
        >
          <motion.div
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            className="w-full flex flex-col relative"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '364px',
              backgroundColor: 'color-mix(in srgb, var(--bg-secondary, #1e1b2e) 96%, #000)',
              borderRadius: '10px',
              border: 'none',
              padding: '20px 24px 16px',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6)',
              boxSizing: 'border-box',
            }}
          >
            <div className="flex items-center justify-between pb-3 relative" ref={headerMenuRef}>
              <h3
                className="truncate m-0"
                style={{
                  fontSize: '16px',
                  fontWeight: 600,
                  color: 'var(--text-main, #ffffff)',
                  lineHeight: 1.3,
                }}
              >
                {title}
              </h3>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                {allPhotosOrVideos && !asFile && (
                  <div
                    role="group"
                    aria-label={qualityMode === 'hd' ? t('chatWindow.quality_hd_aria', 'Высокое качество (HD)') : t('chatWindow.quality_sd_aria', 'Стандартное качество (SD)')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      borderRadius: '8px',
                      backgroundColor: 'rgba(255, 255, 255, 0.08)',
                      padding: '2px',
                      gap: '2px',
                    }}
                  >
                    {(['sd', 'hd'] as const).map((mode) => {
                      const active = qualityMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          aria-label={mode === 'hd' ? t('chatWindow.quality_hd_aria', 'Высокое качество (HD)') : t('chatWindow.quality_sd_aria', 'Стандартное качество (SD)')}
                          aria-pressed={active}
                          onClick={(e) => {
                            e.stopPropagation();
                            setQualityMode(mode);
                            try {
                              localStorage.setItem(MEDIA_QUALITY_STORAGE_KEY, mode);
                            } catch {}
                          }}
                          style={{
                            border: 'none',
                            borderRadius: '6px',
                            padding: '2px 7px',
                            fontSize: '11.5px',
                            fontWeight: 700,
                            letterSpacing: '0.02em',
                            cursor: 'pointer',
                            backgroundColor: active ? 'var(--accent-color, #9b7dd4)' : 'transparent',
                            color: active ? '#ffffff' : 'var(--text-dim, #9ca3af)',
                            transition: 'all 0.14s ease',
                          }}
                        >
                          {mode === 'hd' ? t('chatWindow.quality_hd', 'HD') : t('chatWindow.quality_sd', 'SD')}
                        </button>
                      );
                    })}
                  </div>
                )}
                <button
                  type="button"
                  aria-label={t('common.menu', 'Меню')}
                  onClick={(e) => {
                    e.stopPropagation();
                    setHeaderMenuOpen((v) => !v);
                  }}
                  style={{
                    background: headerMenuOpen ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
                    border: 'none',
                    color: 'var(--text-dim, #9ca3af)',
                    padding: '5px',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <MoreVertical size={18} />
                </button>
              </div>

              {headerMenuOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    position: 'absolute',
                    top: '34px',
                    right: '0px',
                    minWidth: '210px',
                    backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.92))',
                    backdropFilter: 'blur(24px)',
                    WebkitBackdropFilter: 'blur(24px)',
                    borderRadius: '12px',
                    boxShadow: '0 10px 30px rgba(0, 0, 0, 0.55)',
                    padding: '4px',
                    zIndex: 60,
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  {allPhotosOrVideos && (
                    <button
                      type="button"
                      onClick={() => {
                        setAsFile((v) => !v);
                        setHeaderMenuOpen(false);
                      }}
                      className="tg-btn-menu-item flex items-center gap-2.5 px-3 py-2 rounded-[8px] text-[13.5px] text-[var(--text-main)]"
                      style={{ background: 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer' }}
                    >
                      {asFile ? <ImageIcon size={16} /> : <FileInput size={16} />}
                      <span>
                        {asFile
                          ? t('chatWindow.compress_images', 'Сжать изображения')
                          : t('chatWindow.send_as_file', 'Отправить как файл')}
                      </span>
                    </button>
                  )}
                  {files.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setGroup((v) => !v);
                        setHeaderMenuOpen(false);
                      }}
                      className="tg-btn-menu-item flex items-center gap-2.5 px-3 py-2 rounded-[8px] text-[13.5px] text-[var(--text-main)]"
                      style={{ background: 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer' }}
                    >
                      <Layers size={16} />
                      <span>{t('chatWindow.group_files', 'Группировать')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      onAddFiles();
                    }}
                    className="tg-btn-menu-item flex items-center gap-2.5 px-3 py-2 rounded-[8px] text-[13.5px] text-[var(--text-main)]"
                    style={{ background: 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer' }}
                  >
                    <Plus size={16} />
                    <span>{t('chatWindow.add_more', 'Добавить')}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="overflow-y-auto max-h-[300px] custom-scrollbar flex flex-col py-1">
              {showVisualMediaPreview ? (
                isSingleMedia ? (
                  <div
                    className="relative w-full overflow-hidden flex items-center justify-center"
                    style={{
                      borderRadius: '6px',
                      backgroundColor: 'rgba(0, 0, 0, 0.25)',
                      maxHeight: '260px',
                    }}
                  >
                    {firstFile.preview || firstFile.blurPreview ? (
                      firstFile.fileType === 'video' ? (
                        <div className="relative w-full max-h-[260px] flex items-center justify-center">
                          <img
                            src={firstFile.preview || firstFile.blurPreview || undefined}
                            alt={firstFile.name}
                            className="w-full max-h-[260px] object-contain"
                            style={{ display: 'block' }}
                          />
                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none" aria-hidden="true">
                            <div className="w-11 h-11 rounded-full bg-black/60 flex items-center justify-center text-white shadow-lg">
                              <SmoothPlayPauseIcon isPlaying={false} size={20} fill="white" />
                            </div>
                          </div>
                          {firstFile.duration ? (
                            <div className="absolute bottom-2 left-2 flex items-center gap-1 bg-black/60 text-white px-2 py-0.5 rounded text-[11.5px] font-medium pointer-events-none">
                              {formatDuration(firstFile.duration)}
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <img
                          src={firstFile.preview || firstFile.blurPreview || undefined}
                          alt={firstFile.name}
                          onClick={() => {
                            if (onUpdateFile) setEditingPhotoIdx(0);
                          }}
                          className={`w-full max-h-[260px] object-contain ${onUpdateFile ? 'cursor-pointer' : ''}`}
                          style={{ display: 'block' }}
                        />
                      )
                    ) : (
                      <div className="w-full h-[140px] flex items-center justify-center">
                        <MD3CircularSpinner size="medium" color="var(--accent-color)" />
                      </div>
                    )}

                    <div
                      style={{
                        position: 'absolute',
                        top: '6px',
                        right: '6px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        backgroundColor: 'rgba(0, 0, 0, 0.56)',
                        borderRadius: '8px',
                        padding: '3px 4px',
                        zIndex: 10,
                      }}
                    >
                      {firstFile.fileType === 'photo' && onUpdateFile && (
                        <button
                          type="button"
                          aria-label={t('photoEditor.editPhoto', 'Редактировать фото')}
                          onClick={() => setEditingPhotoIdx(0)}
                          style={{
                            width: '24px',
                            height: '24px',
                            border: 'none',
                            background: 'transparent',
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            borderRadius: '6px',
                          }}
                        >
                          <Pencil size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={t('chatWindow.send_as_file', 'Отправить как файл')}
                        onClick={() => setAsFile(true)}
                        style={{
                          width: '24px',
                          height: '24px',
                          border: 'none',
                          background: 'transparent',
                          color: '#ffffff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          borderRadius: '6px',
                        }}
                      >
                        <MoreVertical size={15} />
                      </button>
                      {onRemoveFile && (
                        <button
                          type="button"
                          aria-label={t('common.delete', 'Удалить')}
                          onClick={() => onRemoveFile(0)}
                          style={{
                            width: '24px',
                            height: '24px',
                            border: 'none',
                            background: 'transparent',
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            borderRadius: '6px',
                          }}
                        >
                          <X size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div
                    className={`grid gap-1.5 w-full ${
                      files.length === 2
                        ? 'grid-cols-2'
                        : files.length <= 4
                        ? 'grid-cols-2'
                        : 'grid-cols-3'
                    }`}
                  >
                    {files.map((file, idx) => {
                      const tileHeight =
                        files.length === 2
                          ? '150px'
                          : files.length <= 4
                          ? '118px'
                          : '92px';

                      return (
                        <div
                          key={idx}
                          className="relative rounded-md overflow-hidden group bg-[var(--surface-muted,rgba(0,0,0,0.3))]"
                          style={{ height: tileHeight }}
                        >
                          {file.preview || file.blurPreview ? (
                            <img
                              src={file.preview || file.blurPreview || undefined}
                              alt={file.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <MD3CircularSpinner size="small" color="var(--accent-color)" />
                            </div>
                          )}

                          {file.fileType === 'video' && (
                            <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1 bg-black/60 text-white px-1.5 py-0.5 rounded text-[11px] font-medium">
                              <SmoothPlayPauseIcon isPlaying={false} size={11} fill="white" />
                              {file.duration ? formatDuration(file.duration) : ''}
                            </div>
                          )}

                          {file.fileType === 'photo' && onUpdateFile && (
                            <button
                              type="button"
                              aria-label={t('photoEditor.editPhoto', 'Редактировать фото')}
                              onClick={() => setEditingPhotoIdx(idx)}
                              className={`absolute top-1.5 ${onRemoveFile ? 'right-8' : 'right-1.5'} w-6 h-6 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center transition-colors z-10`}
                              style={{ border: 'none', cursor: 'pointer' }}
                            >
                              <Pencil size={12} />
                            </button>
                          )}

                          {onRemoveFile && (
                            <button
                              type="button"
                              aria-label={t('common.delete', 'Удалить')}
                              onClick={() => onRemoveFile(idx)}
                              className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center transition-colors z-10"
                              style={{ border: 'none', cursor: 'pointer' }}
                            >
                              <X size={13} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )
              ) : (
                <div className="flex flex-col gap-2 w-full">
                  {files.map((file, idx) => {
                    const isAudio = file.fileType === 'audio';
                    const isPhotoOrVideo = file.fileType === 'photo' || file.fileType === 'video';

                    return (
                      <div
                        key={idx}
                        className="flex items-center gap-3 py-1 px-0 bg-transparent relative"
                      >
                        <div className="w-10 h-10 flex-shrink-0 rounded-md overflow-hidden flex items-center justify-center bg-[var(--surface-muted,rgba(255,255,255,0.06))]">
                          {isAudio ? (
                            <AudioModalItemCover file={file} />
                          ) : isPhotoOrVideo && file.preview ? (
                            <img
                              src={file.preview}
                              alt={file.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <FileText size={20} style={{ color: 'var(--accent-color, #9b7dd4)' }} />
                          )}
                        </div>
                        <div className="flex-1 min-w-0 flex flex-col justify-center">
                          <div className="text-[13.5px] font-semibold text-[var(--text-main)] truncate leading-snug select-text cursor-text">
                            {isAudio && file.audioMetadata?.title
                              ? `${file.audioMetadata.artist ? `${file.audioMetadata.artist} – ` : ''}${file.audioMetadata.title}`
                              : file.name}
                          </div>
                          <div className="text-[12px] text-[var(--text-dim)] font-normal mt-0.5 tabular-nums">
                            {formatFileSize(file.sizeMb)}
                            {file.uploading && ` • ${(file.uploadedMb / file.sizeMb * 100).toFixed(0)}%`}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 text-[var(--text-dim)] relative">
                          <button
                            type="button"
                            aria-label={t('common.menu', 'Меню')}
                            onClick={(e) => {
                              e.stopPropagation();
                              setItemMenuIdx(itemMenuIdx === idx ? null : idx);
                            }}
                            style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: '4px' }}
                          >
                            <MoreVertical size={16} />
                          </button>
                          {file.fileType === 'photo' && onUpdateFile && (
                            <button
                              type="button"
                              aria-label={t('photoEditor.editPhoto', 'Редактировать фото')}
                              onClick={() => setEditingPhotoIdx(idx)}
                              className={`absolute top-1.5 ${onRemoveFile ? 'right-8' : 'right-1.5'} w-6 h-6 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center transition-colors z-10`}
                              style={{ border: 'none', cursor: 'pointer' }}
                            >
                              <Pencil size={12} />
                            </button>
                          )}

                          {onRemoveFile && (
                            <button
                              type="button"
                              aria-label={t('common.delete', 'Удалить')}
                              onClick={() => onRemoveFile(idx)}
                              style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: '4px' }}
                            >
                              <X size={16} />
                            </button>
                          )}

                          {itemMenuIdx === idx && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              style={{
                                position: 'absolute',
                                top: '28px',
                                right: '0px',
                                minWidth: '170px',
                                backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.94))',
                                borderRadius: '10px',
                                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
                                padding: '4px',
                                zIndex: 70,
                                display: 'flex',
                                flexDirection: 'column',
                              }}
                            >
                              {allPhotosOrVideos && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAsFile(false);
                                    setItemMenuIdx(null);
                                  }}
                                  className="tg-btn-menu-item flex items-center gap-2 px-2.5 py-1.5 rounded-[7px] text-[13px] text-[var(--text-main)]"
                                  style={{ background: 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer' }}
                                >
                                  <ImageIcon size={15} />
                                  <span>{t('chatWindow.compress_images', 'Сжать изображения')}</span>
                                </button>
                              )}
                              {file.fileType === 'photo' && onUpdateFile && (
                            <button
                              type="button"
                              aria-label={t('photoEditor.editPhoto', 'Редактировать фото')}
                              onClick={() => setEditingPhotoIdx(idx)}
                              className={`absolute top-1.5 ${onRemoveFile ? 'right-8' : 'right-1.5'} w-6 h-6 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center transition-colors z-10`}
                              style={{ border: 'none', cursor: 'pointer' }}
                            >
                              <Pencil size={12} />
                            </button>
                          )}

                          {onRemoveFile && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setItemMenuIdx(null);
                                    onRemoveFile(idx);
                                  }}
                                  className="tg-btn-menu-item flex items-center gap-2 px-2.5 py-1.5 rounded-[7px] text-[13px] text-[#ff595a]"
                                  style={{ background: 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer' }}
                                >
                                  <Trash2 size={15} />
                                  <span>{t('common.delete', 'Удалить')}</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {(allPhotosOrVideos || files.length > 1) && (
              <div className="flex flex-col gap-1.5 pt-3 pb-1">
                {allPhotosOrVideos && (
                  <TDesktopCheckbox
                    checked={asFile}
                    label={t('chatWindow.send_as_file', 'Отправить как файл')}
                    onToggle={() => setAsFile((v) => !v)}
                  />
                )}
                {files.length > 1 && (
                  <TDesktopCheckbox
                    checked={group}
                    label={t('chatWindow.group_files', 'Группировать')}
                    onToggle={() => setGroup((v) => !v)}
                  />
                )}
                {wayChanged && (
                  <TDesktopCheckbox
                    checked={rememberChoice}
                    label={t('chatWindow.remember_choice', 'Запомнить выбор')}
                    onToggle={() => setRememberChoice((v) => !v)}
                  />
                )}
              </div>
            )}

            <div className="relative pt-3">
              <div
                style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  color: 'var(--accent-color, #9b7dd4)',
                  marginBottom: '2px',
                }}
              >
                {t('chatWindow.caption_label', 'Подпись')}
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  gap: '6px',
                  borderBottom: '2px solid var(--accent-color, #9b7dd4)',
                  paddingBottom: '4px',
                }}
              >
                <textarea
                  ref={captionRef}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  aria-label={t('chatWindow.caption_label', 'Подпись')}
                  className="w-full bg-transparent border-none outline-none resize-none text-[14px] text-[var(--text-main)] select-text cursor-text leading-snug py-0.5"
                  style={{
                    minHeight: '24px',
                    maxHeight: '96px',
                    userSelect: 'text',
                    WebkitUserSelect: 'text',
                  }}
                  rows={1}
                />
                <button
                  ref={emojiBtnRef}
                  type="button"
                  aria-label={t('chatWindow.emoji', 'Эмодзи')}
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowEmojiPicker((v) => !v);
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: showEmojiPicker ? 'var(--accent-color, #9b7dd4)' : 'var(--text-dim, #9ca3af)',
                    padding: '3px',
                    borderRadius: '50%',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    transition: 'color 0.14s ease',
                  }}
                >
                  <Smile size={21} />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-4">
              <button
                type="button"
                onClick={onAddFiles}
                aria-label={t('chatWindow.add_more', 'Добавить')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--accent-color, #9b7dd4)',
                  fontWeight: 600,
                  fontSize: '14px',
                  cursor: 'pointer',
                  padding: '6px 10px',
                  marginLeft: '-10px',
                  borderRadius: '8px',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = 'color-mix(in srgb, var(--accent-color, #9b7dd4) 12%, transparent)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'transparent';
                }}
              >
                {t('chatWindow.add_more', 'Добавить')}
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label={t('common.cancel', 'Отмена')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--accent-color, #9b7dd4)',
                    fontWeight: 600,
                    fontSize: '14px',
                    cursor: 'pointer',
                    padding: '6px 12px',
                    borderRadius: '8px',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = 'color-mix(in srgb, var(--accent-color, #9b7dd4) 12%, transparent)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = 'transparent';
                  }}
                >
                  {t('common.cancel', 'Отмена')}
                </button>
                <button
                  type="button"
                  onClick={handleSend}
                  disabled={isSending || files.length === 0}
                  aria-label={t('common.send', 'Отправить')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--accent-color, #9b7dd4)',
                    fontWeight: 600,
                    fontSize: '14px',
                    cursor: isSending || files.length === 0 ? 'not-allowed' : 'pointer',
                    opacity: isSending || files.length === 0 ? 0.45 : 1,
                    padding: '6px 12px',
                    marginRight: '-8px',
                    borderRadius: '8px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                  onMouseEnter={(e) => {
                    if (!isSending && files.length > 0) {
                      e.currentTarget.style.backgroundColor = 'color-mix(in srgb, var(--accent-color, #9b7dd4) 12%, transparent)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = 'transparent';
                  }}
                >
                  {isSending ? (
                    <>
                      <MD3CircularSpinner size="small" color="var(--accent-color, #9b7dd4)" />
                      <span>{t('common.sending', 'Отправка...')}</span>
                    </>
                  ) : (
                    <span>{t('common.send', 'Отправить')}</span>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  const emojiPortal =
    isOpen && showEmojiPicker && typeof document !== 'undefined'
      ? createPortal(
          <div onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
            <EmojiPicker
              onSelect={(emoji: string) => {
                setCaption((prev) => prev + emoji);
              }}
              onBackspace={() => {
                setCaption((prev) => {
                  const chars = Array.from(prev);
                  chars.pop();
                  return chars.join('');
                });
              }}
              onClose={() => setShowEmojiPicker(false)}
              anchorEl={emojiBtnRef.current}
              anchorMode="button"
              emojiOnly
              recentEmojis={[]}
              onRecentUpdate={() => {}}
              zIndex={1200}
            />
          </div>,
          document.body
        )
      : null;

  if (typeof document !== 'undefined') {
    return (
      <>
        {createPortal(modalContent, document.body)}
        {emojiPortal}
        {editingPhotoIdx !== null && files[editingPhotoIdx] && onUpdateFile && (
          <PhotoEditorModal
            file={files[editingPhotoIdx]}
            isOpen={editingPhotoIdx !== null}
            onClose={() => setEditingPhotoIdx(null)}
            onSave={(updated) => onUpdateFile(editingPhotoIdx, updated)}
          />
        )}
      </>
    );
  }
  return modalContent;
};
