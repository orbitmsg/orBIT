import type { ProfileMusic, ProfileMusicTrack } from '../store/chat/types';
import { useAuthStore } from '../store/useAuthStore';
import { useChatStore } from '../store/useChatStore';
import { broadcastProfileUpdate } from '../components/settings/broadcastProfileUpdate';
import {
  SUPPORTED_AUDIO_EXTENSIONS,
  MAX_PROFILE_MUSIC_SIZE,
  buildMediaPublicId,
} from './staticImageValidation';
import i18n from '../i18n';

export interface CoverThemePalette {
  bg: string;
  patternColor: string;
  badgeBg: string;
  titleColor: string;
  subColor: string;
  pillBg: string;
}

const coverThemeCache = new Map<string, CoverThemePalette | null>();

const makeTrackKey = (t: ProfileMusicTrack): string => `${t.url || ''}::${t.title || ''}`;

export function normalizeProfilePlaylist(music?: ProfileMusic | null): ProfileMusicTrack[] {
  if (!music) return [];
  const rawList: ProfileMusicTrack[] = Array.isArray(music.tracks) && music.tracks.length > 0
    ? music.tracks
    : (music.url ? [music] : []);
  const result: ProfileMusicTrack[] = [];
  const seen = new Set<string>();
  for (const item of rawList) {
    if (!item || !item.url) continue;
    const dedupe = makeTrackKey(item);
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    result.push({
      id: item.id || `pm_${result.length}_${item.url.slice(-10)}`,
      url: item.url,
      title: item.title || 'Track',
      artist: item.artist ?? null,
      duration: item.duration || 0,
      size: item.size,
      cover: item.cover ?? null,
      key: item.key ?? null,
      mime: item.mime ?? null,
    });
  }
  if (music.url && !seen.has(makeTrackKey(music))) {
    result.unshift({
      id: music.id || `pm_main_${music.url.slice(-10)}`,
      url: music.url,
      title: music.title || 'Track',
      artist: music.artist ?? null,
      duration: music.duration || 0,
      size: music.size,
      cover: music.cover ?? null,
      key: music.key ?? null,
      mime: music.mime ?? null,
    });
  }
  return result;
}

export function buildProfileMusicPayload(tracks: ProfileMusicTrack[]): ProfileMusic | null {
  const clean = tracks.filter((t) => t && t.url);
  if (clean.length === 0) return null;
  const primary = clean[0];
  return {
    id: primary.id,
    url: primary.url,
    title: primary.title,
    artist: primary.artist ?? null,
    duration: primary.duration || 0,
    size: primary.size,
    cover: primary.cover ?? null,
    key: primary.key ?? null,
    mime: primary.mime ?? null,
    tracks: clean,
  };
}

export async function shrinkCoverDataUrl(dataUrl?: string | null): Promise<string | null> {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  if (!dataUrl.startsWith('data:image/') || dataUrl.length < 24000) return dataUrl;
  try {
    const img = new Image();
    img.src = dataUrl;
    await new Promise<void>((resolve) => {
      img.onload = () => resolve();
      img.onerror = () => resolve();
    });
    if (!img.width || !img.height) return dataUrl;
    const size = 160;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, size, size);
    const compact = canvas.toDataURL('image/jpeg', 0.8);
    return compact.length < dataUrl.length ? compact : dataUrl;
  } catch {
    return dataUrl;
  }
}

