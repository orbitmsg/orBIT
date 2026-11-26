import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Video, Upload, X, Send, Square, CircleDot, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface VideoCircleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSendConverted: (result: {
    filePath: string;
    duration: number;
    width: number;
    height: number;
    size: number;
    mime: string;
    thumbnail?: string | null;
    blurPreview?: string | null;
  }) => void;
}

const MAX_CIRCLE_SECONDS = 60;

export const VideoCircleModal: React.FC<VideoCircleModalProps> = ({
  isOpen,
  onClose,
  onSendConverted,
}) => {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'choose' | 'camera' | 'convert'>('choose');
  const [hasCamera, setHasCamera] = useState<boolean>(false);
  const [isCheckingCamera, setIsCheckingCamera] = useState(true);
  const [isRecordingCam, setIsRecordingCam] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [selectedVideoPath, setSelectedVideoPath] = useState<string | null>(null);
  const [selectedVideoPreviewUrl, setSelectedVideoPreviewUrl] = useState<string | null>(null);
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [startSec, setStartSec] = useState<number>(0);
  const [isConverting, setIsConverting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopCameraStream = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {}
    }
    recorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setIsRecordingCam(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      setMode('choose');
      setSelectedVideoPath(null);
      setSelectedVideoPreviewUrl(null);
      setStartSec(0);
      setRecordSeconds(0);
      setIsConverting(false);
      setErrorText(null);
      return;
    }

    let cancelled = false;
    setIsCheckingCamera(true);
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices
        .enumerateDevices()
        .then((devices) => {
          if (cancelled) return;
          const camFound = devices.some((d) => d.kind === 'videoinput');
          setHasCamera(camFound);
          setIsCheckingCamera(false);
        })
        .catch(() => {
          if (!cancelled) {
            setHasCamera(false);
            setIsCheckingCamera(false);
          }
        });
    } else {
      setHasCamera(false);
      setIsCheckingCamera(false);
    }

    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [isOpen, stopCameraStream]);

  const startCameraPreview = async () => {
    setErrorText(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 480 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: true,
      });
      streamRef.current = stream;
      setMode('camera');
      setTimeout(() => {
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = stream;
          liveVideoRef.current.play().catch(() => {});
        }
      }, 40);
    } catch {
      setErrorText(t('videoCircle.camera_unavailable', 'Камера недоступна. Вы можете конвертировать видеофайл в кружок.'));
      setHasCamera(false);
    }
  };

  const startCameraRecording = () => {
    const stream = streamRef.current;
    if (!stream || isRecordingCam) return;
    chunksRef.current = [];
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : 'video/webm';
    const mr = new MediaRecorder(stream, { mimeType: mime });
    recorderRef.current = mr;

    mr.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
    };

    mr.onstop = async () => {
      if (chunksRef.current.length === 0) return;
      const recordedBlob = new Blob(chunksRef.current, { type: 'video/webm' });
      chunksRef.current = [];
      setIsConverting(true);
      try {
        const reader = new FileReader();
        const dataBase64 = await new Promise<string>((resolve) => {
          reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
          reader.readAsDataURL(recordedBlob);
        });
        const conv = await (window as any).orbita?.convertVideoToCircle?.({
          dataBase64,
          extension: 'webm',
          maxDurationSec: MAX_CIRCLE_SECONDS,
        });
        if (conv?.success && conv.filePath) {
          stopCameraStream();
          onSendConverted(conv);
          onClose();
        } else {
          setErrorText(t('videoCircle.convert_failed', 'Не удалось конвертировать видео в кружок'));
        }
      } catch {
        setErrorText(t('videoCircle.convert_failed', 'Не удалось конвертировать видео в кружок'));
      } finally {
        setIsConverting(false);
      }
    };

    mr.start(250);
    setRecordSeconds(0);
    setIsRecordingCam(true);
    timerRef.current = setInterval(() => {
      setRecordSeconds((prev) => {
        if (prev + 1 >= MAX_CIRCLE_SECONDS) {
          stopCameraRecordingAndSend();
          return MAX_CIRCLE_SECONDS;
        }
        return prev + 1;
      });
    }, 1000);
  };

  const stopCameraRecordingAndSend = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecordingCam(false);
  };

  const handlePickVideoFile = async () => {
    setErrorText(null);
    try {
      const raw = await window.orbita?.pickFile?.(['mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v']);
      if (!raw) return;
      const filePath = Array.isArray(raw) ? raw[0] : raw;
      if (!filePath) return;

      const meta = await window.orbita?.getVideoMetadata?.(filePath).catch(() => null);
      const dataUrl = await window.orbita?.readFileAsDataURL?.(filePath).catch(() => null);
      setSelectedVideoPath(filePath);
      setSelectedVideoPreviewUrl(dataUrl || null);
      setVideoDuration(Math.max(1, Math.round(meta?.duration || 0)));
      setStartSec(0);
      setMode('convert');
    } catch {
      setErrorText(t('videoCircle.pick_failed', 'Не удалось открыть видеофайл'));
    }
  };

  const handleConvertAndSend = async () => {
    if (!selectedVideoPath || isConverting) return;
    setIsConverting(true);
    setErrorText(null);
    try {
      const conv = await (window as any).orbita?.convertVideoToCircle?.({
        filePath: selectedVideoPath,
        startSec,
        maxDurationSec: MAX_CIRCLE_SECONDS,
      });
      if (conv?.success && conv.filePath) {
        onSendConverted(conv);
        onClose();
      } else {
        setErrorText(t('videoCircle.convert_failed', 'Не удалось конвертировать видео в кружок'));
      }
    } catch {
      setErrorText(t('videoCircle.convert_failed', 'Не удалось конвертировать видео в кружок'));
    } finally {
      setIsConverting(false);
    }
  };

  const maxStartOffset = Math.max(0, videoDuration - MAX_CIRCLE_SECONDS);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 600,
            backgroundColor: 'rgba(0, 0, 0, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '380px',
              borderRadius: '20px',
              backgroundColor: 'var(--bg-secondary, #212121)',
              padding: '20px',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '16px',
            }}
          >
            <div className="w-full flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CircleDot size={18} style={{ color: 'var(--accent-color, #8774E1)' }} />
                <span className="font-semibold text-[15px] text-[var(--text-main)]">
                  {t('videoCircle.title', 'Видеосообщение (кружок)')}
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.close', 'Закрыть')}
                className="tg-btn-icon w-8 h-8 text-[var(--text-dim)] hover:text-[var(--text-main)]"
                style={{ background: 'transparent', border: 'none' }}
              >
                <X size={18} />
              </button>
            </div>

            {errorText && (
              <div
                className="w-full px-3 py-2 rounded-[12px] text-[12.5px] text-center"
                style={{ backgroundColor: 'rgba(239, 68, 68, 0.15)', color: '#f87171' }}
              >
                {errorText}
              </div>
            )}

            {mode === 'choose' && (
              <div className="w-full flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={handlePickVideoFile}
                  aria-label={t('videoCircle.convert_from_file', 'Конвертировать видео в кружок')}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-[14px] cursor-pointer transition-colors"
                  style={{
                    backgroundColor: 'var(--accent-color, #8774E1)',
                    color: 'var(--accent-on-color, #ffffff)',
                    border: 'none',
                    fontSize: '14px',
                    fontWeight: 600,
                  }}
                >
                  <Upload size={18} />
                  <span>{t('videoCircle.convert_from_file', 'Конвертировать видео в кружок')}</span>
                </button>

                <button
                  type="button"
                  disabled={isCheckingCamera || !hasCamera}
                  onClick={startCameraPreview}
                  aria-label={t('videoCircle.record_with_camera', 'Записать с камеры')}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-[14px] transition-colors"
                  style={{
                    backgroundColor: 'var(--surface-container-soft, rgba(255, 255, 255, 0.08))',
                    color: hasCamera ? 'var(--text-main)' : 'var(--text-dim)',
                    border: 'none',
                    fontSize: '14px',
                    fontWeight: 600,
                    cursor: hasCamera ? 'pointer' : 'not-allowed',
                    opacity: hasCamera ? 1 : 0.5,
                  }}
                >
                  <Video size={18} />
                  <span>
                    {hasCamera
                      ? t('videoCircle.record_with_camera', 'Записать с камеры')
                      : t('videoCircle.no_camera_found', 'Камера не найдена')}
                  </span>
                </button>
              </div>
            )}

            {mode === 'camera' && (
              <>
                <div
                  style={{
                    width: '220px',
                    height: '220px',
                    borderRadius: '50%',
                    overflow: 'hidden',
                    position: 'relative',
                    backgroundColor: '#000',
                    boxShadow: isRecordingCam
                      ? '0 0 0 4px var(--accent-color, #8774E1)'
                      : '0 4px 18px rgba(0, 0, 0, 0.4)',
                  }}
                >
                  <video
                    ref={liveVideoRef}
                    muted
                    playsInline
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      transform: 'scaleX(-1)',
                    }}
                  />
                  {isRecordingCam && (
                    <div
                      style={{
                        position: 'absolute',
                        bottom: '12px',
                        left: '50%',
                        transform: 'translateX(-50%)',
                        padding: '2px 10px',
                        borderRadius: '9999px',
                        backgroundColor: 'rgba(239, 68, 68, 0.85)',
                        color: '#ffffff',
                        fontSize: '12px',
                        fontWeight: 600,
                      }}
                    >
                      0:{recordSeconds.toString().padStart(2, '0')} / 1:00
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  {!isRecordingCam ? (
                    <button
                      type="button"
                      disabled={isConverting}
                      onClick={startCameraRecording}
                      aria-label={t('videoCircle.start_recording', 'Начать запись')}
                      style={{
                        width: '54px',
                        height: '54px',
                        borderRadius: '50%',
                        backgroundColor: '#ef4444',
                        color: '#ffffff',
                        border: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      {isConverting ? <Loader2 size={22} className="animate-spin" /> : <CircleDot size={24} />}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopCameraRecordingAndSend}
                      aria-label={t('videoCircle.stop_and_send', 'Остановить и отправить')}
                      style={{
                        width: '54px',
                        height: '54px',
                        borderRadius: '50%',
                        backgroundColor: 'var(--accent-color, #8774E1)',
                        color: '#ffffff',
                        border: 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <Square size={20} fill="currentColor" />
                    </button>
                  )}
                </div>
              </>
            )}

            {mode === 'convert' && (
              <>
                <div
                  style={{
                    width: '220px',
                    height: '220px',
                    borderRadius: '50%',
                    overflow: 'hidden',
                    position: 'relative',
                    backgroundColor: '#000',
                    boxShadow: '0 4px 18px rgba(0, 0, 0, 0.45)',
                  }}
                >
                  {selectedVideoPreviewUrl && (
                    <video
                      src={selectedVideoPreviewUrl}
                      autoPlay
                      loop
                      muted
                      playsInline
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                      }}
                    />
                  )}
                </div>

                {maxStartOffset > 0 && (
                  <div className="w-full flex flex-col gap-1">
                    <div className="flex justify-between text-[12px] text-[var(--text-dim)]">
                      <span>{t('videoCircle.trim_start', 'Начало фрагмента')}</span>
                      <span>
                        {startSec}s – {Math.min(videoDuration, startSec + MAX_CIRCLE_SECONDS)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={maxStartOffset}
                      value={startSec}
                      onChange={(e) => setStartSec(Number(e.target.value) || 0)}
                      aria-label={t('videoCircle.trim_start', 'Начало фрагмента')}
                      className="w-full accent-[var(--accent-color,#8774E1)]"
                    />
                  </div>
                )}

                <div className="w-full flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isConverting}
                    onClick={handlePickVideoFile}
                    className="flex-1 py-2.5 rounded-[12px] text-[13.5px] font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--surface-container-soft, rgba(255, 255, 255, 0.08))',
                      color: 'var(--text-main)',
                      border: 'none',
                    }}
                  >
                    {t('videoCircle.pick_another', 'Другое видео')}
                  </button>
                  <button
                    type="button"
                    disabled={isConverting}
                    onClick={handleConvertAndSend}
                    className="flex-1 py-2.5 rounded-[12px] text-[13.5px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent-color, #8774E1)',
                      color: 'var(--accent-on-color, #ffffff)',
                      border: 'none',
                    }}
                  >
                    {isConverting ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        <span>{t('videoCircle.converting', 'Конвертация...')}</span>
                      </>
                    ) : (
                      <>
                        <Send size={15} />
                        <span>{t('chatWindow.send', 'Отправить')}</span>
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
