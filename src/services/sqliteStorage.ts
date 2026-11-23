export const RECENT_ANIMATED_EMOJIS_KEY = 'orbita-recent-animated-emojis';
export const MAX_RECENT_ANIMATED_EMOJIS = 32;

let recentAnimatedEmojisCache: string[] | null = null;
let recentLoadPromise: Promise<string[]> | null = null;
let recentAnimatedSaveTimeout: ReturnType<typeof setTimeout> | null = null;
let pendingRecentAnimatedList: string[] | null = null;

const scheduleRecentAnimatedSave = (items: string[]) => {
  pendingRecentAnimatedList = items;
  if (recentAnimatedSaveTimeout !== null) {
    clearTimeout(recentAnimatedSaveTimeout);
  }
  recentAnimatedSaveTimeout = setTimeout(() => {
    recentAnimatedSaveTimeout = null;
    if (pendingRecentAnimatedList) {
      const dataToSave = pendingRecentAnimatedList;
      pendingRecentAnimatedList = null;
      sqliteStorage.setJson(RECENT_ANIMATED_EMOJIS_KEY, dataToSave).catch((err) => {
        console.error(`[sqliteStorage] Failed to save ${RECENT_ANIMATED_EMOJIS_KEY}:`, err);
      });
    }
  }, 300);
};

export const getRecentAnimatedEmojis = async (): Promise<string[]> => {
  if (recentAnimatedEmojisCache !== null) {
    return recentAnimatedEmojisCache;
  }
  if (!recentLoadPromise) {
    recentLoadPromise = sqliteStorage.getJson<string[]>(RECENT_ANIMATED_EMOJIS_KEY, []).then((loaded) => {
      const sanitized = Array.isArray(loaded) ? loaded.slice(0, MAX_RECENT_ANIMATED_EMOJIS) : [];
      recentAnimatedEmojisCache = sanitized;
      recentLoadPromise = null;
      return sanitized;
    }).catch(() => {
      recentLoadPromise = null;
      recentAnimatedEmojisCache = recentAnimatedEmojisCache ?? [];
      return recentAnimatedEmojisCache;
    });
  }
  return recentLoadPromise;
};

export const getRecentAnimatedEmojisSync = (): string[] => {
  return recentAnimatedEmojisCache ? [...recentAnimatedEmojisCache] : [];
};

export const saveRecentAnimatedEmojis = (items: string[]): void => {
  const sanitized = Array.from(new Set(items)).slice(0, MAX_RECENT_ANIMATED_EMOJIS);
  recentAnimatedEmojisCache = sanitized;
  scheduleRecentAnimatedSave(sanitized);
};

export const addRecentAnimatedEmoji = async (emojiOrId: string): Promise<string[]> => {
  if (!emojiOrId) return getRecentAnimatedEmojis();
  const current = await getRecentAnimatedEmojis();
  const next = [emojiOrId, ...current.filter((item) => item !== emojiOrId)].slice(0, MAX_RECENT_ANIMATED_EMOJIS);
  recentAnimatedEmojisCache = next;
  scheduleRecentAnimatedSave(next);
  return next;
};

export const pushRecentAnimatedEmoji = (emojiOrId: string): string[] => {
  if (!emojiOrId) return recentAnimatedEmojisCache || [];
  const current = recentAnimatedEmojisCache ? [...recentAnimatedEmojisCache] : [];
  const next = [emojiOrId, ...current.filter((item) => item !== emojiOrId)].slice(0, MAX_RECENT_ANIMATED_EMOJIS);
  recentAnimatedEmojisCache = next;
  scheduleRecentAnimatedSave(next);
  return next;
};

export const flushRecentAnimatedEmojis = async (): Promise<void> => {
  if (recentAnimatedSaveTimeout !== null) {
    clearTimeout(recentAnimatedSaveTimeout);
    recentAnimatedSaveTimeout = null;
  }
  if (pendingRecentAnimatedList !== null) {
    const list = pendingRecentAnimatedList;
    pendingRecentAnimatedList = null;
    await sqliteStorage.setJson(RECENT_ANIMATED_EMOJIS_KEY, list);
  }
};

export const sqliteStorage = {
  RECENT_ANIMATED_EMOJIS_KEY,
  MAX_RECENT_ANIMATED_EMOJIS,

  async get(key: string): Promise<string | null> {
    if (typeof window !== 'undefined' && (window as any).orbita?.storageGet) {
      try {
        const val = await (window as any).orbita.storageGet(key);
        if (val !== null && val !== undefined) return val;
      } catch (err) {
        console.error(`[sqliteStorage] Failed to get "${key}":`, err);
      }
    }
    return null;
  },

  async set(key: string, value: string): Promise<void> {
    if (typeof window !== 'undefined' && (window as any).orbita?.storageSet) {
      const res = await (window as any).orbita.storageSet(key, value);
      if (res && typeof res === 'object' && res.ok === false) {
        throw new Error(res.locked ? 'Storage is locked' : (res.error || 'Storage write failed'));
      }
    }
  },

  async remove(key: string): Promise<void> {
    if (typeof window !== 'undefined' && (window as any).orbita?.storageRemove) {
      await (window as any).orbita.storageRemove(key);
    }
  },

  async getJson<T>(key: string, fallback: T): Promise<T> {
    const raw = await this.get(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  },

  async setJson<T>(key: string, data: T): Promise<void> {
    await this.set(key, JSON.stringify(data));
  },

  getRecentAnimatedEmojis,
  getRecentAnimatedEmojisSync,
  saveRecentAnimatedEmojis,
  addRecentAnimatedEmoji,
  pushRecentAnimatedEmoji,
  flushRecentAnimatedEmojis,
};
