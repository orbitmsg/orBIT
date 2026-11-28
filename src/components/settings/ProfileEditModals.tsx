import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { parseBirthday, serializeBirthday, getDaysInMonth, MONTH_FULL_RU, MONTH_FULL_EN } from '../../utils/birthday';
import { useChatStore } from '../../store/useChatStore';
import { aivenRelayService } from '../../services/aivenRelayService';
import { VerticalDrumPicker } from './VerticalDrumPicker';

interface NameEditModalProps {
  open: boolean;
  onClose: () => void;
  currentNickname: string;
  onSave: (newName: string) => void;
}
export const NameEditModal = ({ open, onClose, currentNickname, onSave }: NameEditModalProps) => {
  const { t } = useTranslation();
  const [firstName, setFirstName] = useState((currentNickname || '').trim());
  const [lastName, setLastName] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setFirstName((currentNickname || '').trim());
      setLastName('');
      setError(null);
    }
  }, [open, currentNickname]);

  const handleSave = () => {
    const f = firstName.trim();
    const l = lastName.trim();
    const combined = [f, l].filter(Boolean).join(' ');
    if (combined.length < 1 || combined.length > 32) {
      setError(t('settings.nickname_length_error'));
      return;
    }
    onSave(combined);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 300,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(0, 0, 0, 0.55)',
            backdropFilter: 'none',
            WebkitBackdropFilter: 'none',
            border: 'none',
          }}
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              backgroundColor: 'color-mix(in srgb, var(--bg-secondary, #1e1b2e) 96%, #000)',
              borderRadius: '10px',
              border: 'none',
              padding: '24px',
              width: '100%',
              maxWidth: '380px',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '20px', color: 'var(--text-main)' }}>
              {t('profile.edit_name_title', 'Редактирование имени')}
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ fontSize: '12px', color: 'var(--accent-color, #9b7dd4)', fontWeight: 500, display: 'block', marginBottom: '4px' }}>
                  {t('profile.first_name', 'Имя')}
                </label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder={t('profile.first_name', 'Имя')}
                  autoFocus
                  style={{
                    width: '100%',
                    padding: '8px 4px',
                    borderRadius: '0px',
                    border: 'none',
                    borderBottom: '1.5px solid var(--border-color, rgba(255,255,255,0.15))',
                    backgroundColor: 'transparent',
                    color: 'var(--text-main, #ffffff)',
                    fontSize: '15px',
                    outline: 'none',
                    boxSizing: 'border-box',
                    transition: 'border-color 0.2s',
                  }}
                  onFocus={(e) => (e.currentTarget.style.borderBottomColor = 'var(--accent-color, #7C3AED)')}
                  onBlur={(e) => (e.currentTarget.style.borderBottomColor = 'var(--border-color, rgba(255,255,255,0.15))')}
                />
              </div>

              <div>
                <label style={{ fontSize: '12px', color: 'var(--text-dim, #8e8e93)', fontWeight: 500, display: 'block', marginBottom: '4px' }}>
                  {t('profile.last_name_optional', 'Фамилия (необязательно)')}
                </label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder={t('profile.last_name', 'Фамилия')}
                  style={{
                    width: '100%',
                    padding: '8px 4px',
                    borderRadius: '0px',
                    border: 'none',
                    borderBottom: '1.5px solid var(--border-color, rgba(255,255,255,0.15))',
                    backgroundColor: 'transparent',
                    color: 'var(--text-main, #ffffff)',
                    fontSize: '15px',
                    outline: 'none',
                    boxSizing: 'border-box',
                    transition: 'border-color 0.2s',
                  }}
                  onFocus={(e) => (e.currentTarget.style.borderBottomColor = 'var(--accent-color, #7C3AED)')}
                  onBlur={(e) => (e.currentTarget.style.borderBottomColor = 'var(--border-color, rgba(255,255,255,0.15))')}
                />
              </div>
            </div>

            {error && <p style={{ color: '#ef4444', fontSize: '12px', marginTop: '12px', marginBottom: 0 }}>{error}</p>}

            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', marginTop: '24px' }}>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.cancel', 'Отмена')}
                style={{
                  padding: '8px 16px',
                  borderRadius: '10px',
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: 'var(--accent-color, #9b7dd4)',
                  cursor: 'pointer',
                  fontSize: '14px',
                  fontWeight: 600,
                }}
              >
                {t('common.cancel', 'Отмена')}
              </button>
              <button
                type="button"
                onClick={handleSave}
                aria-label={t('common.save', 'Сохранить')}
                style={{
                  padding: '8px 16px',
                  borderRadius: '10px',
                  border: 'none',
                  backgroundColor: 'var(--accent-color, #7C3AED)',
                  color: 'var(--accent-on-color, #ffffff)',
                  cursor: 'pointer',
                  fontSize: '14px',
                  fontWeight: 600,
                }}
              >
                {t('common.save', 'Сохранить')}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export const NicknameEditModal = NameEditModal;