export async function extractCoverThemeColor(
  coverUrl?: string | null,
  isLightTheme = false
): Promise<CoverThemePalette | null> {
  if (!coverUrl || typeof coverUrl !== 'string') return null;
  const cacheKey = `${isLightTheme ? 'light' : 'dark'}::${coverUrl}`;
  if (coverThemeCache.has(cacheKey)) {
    return coverThemeCache.get(cacheKey) ?? null;
  }

  try {
    const img = new Image();
    if (!coverUrl.startsWith('data:') && !coverUrl.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    const loaded = await new Promise<boolean>((resolve) => {
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = coverUrl;
      if (img.complete && img.naturalWidth > 0) resolve(true);
    });
    if (!loaded || !img.naturalWidth || !img.naturalHeight) {
      coverThemeCache.set(cacheKey, null);
      return null;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      coverThemeCache.set(cacheKey, null);
      return null;
    }
    ctx.drawImage(img, 0, 0, 16, 16);
    const data = ctx.getImageData(0, 0, 16, 16).data;

    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let wSum = 0;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 80) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max > 0 ? (max - min) / max : 0;
      const weight = 0.5 + sat * 2.0;
      rSum += r * weight;
      gSum += g * weight;
      bSum += b * weight;
      wSum += weight;
    }

    if (wSum <= 0) {
      coverThemeCache.set(cacheKey, null);
      return null;
    }

    let rAvg = rSum / wSum;
    let gAvg = gSum / wSum;
    let bAvg = bSum / wSum;

    const luma = 0.2126 * rAvg + 0.7152 * gAvg + 0.0722 * bAvg;

    if (isLightTheme) {
      if (luma > 0 && luma < 90) {
        const boost = 110 / luma;
        rAvg = Math.min(255, rAvg * boost);
        gAvg = Math.min(255, gAvg * boost);
        bAvg = Math.min(255, bAvg * boost);
      } else if (luma > 205) {
        const factor = 175 / luma;
        rAvg *= factor;
        gAvg *= factor;
        bAvg *= factor;
      }

      const r = Math.max(216, Math.min(248, Math.round(rAvg * 0.24 + 255 * 0.76)));
      const g = Math.max(216, Math.min(248, Math.round(gAvg * 0.24 + 255 * 0.76)));
      const b = Math.max(216, Math.min(248, Math.round(bAvg * 0.24 + 255 * 0.76)));

      const pr = Math.max(0, Math.round(rAvg * 0.65));
      const pg = Math.max(0, Math.round(gAvg * 0.65));
      const pb = Math.max(0, Math.round(bAvg * 0.65));

      const tr = Math.max(12, Math.min(48, Math.round(rAvg * 0.16 + 14)));
      const tg = Math.max(12, Math.min(48, Math.round(gAvg * 0.16 + 14)));
      const tb = Math.max(12, Math.min(48, Math.round(bAvg * 0.16 + 18)));

      const palette: CoverThemePalette = {
        bg: `rgb(${r}, ${g}, ${b})`,
        patternColor: `rgba(${pr}, ${pg}, ${pb}, 0.14)`,
        badgeBg: `rgba(${tr}, ${tg}, ${tb}, 0.12)`,
        titleColor: `rgb(${tr}, ${tg}, ${tb})`,
        subColor: `rgba(${tr}, ${tg}, ${tb}, 0.68)`,
        pillBg: `rgba(${tr}, ${tg}, ${tb}, 0.09)`,
      };
      coverThemeCache.set(cacheKey, palette);
      return palette;
    }

    if (luma > 135) {
      const factor = 105 / luma;
      rAvg *= factor;
      gAvg *= factor;
      bAvg *= factor;
    } else if (luma < 42 && luma > 0) {
      const boost = 56 / luma;
      rAvg = Math.min(255, rAvg * boost);
      gAvg = Math.min(255, gAvg * boost);
      bAvg = Math.min(255, bAvg * boost);
    }

    const r = Math.max(24, Math.min(185, Math.round(rAvg * 0.78 + 26 * 0.22)));
    const g = Math.max(24, Math.min(185, Math.round(gAvg * 0.78 + 24 * 0.22)));
    const b = Math.max(24, Math.min(185, Math.round(bAvg * 0.78 + 28 * 0.22)));

    const pr = Math.min(255, r + 44);
    const pg = Math.min(255, g + 44);
    const pb = Math.min(255, b + 44);

    const palette: CoverThemePalette = {
      bg: `rgb(${r}, ${g}, ${b})`,
      patternColor: `rgba(${pr}, ${pg}, ${pb}, 0.22)`,
      badgeBg: `rgba(${pr}, ${pg}, ${pb}, 0.34)`,
      titleColor: '#ffffff',
      subColor: 'rgba(255, 255, 255, 0.72)',
      pillBg: 'rgba(255, 255, 255, 0.14)',
    };
    coverThemeCache.set(cacheKey, palette);
    return palette;
  } catch {
    coverThemeCache.set(cacheKey, null);
    return null;
  }
}

