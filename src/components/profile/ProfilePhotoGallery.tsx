import React from 'react';
import { useTranslation } from 'react-i18next';
import { Avatar } from '../common/Avatar';
import './ProfilePhotoGallery.css';

const MAX_PHOTO_DASH_COUNT = 30;

interface ProfilePhotoGalleryProps {
  photos: string[];
  currentIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  alt: string;
  onPhotoClick?: (e: React.MouseEvent<HTMLElement>) => void;
  fallbackFontSize?: string;
}

export const ProfilePhotoGallery: React.FC<ProfilePhotoGalleryProps> = ({
  photos,
  currentIndex,
  onChangeIndex,
  alt,
  onPhotoClick,
  fallbackFontSize = '72px',
}) => {
  const { t } = useTranslation();
  const safeIndex = photos.length > 0 ? Math.min(Math.max(0, currentIndex), photos.length - 1) : 0;
  const activeUrl = photos[safeIndex];
  const totalPhotosLength = photos.length;
  const isFirst = totalPhotosLength <= 1 || safeIndex === 0;
  const isLast = totalPhotosLength <= 1 || safeIndex === totalPhotosLength - 1;
  const visibleDashCount = Math.min(totalPhotosLength, MAX_PHOTO_DASH_COUNT);
  const activeDashIndex = safeIndex >= MAX_PHOTO_DASH_COUNT ? MAX_PHOTO_DASH_COUNT - 1 : safeIndex;

  return (
    <div
      className="tg-photo-wrapper"
      onClick={onPhotoClick}
    >
      {totalPhotosLength > 1 && (
        <div className="tg-photo-dashes" aria-hidden="true">
          {Array.from({ length: visibleDashCount }).map((_, i) => (
            <span
              key={i}
              className={`tg-photo-dash ${i === activeDashIndex ? 'tg-photo-dash-current' : ''}`}
            />
          ))}
        </div>
      )}

      <Avatar
        key={activeUrl || 'empty'}
        src={activeUrl}
        alt={alt}
        size={0}
        className="w-full h-full"
        style={{ width: '100%', height: '100%', borderRadius: 0, fontSize: fallbackFontSize }}
      />

      {!isFirst && (
        <button
          type="button"
          className="tg-photo-navigation tg-photo-navigation-prev"
          aria-label={t('common.previous', 'Назад')}
          onClick={(e) => {
            e.stopPropagation();
            onChangeIndex(safeIndex - 1);
          }}
        >
          <svg width="20" height="34" viewBox="0 0 148 256" aria-hidden="true" style={{ filter: 'drop-shadow(0 0 4px rgba(0, 0, 0, 0.5))' }}>
            <path
              fill="#FFFFFF"
              transform="translate(8 8)"
              d="M3.504 128.567l107.81 107.891c4.731 4.724 12.395 4.724 17.138 0 4.73-4.724 4.73-12.396 0-17.12l-99.259-99.331 99.247-99.33c4.73-4.725 4.73-12.397 0-17.133-4.73-4.724-12.407-4.724-17.138 0L3.492 111.434c-4.658 4.675-4.658 12.469.012 17.133z"
            />
          </svg>
        </button>
      )}

      {!isLast && (
        <button
          type="button"
          className="tg-photo-navigation tg-photo-navigation-next"
          aria-label={t('common.next', 'Далее')}
          onClick={(e) => {
            e.stopPropagation();
            onChangeIndex(safeIndex + 1);
          }}
        >
          <svg width="20" height="34" viewBox="0 0 148 256" aria-hidden="true" style={{ filter: 'drop-shadow(0 0 4px rgba(0, 0, 0, 0.5))' }}>
            <path
              fill="#FFFFFF"
              transform="translate(8 8)"
              d="M128.495 111.434L20.685 3.543c-4.73-4.724-12.394-4.724-17.137 0-4.73 4.724-4.73 12.396 0 17.12l99.258 99.331-99.246 99.33c-4.73 4.725-4.73 12.397 0 17.133 4.73 4.724 12.407 4.724 17.137 0l107.81-107.891c4.66-4.675 4.66-12.469-.012-17.132z"
            />
          </svg>
        </button>
      )}
    </div>
  );
};