interface UsernameEditModalProps {
  open: boolean;
  onClose: () => void;
  currentUsername: string | null;
  onSave: (newUsername: string | null) => void | Promise<void | boolean>;
}

export const UsernameEditModal = ({ open, onClose, currentUsername, onSave }: UsernameEditModalProps) => {
  const { t } = useTranslation();
  const myCode = useChatStore((s) => s.myCode);
  const [value, setValue] = useState(currentUsername || '');
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setValue(currentUsername || '');
      setError(null);
      setStatus('idle');
      setIsSaving(false);
    }
  }, [open, currentUsername]);

  useEffect(() => {
    if (!open) return;
    const raw = value.trim().replace(/^@+/, '').toLowerCase();
    const cur = (currentUsername || '').replace(/^@+/, '').trim().toLowerCase();

    if (!raw || raw === cur) {
      setError(null);
      setStatus('idle');
      return;
    }

    if (raw.length < 5 || raw.length > 32 || !/^[a-zA-Z0-9_]+$/.test(raw)) {
      setStatus('idle');
      return;
    }

    setStatus('checking');
    setError(null);

    const timer = setTimeout(async () => {
      try {
        const available = await aivenRelayService.isUsernameAvailable(raw, myCode);
        if (available) {
          setStatus('available');
          setError(null);
        } else {
          setStatus('taken');
          setError(t('profile.username_taken', 'Это имя пользователя уже занято'));
        }
      } catch {
        setStatus('idle');
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [value, open, currentUsername, myCode, t]);

  const handleSave = async () => {
    if (isSaving) return;
    const raw = value.trim().replace(/^@+/, '').toLowerCase();
    const cur = (currentUsername || '').replace(/^@+/, '').trim().toLowerCase();

    if (!raw) {
      setIsSaving(true);
      try {
        const res = await onSave(null);
        if (res !== false) onClose();
      } catch (err: any) {
        setError(err?.message === 'USERNAME_TAKEN' ? t('profile.username_taken', 'Это имя пользователя уже занято') : t('profile.save_error', 'Не удалось сохранить профиль'));
      } finally {
        setIsSaving(false);
      }
      return;
    }
    if (raw.length < 5) {
      setError(t('profile.username_error_min_length', 'Минимальная длина — 5 символов'));
      return;
    }
    if (raw.length > 32) {
      setError(t('profile.username_error_max_length', 'Максимальная длина — 32 символа'));
      return;
    }
    if (!/^[a-zA-Z0-9_]+$/.test(raw)) {
      setError(t('profile.username_error_invalid_chars', 'Разрешены только буквы латиницы, цифры и знак подчеркивания'));
      return;
    }

    if (raw !== cur) {
      setStatus('checking');
      try {
        const available = await aivenRelayService.isUsernameAvailable(raw, myCode);
        if (!available) {
          setStatus('taken');
          setError(t('profile.username_taken', 'Это имя пользователя уже занято'));
          return;
        }
      } catch {
        setStatus('idle');
        setError(t('profile.save_error', 'Не удалось сохранить профиль'));
        return;
      }
    }

    setIsSaving(true);
    try {
      const res = await onSave(raw);
      if (res !== false) onClose();
    } catch (err: any) {
      if (err?.message === 'USERNAME_TAKEN') {
        setStatus('taken');
        setError(t('profile.username_taken', 'Это имя пользователя уже занято'));
      } else {
        setError(t('profile.save_error', 'Не удалось сохранить профиль'));
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 300,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(0, 0, 0, 0.55)',
            backdropFilter: 'none',
            WebkitBackdropFilter: 'none',
            border: 'none',
          }}
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              backgroundColor: 'var(--bg-secondary)',
              borderRadius: '10px',
              padding: '24px',
              width: '100%',
              maxWidth: '400px',
              boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '16px', color: 'var(--text-main)' }}>
              {t('profile.username_title', 'Имя пользователя')}
            </h3>

            <div>
              <label style={{ fontSize: '12px', color: 'var(--accent-color, #9b7dd4)', fontWeight: 500, display: 'block', marginBottom: '4px' }}>
                @username
              </label>
              <input
                type="text"
                value={value}
                onChange={(e) => {
                  setValue(e.target.value.replace(/^@+/, ''));
                  if (error) setError(null);
                }}
                placeholder={t('profile.username_placeholder', 'username')}
                autoFocus
                style={{
                  width: '100%',
                  padding: '8px 4px',
                  borderRadius: '0px',
                  border: 'none',
                  borderBottom: `1.5px solid ${status === 'taken' || error ? '#ef4444' : status === 'available' ? '#22c55e' : 'var(--border-color, rgba(255,255,255,0.15))'}`,
                  backgroundColor: 'transparent',
                  color: 'var(--text-main, #ffffff)',
                  fontSize: '15px',
                  outline: 'none',
                  boxSizing: 'border-box',
                  transition: 'border-color 0.2s',
                }}
                onFocus={(e) => {
                  if (!error && status !== 'taken' && status !== 'available') {
                    e.currentTarget.style.borderBottomColor = 'var(--accent-color, #7C3AED)';
                  }
                }}
                onBlur={(e) => {
                  if (!error && status !== 'taken' && status !== 'available') {
                    e.currentTarget.style.borderBottomColor = 'var(--border-color, rgba(255,255,255,0.15))';
                  }
                }}
              />
            </div>

            {status === 'checking' && (
              <p style={{ color: 'var(--text-dim, #8e8e93)', fontSize: '12px', marginTop: '8px', marginBottom: 0 }}>
                {t('profile.username_checking', 'Проверка доступности...')}
              </p>
            )}

            {status === 'available' && !error && (
              <p style={{ color: '#22c55e', fontSize: '12px', marginTop: '8px', marginBottom: 0 }}>
                {t('profile.username_available', 'Имя пользователя свободно')}
              </p>
            )}

            {error && <p style={{ color: '#ef4444', fontSize: '12px', marginTop: '8px', marginBottom: 0 }}>{error}</p>}

            <div style={{ fontSize: '13px', color: 'var(--text-dim, #8e8e93)', lineHeight: '1.45', marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <p style={{ margin: 0 }}>
                {t('profile.username_modal_desc', 'Вы можете выбрать публичное имя пользователя. Другие пользователи смогут найти Вас по такому имени и связаться, не зная вашего ID аккаунта.')}
              </p>
              <p style={{ margin: 0, whiteSpace: 'pre-line' }}>
                {t('profile.username_modal_rules', 'Можно использовать символы a-z, 0-9 и _.\nМинимальная длина — 5 символов.')}
              </p>
            </div>

            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', marginTop: '24px' }}>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.cancel', 'Отмена')}
                style={{
                  padding: '8px 16px',
                  borderRadius: '10px',
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: 'var(--accent-color, #9b7dd4)',
                  cursor: 'pointer',
                  fontSize: '14px',
                  fontWeight: 600,
                }}
              >
                {t('common.cancel', 'Отмена')}
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving || status === 'checking' || status === 'taken'}
                aria-label={t('common.save', 'Сохранить')}
                style={{
                  padding: '8px 16px',
                  borderRadius: '10px',
                  border: 'none',
                  backgroundColor: 'var(--accent-color, #7C3AED)',
                  opacity: isSaving || status === 'checking' || status === 'taken' ? 0.45 : 1,
                  color: 'var(--accent-on-color, #ffffff)',
                  cursor: isSaving || status === 'checking' || status === 'taken' ? 'not-allowed' : 'pointer',
                  fontSize: '14px',
                  fontWeight: 600,
                }}
              >
                {t('common.save', 'Сохранить')}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface BirthdayEditModalProps {
  open: boolean;
  onClose: () => void;
  currentBirthday: string | null;
  onSave: (newBirthday: string | null) => void | Promise<void | boolean>;
}

const BIRTHDAY_YEAR_MIN = 1875;
const DRUM_ITEM_HEIGHT = 40;
const DRUM_VISIBLE_COUNT = 5;
const DRUM_PICKER_HEIGHT = DRUM_ITEM_HEIGHT * DRUM_VISIBLE_COUNT;

export const BirthdayEditModal = ({ open, onClose, currentBirthday, onSave }: BirthdayEditModalProps) => {
  const { t, i18n } = useTranslation();
  const nowDate = useMemo(() => new Date(), [open]);
  const nowYear = nowDate.getFullYear();
  const nowMonth = nowDate.getMonth() + 1;
  const nowDay = nowDate.getDate();

  const parsed = useMemo(() => parseBirthday(currentBirthday), [currentBirthday]);
  const maxYear = parsed?.year ? Math.max(nowYear, parsed.year) : nowYear;
  const maxMonthForMaxYear =
    parsed?.year && parsed.year > nowYear
      ? parsed.month
      : parsed?.year === nowYear
        ? Math.max(nowMonth, parsed.month)
        : nowMonth;
  const maxDayForMaxMonth =
    parsed?.year === maxYear && parsed?.month === maxMonthForMaxYear
      ? Math.max(nowDay, parsed.day)
      : maxYear === nowYear && maxMonthForMaxYear === nowMonth
        ? nowDay
        : getDaysInMonth(maxMonthForMaxYear, maxYear);

  const [day, setDay] = useState(parsed?.day || nowDay);
  const [month, setMonth] = useState(parsed?.month || nowMonth);
  const [year, setYear] = useState<number>(parsed?.year || 0);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const yearsCount = maxYear - BIRTHDAY_YEAR_MIN + 2;

  const yearItems = useMemo(() => {
    const arr: string[] = [];
    for (let i = 0; i < yearsCount - 1; i++) {
      arr.push(String(BIRTHDAY_YEAR_MIN + i));
    }
    arr.push('\u2014');
    return arr;
  }, [yearsCount]);

  const monthsCount = year === maxYear ? maxMonthForMaxYear : 12;
  const isRu = i18n.language === 'ru' || i18n.language === 'uk' || i18n.language === 'be';
  const monthNamesAll = isRu ? MONTH_FULL_RU : MONTH_FULL_EN;
  const monthItems = useMemo(() => monthNamesAll.slice(0, monthsCount), [monthNamesAll, monthsCount]);

  const clampedMonth = Math.min(month, monthsCount);
  const maxDays =
    year === maxYear && clampedMonth === maxMonthForMaxYear
      ? maxDayForMaxMonth
      : getDaysInMonth(clampedMonth, year || null);

  const dayItems = useMemo(
    () => Array.from({ length: maxDays }, (_, i) => String(i + 1)),
    [maxDays]
  );

  useEffect(() => {
    if (open) {
      const p = parseBirthday(currentBirthday);
      const nextYear = p?.year || 0;
      const nextMonthsCount = nextYear === maxYear ? maxMonthForMaxYear : 12;
      const nextMonth = Math.min(p?.month || nowMonth, nextMonthsCount);
      const nextMaxDays =
        nextYear === maxYear && nextMonth === maxMonthForMaxYear
          ? maxDayForMaxMonth
          : getDaysInMonth(nextMonth, nextYear || null);
      const nextDay = Math.min(p?.day || nowDay, nextMaxDays);
      setYear(nextYear);
      setMonth(nextMonth);
      setDay(nextDay);
      setError(null);
      setIsSaving(false);
    }
  }, [open, currentBirthday, maxYear, maxMonthForMaxYear, maxDayForMaxMonth, nowMonth, nowDay]);

  useEffect(() => {
    if (month > monthsCount) {
      setMonth(monthsCount);
    }
  }, [month, monthsCount]);

  useEffect(() => {
    if (day > maxDays) {
      setDay(maxDays);
    }
  }, [day, maxDays]);

  const yearsIndex = year >= BIRTHDAY_YEAR_MIN && year <= maxYear ? year - BIRTHDAY_YEAR_MIN : yearsCount - 1;
  const monthsIndex = Math.max(0, Math.min(monthsCount - 1, clampedMonth - 1));
  const daysIndex = Math.max(0, Math.min(maxDays - 1, day - 1));

  const handleSave = async () => {
    if (isSaving) return;
    const validYear = year >= BIRTHDAY_YEAR_MIN && year <= maxYear ? year : null;
    const allowedDays =
      validYear === maxYear && clampedMonth === maxMonthForMaxYear
        ? maxDayForMaxMonth
        : getDaysInMonth(clampedMonth, validYear);
    const validDay = Math.min(day, allowedDays);
    if (clampedMonth < 1 || clampedMonth > monthsCount || validDay < 1 || validDay > allowedDays) {
      setError(t('profile.birthday_invalid_date', 'Некорректная дата'));
      return;
    }
    const serialized = serializeBirthday(validDay, clampedMonth, validYear);
    setIsSaving(true);
    setError(null);
    try {
      const res = await onSave(serialized);
      if (res !== false) onClose();
    } catch {
      setError(t('profile.save_error', 'Не удалось сохранить профиль'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setError(null);
    try {
      const res = await onSave(null);
      if (res !== false) onClose();
    } catch {
      setError(t('profile.save_error', 'Не удалось сохранить профиль'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 300,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(0, 0, 0, 0.55)',
            backdropFilter: 'none',
            WebkitBackdropFilter: 'none',
            border: 'none',
          }}
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.14, ease: 'easeOut' }}
            style={{
              backgroundColor: 'color-mix(in srgb, var(--bg-secondary, #1e1b2e) 96%, #000)',
              borderRadius: '12px',
              border: 'none',
              padding: '20px 22px 16px',
              width: '100%',
              maxWidth: '356px',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.55)',
              userSelect: 'none',
              WebkitUserSelect: 'none',
              boxSizing: 'border-box',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 10px 2px', color: 'var(--text-main)' }}>
              {t('profile.birthday_title', 'День рождения')}
            </h3>

            <div
              style={{
                position: 'relative',
                height: `${DRUM_PICKER_HEIGHT}px`,
                width: '100%',
                display: 'flex',
                alignItems: 'stretch',
                marginTop: '4px',
              }}
            >
              <div style={{ flex: '1 1 25%', minWidth: 0 }}>
                <VerticalDrumPicker
                  items={dayItems}
                  valueIndex={daysIndex}
                  onChange={(idx) => {
                    setDay(idx + 1);
                    if (error) setError(null);
                  }}
                  itemHeight={DRUM_ITEM_HEIGHT}
                  visibleCount={DRUM_VISIBLE_COUNT}
                  ariaLabel={t('profile.day', 'День')}
                />
              </div>

              <div style={{ flex: '2 1 50%', minWidth: 0 }}>
                <VerticalDrumPicker
                  items={monthItems}
                  valueIndex={monthsIndex}
                  onChange={(idx) => {
                    const nextMonth = idx + 1;
                    setMonth(nextMonth);
                    if (error) setError(null);
                  }}
                  itemHeight={DRUM_ITEM_HEIGHT}
                  visibleCount={DRUM_VISIBLE_COUNT}
                  ariaLabel={t('profile.month', 'Месяц')}
                />
              </div>

              <div style={{ flex: '1 1 25%', minWidth: 0 }}>
                <VerticalDrumPicker
                  items={yearItems}
                  valueIndex={yearsIndex}
                  onChange={(idx) => {
                    const nextYear = idx >= yearsCount - 1 ? 0 : BIRTHDAY_YEAR_MIN + idx;
                    setYear(nextYear);
                    if (error) setError(null);
                  }}
                  itemHeight={DRUM_ITEM_HEIGHT}
                  visibleCount={DRUM_VISIBLE_COUNT}
                  ariaLabel={t('profile.year_optional', 'Год')}
                />
              </div>

              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: `${DRUM_PICKER_HEIGHT / 2 - DRUM_ITEM_HEIGHT / 2}px`,
                  height: '2px',
                  backgroundColor: 'var(--accent-color, #9b7dd4)',
                  pointerEvents: 'none',
                }}
              />
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: `${DRUM_PICKER_HEIGHT / 2 + DRUM_ITEM_HEIGHT / 2}px`,
                  height: '2px',
                  backgroundColor: 'var(--accent-color, #9b7dd4)',
                  pointerEvents: 'none',
                }}
              />
            </div>

            {error && <p style={{ color: '#ef4444', fontSize: '12px', marginTop: '10px', marginBottom: 0 }}>{error}</p>}

            <div style={{ display: 'flex', gap: '8px', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px' }}>
              <div>
                {currentBirthday && (
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={isSaving}
                    aria-label={t('common.delete', 'Удалить')}
                    className="tg-btn-menu-item"
                    style={{
                      padding: '8px 14px',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: 'transparent',
                      color: 'var(--accent-color, #9b7dd4)',
                      cursor: isSaving ? 'not-allowed' : 'pointer',
                      opacity: isSaving ? 0.45 : 1,
                      fontSize: '14px',
                      fontWeight: 600,
                    }}
                  >
                    {t('common.delete', 'Удалить')}
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', gap: '4px' }}>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t('common.cancel', 'Отмена')}
                  className="tg-btn-menu-item"
                  style={{
                    padding: '8px 14px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: 'transparent',
                    color: 'var(--accent-color, #9b7dd4)',
                    cursor: 'pointer',
                    fontSize: '14px',
                    fontWeight: 600,
                  }}
                >
                  {t('common.cancel', 'Отмена')}
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving}
                  aria-label={t('common.save', 'Сохранить')}
                  className="tg-btn-menu-item"
                  style={{
                    padding: '8px 14px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: 'transparent',
                    opacity: isSaving ? 0.45 : 1,
                    color: 'var(--accent-color, #9b7dd4)',
                    cursor: isSaving ? 'not-allowed' : 'pointer',
                    fontSize: '14px',
                    fontWeight: 600,
                  }}
                >
                  {t('common.save', 'Сохранить')}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
