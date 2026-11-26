import React from 'react';
import { useTranslation } from 'react-i18next';
import { TelegramToastView } from './CenterToast';

export const LinkCopiedToast: React.FC<{ isOpen: boolean; message?: string }> = ({
  isOpen,
  message,
}) => {
  const { t } = useTranslation();

  return (
    <TelegramToastView
      isOpen={isOpen}
      toastKey={message || 'link-copied'}
      message={message || t('common.link_copied_toast', 'Ссылка скопирована в буфер обмена.')}
      type="copy"
      zIndex={99999}
    />
  );
};
