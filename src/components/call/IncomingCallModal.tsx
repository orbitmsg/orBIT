import { motion, AnimatePresence } from 'framer-motion';
import { useCallStore } from '../../store/useCallStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useChatStore } from '../../store/useChatStore';
import { useTranslation } from 'react-i18next';
import { Avatar } from '../common/Avatar';
import { DeveloperBadge } from '../ui/DeveloperBadge';

export const IncomingCallModal = () => {
  const { t } = useTranslation();
  const incomingCall = useCallStore((state) => state.incomingCall);
  const answerCall = useCallStore((state) => state.answerCall);
  const rejectCall = useCallStore((state) => state.rejectCall);
  const nickname = useAuthStore((s) => s.nickname) || 'YOU';

  const chat = useChatStore((state) =>
    incomingCall ? state.chats.find((c) => c.id === incomingCall.chatId) : null
  );
  const from = chat?.name || incomingCall?.from || '';
  const avatarUrl = chat?.avatarUrl || null;

  if (!incomingCall || chat?.type === 'group') return null;

  const { callType } = incomingCall;

  const handleAnswer = () => {
    answerCall(nickname);
  };

  const handleReject = () => {
    rejectCall();
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm select-none"
        style={{
          userSelect: 'none',
          WebkitUserSelect: 'none',
        }}
      >
        <motion.div
          initial={{ scale: 0.94, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.94, opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="relative w-full max-w-[440px] h-[80vh] max-h-[640px] rounded-2xl overflow-hidden shadow-2xl flex flex-col items-center justify-between isolate"
          style={{
            background: 'linear-gradient(160deg, #1b2432 0%, #141720 100%)',
          }}
        >
          <div
            className="absolute inset-0 z-0 pointer-events-none"
            style={{ transform: 'scale(1.1)' }}
          >
            <Avatar
              src={avatarUrl}
              alt={from}
              className="w-full h-full object-cover pointer-events-none"
              style={{ fontSize: '120px', borderRadius: 0 }}
            />
          </div>
          <div
            className="absolute inset-0 z-[1] pointer-events-none"
            style={{
              background: 'linear-gradient(180deg, rgba(0, 0, 0, 0.36) 0%, rgba(0, 0, 0, 0.14) 45%, rgba(0, 0, 0, 0.56) 100%)',
            }}
          />

          <div
            className="relative z-10 w-full flex flex-col items-center pt-16 pb-8 px-6 text-white select-none"
            style={{
              background: 'linear-gradient(180deg, rgba(0, 0, 0, 0.24) 0%, transparent 100%)',
            }}
          >
            <div className="flex items-center justify-center gap-1.5">
              <h2 className="text-2xl font-semibold tracking-tight text-white text-center drop-shadow-sm">
                {from}
              </h2>
              <DeveloperBadge userId={from} nickname={from} size={22} />
            </div>
            <p className="mt-1.5 text-sm font-medium text-white/85 text-center drop-shadow-sm">
              {callType === 'video' ? t('call.incoming_video_call') : t('call.incoming_audio_call')}
            </p>
          </div>

          <div className="relative z-20 flex items-start justify-center gap-6 pb-6 pt-2">
            <button
              type="button"
              onClick={handleReject}
              aria-label={t('call.reject')}
              className="w-[4.75rem] flex flex-col items-center select-none bg-transparent border-0 p-0 outline-none cursor-pointer group"
            >
              <div
                className="w-14 h-14 rounded-full flex items-center justify-center shadow-lg transition-transform group-hover:brightness-95 active:scale-95"
                style={{
                  backgroundColor: '#ff595a',
                  color: '#ffffff',
                }}
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="26" height="26" className="w-[26px] h-[26px] text-current">
                  <path fill="currentColor" d="m4.51 15.48l2-1.59c.48-.38.76-.96.76-1.57v-2.6c3.02-.98 6.29-.99 9.32 0v2.61c0 .61.28 1.19.76 1.57l1.99 1.58c.8.63 1.94.57 2.66-.15l1.22-1.22c.8-.8.8-2.13-.05-2.88c-6.41-5.66-16.07-5.66-22.48 0c-.85.75-.85 2.08-.05 2.88l1.22 1.22c.71.72 1.85.78 2.65.15" />
                </svg>
              </div>
              <span
                className="mt-1.5 text-xs lowercase text-white text-center"
                style={{ textShadow: '0 1px 2px rgba(0, 0, 0, 0.35)' }}
              >
                {t('call.reject')}
              </span>
            </button>

            <button
              type="button"
              onClick={handleAnswer}
              aria-label={t('call.answer')}
              className="w-[4.75rem] flex flex-col items-center select-none bg-transparent border-0 p-0 outline-none cursor-pointer group"
            >
              <div
                className="w-14 h-14 rounded-full flex items-center justify-center shadow-lg transition-transform group-hover:brightness-95 active:scale-95"
                style={{
                  backgroundColor: '#5CC85E',
                  color: '#ffffff',
                }}
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="26" height="26" className="w-[26px] h-[26px] text-current">
                  <path fill="currentColor" d="m19.23 15.26l-2.54-.29a1.99 1.99 0 0 0-1.64.57l-1.84 1.84a15.05 15.05 0 0 1-6.59-6.59l1.85-1.85c.43-.43.64-1.03.57-1.64l-.29-2.52a2 2 0 0 0-1.99-1.77H5.03c-1.13 0-2.07.94-2 2.07c.53 8.54 7.36 15.36 15.89 15.89c1.13.07 2.07-.87 2.07-2v-1.73c.01-1.01-.75-1.86-1.76-1.98" />
                </svg>
              </div>
              <span
                className="mt-1.5 text-xs lowercase text-white text-center"
                style={{ textShadow: '0 1px 2px rgba(0, 0, 0, 0.35)' }}
              >
                {t('call.answer')}
              </span>
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