export async function syncUpdatedProfilePlaylist(tracks: ProfileMusicTrack[]): Promise<ProfileMusic | null> {
  const payload = buildProfileMusicPayload(tracks);
  useAuthStore.getState().setProfileMusic(payload);
  await broadcastProfileUpdate(
    payload
      ? { profileMusic: payload }
      : { profileMusic: null, clearedFields: ['profileMusic'] }
  );
  return payload;
}

export async function addTrackToMyProfilePlaylist(track: ProfileMusicTrack): Promise<ProfileMusic | null> {
  const current = normalizeProfilePlaylist(useAuthStore.getState().profileMusic);
  const compactCover = await shrinkCoverDataUrl(track.cover);
  const prepared: ProfileMusicTrack = {
    ...track,
    id: track.id || `pm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    cover: compactCover,
  };
  const key = makeTrackKey(prepared);
  const nextTracks = [prepared, ...current.filter((t) => makeTrackKey(t) !== key)];
  return syncUpdatedProfilePlaylist(nextTracks);
}

export async function removeTrackFromMyProfilePlaylist(index: number): Promise<ProfileMusic | null> {
  const current = normalizeProfilePlaylist(useAuthStore.getState().profileMusic);
  const nextTracks = current.filter((_, i) => i !== index);
  return syncUpdatedProfilePlaylist(nextTracks);
}

export async function setPrimaryTrackInMyProfilePlaylist(index: number): Promise<ProfileMusic | null> {
  const current = normalizeProfilePlaylist(useAuthStore.getState().profileMusic);
  if (index <= 0 || index >= current.length) return useAuthStore.getState().profileMusic;
  const target = current[index];
  const nextTracks = [target, ...current.filter((_, i) => i !== index)];
  return syncUpdatedProfilePlaylist(nextTracks);
}

export async function pickAndAddTrackToMyProfile(): Promise<{ ok: boolean; reason?: 'too_large' | 'cancelled' | 'error' }> {
  try {
    const raw = await window.orbita?.pickFile?.(SUPPORTED_AUDIO_EXTENSIONS);
    if (!raw) return { ok: false, reason: 'cancelled' };
    const filePath = Array.isArray(raw) ? raw[0] : raw;
    if (!filePath) return { ok: false, reason: 'cancelled' };
    const sizeBytes = await window.orbita.getFileSize(filePath);
    if (sizeBytes > MAX_PROFILE_MUSIC_SIZE) {
      alert(i18n.t('profile.music_too_large_10mb', 'Размер трека не должен превышать 15 МБ'));
      return { ok: false, reason: 'too_large' };
    }
    const meta = await window.orbita.getAudioMetadata(filePath);
    const myCode = useChatStore.getState().myCode;
    const userId = useAuthStore.getState().userId;
    const publicId = buildMediaPublicId('music', myCode || userId);
    const uploadRes = await window.orbita.uploadMedia(filePath, publicId);
    if (!uploadRes?.success || !uploadRes.secure_url) {
      return { ok: false, reason: 'error' };
    }
    const track: ProfileMusicTrack = {
      id: `pm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      url: uploadRes.secure_url,
      title: meta?.title || filePath.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') || 'Track',
      artist: meta?.artist || null,
      duration: meta?.duration || 0,
      size: sizeBytes,
      cover: await shrinkCoverDataUrl(meta?.cover || null),
    };
    await addTrackToMyProfilePlaylist(track);
    return { ok: true };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
