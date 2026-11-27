export const MAX_AVATAR_BANNER_SIZE = 5 * 1024 * 1024;
export const MAX_PROFILE_MUSIC_SIZE = 25 * 1024 * 1024;
export const SUPPORTED_AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac', 'ogg', 'opus', 'wav', 'flac'];

export const SUPPORTED_MEDIA_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'webm', 'mov'];

export function isVideoAvatarUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const lower = url.toLowerCase();
  if (lower.startsWith('data:video/') || lower.includes('/video/')) return true;
  const ext = lower.split('.').pop()?.split('?')[0];
  return Boolean(ext && ['mp4', 'mov', 'avi', 'webm', 'mkv', 'm4v'].includes(ext));
}

export function isStaticImageExtension(fileName: string): boolean {
  const ext = fileName.split('.').pop()?.toLowerCase()?.split('?')[0];
  return Boolean(ext && SUPPORTED_MEDIA_EXTENSIONS.includes(ext));
}

export function isAnimatedMedia(src: string): boolean {
  if (!src || typeof src !== 'string') return false;
  const lower = src.toLowerCase();
  if (lower.startsWith('data:image/gif') || lower.startsWith('data:video/')) return true;
  if (lower.includes('/video/')) return true;
  const ext = lower.split('.').pop()?.split('?')[0];
  if (ext && ['gif', 'mp4', 'webm', 'mov'].includes(ext)) return true;

  const base64Index = src.indexOf(',');
  if (base64Index !== -1) {
    const chunk = src.slice(base64Index + 1, base64Index + 16384);
    try {
      const raw = atob(chunk);
      if (raw.startsWith('GIF')) return true;
      if (raw.includes('acTL')) return true;
      if (raw.includes('ANIM')) return true;
    } catch {}
  }
  return false;
}

export function isStaticImageDataUrl(dataUrl: string): boolean {
  if (!dataUrl || typeof dataUrl !== 'string') return false;
  return true;
}

export async function isStaticImageFile(fileOrPath: File | string): Promise<{ ok: boolean; reason?: string }> {
  if (typeof fileOrPath === 'string') {
    if (!isStaticImageExtension(fileOrPath)) {
      return { ok: false, reason: 'format' };
    }
    return { ok: true };
  }

  const ext = fileOrPath.name?.split('.').pop()?.toLowerCase();
  if (!ext || !SUPPORTED_MEDIA_EXTENSIONS.includes(ext)) {
    return { ok: false, reason: 'format' };
  }

  if (fileOrPath.size > MAX_AVATAR_BANNER_SIZE) {
    return { ok: false, reason: 'too_large' };
  }

  return { ok: true };
}

export function getMediaInfoFromDataUrl(dataUrl: string): { ext: string; mime: string } {
  if (!dataUrl || typeof dataUrl !== 'string') return { ext: 'png', mime: 'image/png' };
  const lower = dataUrl.toLowerCase();
  if (lower.startsWith('data:image/gif')) return { ext: 'gif', mime: 'image/gif' };
  if (lower.startsWith('data:video/mp4')) return { ext: 'mp4', mime: 'video/mp4' };
  if (lower.startsWith('data:video/webm')) return { ext: 'webm', mime: 'video/webm' };
  if (lower.startsWith('data:video/quicktime')) return { ext: 'mov', mime: 'video/quicktime' };
  if (lower.startsWith('data:image/webp')) return { ext: 'webp', mime: 'image/webp' };
  if (lower.startsWith('data:image/jpeg') || lower.startsWith('data:image/jpg')) return { ext: 'jpg', mime: 'image/jpeg' };
  if (lower.startsWith('data:image/png')) return { ext: 'png', mime: 'image/png' };

  const base64Index = dataUrl.indexOf(',');
  if (base64Index !== -1) {
    const chunk = dataUrl.slice(base64Index + 1, base64Index + 1024);
    try {
      const raw = atob(chunk);
      if (raw.startsWith('GIF')) return { ext: 'gif', mime: 'image/gif' };
      if (raw.startsWith('\x89PNG')) return { ext: 'png', mime: 'image/png' };
      if (raw.startsWith('\xFF\xD8\xFF')) return { ext: 'jpg', mime: 'image/jpeg' };
      if (raw.includes('ftypmp4') || raw.includes('ftypisom')) return { ext: 'mp4', mime: 'video/mp4' };
    } catch {}
  }

  return { ext: 'png', mime: 'image/png' };
}

export function buildMediaPublicId(
  kind: 'avatar' | 'music' | 'vault' | 'voice' | 'circle',
  ownerCode?: string | null
): string {
  const shortRand = Math.random().toString(36).slice(2, 7);
  const stamp = Date.now().toString(36);
  const safeOwner = ownerCode ? ownerCode.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) : '';
  const tag = safeOwner ? `${safeOwner}_${stamp}_${shortRand}` : `${stamp}_${shortRand}`;
  if (kind === 'avatar') return `avatars/av_${tag}`;
  if (kind === 'music') return `music/track_${tag}`;
  if (kind === 'voice') return `vault/voice_${stamp}_${shortRand}`;
  if (kind === 'circle') return `vault/circle_${stamp}_${shortRand}`;
  return `vault/media_${stamp}_${shortRand}`;
}

export async function compressAvatarDataUrl(
  dataUrl: string
): Promise<{ dataUrl: string; base64: string; ext: string; mime: string }> {
  const { ext, mime } = getMediaInfoFromDataUrl(dataUrl);
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

  if (isAnimatedMedia(dataUrl) || mime.startsWith('video/') || mime === 'image/gif') {
    return { dataUrl, base64, ext, mime };
  }

  try {
    const binaryStr = atob(base64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);

    if (typeof window !== 'undefined' && window.orbita?.compressAvatarNative) {
      const res = await window.orbita.compressAvatarNative(bytes, 512, 88);
      if (res && res.data && res.data.length > 0 && (res.data.length < bytes.length || ext === 'png')) {
        const outBytes = res.data instanceof Uint8Array ? res.data : new Uint8Array(res.data);
        let outBin = '';
        for (let i = 0; i < outBytes.length; i++) outBin += String.fromCharCode(outBytes[i]);
        const outB64 = btoa(outBin);
        const outMime = res.mime || 'image/jpeg';
        const outExt = outMime.includes('webp') ? 'webp' : outMime.includes('png') ? 'png' : 'jpg';
        return {
          dataUrl: `data:${outMime};base64,${outB64}`,
          base64: outB64,
          ext: outExt,
          mime: outMime,
        };
      }
    }
  } catch {}

  return { dataUrl, base64, ext, mime };
}

export async function uploadAvatarDataUrl(
  dataUrl: string,
  ownerCode?: string | null
): Promise<{ url: string | null; dataUrl: string; base64: string; ext: string; mime: string }> {
  const prepared = await compressAvatarDataUrl(dataUrl);
  let uploadedUrl: string | null = null;
  if (typeof window !== 'undefined' && window.orbita?.writeTempFile && window.orbita?.uploadToCloudinary) {
    try {
      const tempPath = await window.orbita.writeTempFile(prepared.base64, prepared.ext);
      if (tempPath) {
        const publicId = buildMediaPublicId('avatar', ownerCode);
        const result = await window.orbita.uploadToCloudinary(tempPath, publicId);
        if (result.success && result.secure_url) {
          uploadedUrl = result.secure_url;
        }
        await window.orbita.deleteTempFile(tempPath);
      }
    } catch {}
  }
  return {
    url: uploadedUrl,
    ...prepared,
  };
}
