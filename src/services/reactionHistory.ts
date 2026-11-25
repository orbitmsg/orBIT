import { sqliteStorage } from './sqliteStorage';
import { getAnimatedEmojiByChar, getAnimatedEmojiById } from '../lib/animated-emojis';
import { getEmojiByChar } from '../lib/emoji-data';

export const DEFAULT_QUICK_REACTIONS: string[] = ['❤️', '👍', '🔥', '🥰', '👏', '😁', '🥳'];
export const QUICK_REACTIONS = DEFAULT_QUICK_REACTIONS;

export const CURATED_REACTIONS: string[] = [
  '❤️', '👍', '👎', '🔥', '🥰', '👏', '😁',
  '🥳', '🤯', '😱', '🤬', '😢', '🤩', '🤮',
  '💩', '🙏', '👌', '🕊', '🤡', '🥱', '🥴',
  '😍', '🐳', '❤️‍🔥', '🌚', '💯', '🤣', '⚡',
  '🏆', '💔', '🤨', '😐', '🍾', '😈', '😴',
  '😭', '🤓', '👻', '👀', '🙈', '😇', '🤝',
];

const CURATED_BY_STRIPPED = new Map<string, string>();
for (const c of CURATED_REACTIONS) {
  CURATED_BY_STRIPPED.set(c, c);
  CURATED_BY_STRIPPED.set(c.replace(/[\uFE0E\uFE0F]/g, ''), c);
}

const LEGACY_REACTION_MAP: Record<string, string> = {
  '🎉': '🥳',
};

export const normalizeReactionChar = (char: string): string | null => {
  if (!char) return null;
  const mapped = LEGACY_REACTION_MAP[char] || char;
  return CURATED_BY_STRIPPED.get(mapped) || CURATED_BY_STRIPPED.get(mapped.replace(/[\uFE0E\uFE0F]/g, '')) || null;
};

const REACTION_FREQUENCY_KEY = 'orbita_reaction_frequency_v2';
const LEGACY_FREQUENT_KEY = 'orbita-frequent-reactions';
const LEGACY_RECENT_KEY = 'orbita-recent-reactions';

export interface ReactionUsageEntry {
  count: number;
  lastUsed: number;
}

export const resolveToChar = (item: string): string => {
  if (!item) return item;
  const byId = getAnimatedEmojiById(item);
  if (byId?.char) return byId.char;
  const byChar = getAnimatedEmojiByChar(item);
  if (byChar?.char) return byChar.char;
  const em = getEmojiByChar(item);
  if (em?.char) return em.char;
  return item;
};

let usageMapCache: Record<string, ReactionUsageEntry> = {};
let frequentListCache: string[] = [...CURATED_REACTIONS];
let isLoaded = false;
let loadPromise: Promise<string[]> | null = null;
const listeners = new Set<(list: string[]) => void>();

const buildFrequentList = (map: Record<string, ReactionUsageEntry>): string[] => {
  const sortedUserEmojis = Object.entries(map)
    .sort((a, b) => b[1].count - a[1].count || b[1].lastUsed - a[1].lastUsed)
    .map(([char]) => normalizeReactionChar(resolveToChar(char)))
    .filter((c): c is string => Boolean(c));

  const merged = [
    ...sortedUserEmojis,
    ...CURATED_REACTIONS,
  ];

  return Array.from(new Set(merged)).slice(0, CURATED_REACTIONS.length);
};

export const initReactionHistory = async (): Promise<string[]> => {
  if (isLoaded) return frequentListCache;
  if (!loadPromise) {
    loadPromise = sqliteStorage.getJson<Record<string, ReactionUsageEntry>>(REACTION_FREQUENCY_KEY, {})
      .then((savedMap) => {
        sqliteStorage.remove(LEGACY_FREQUENT_KEY).catch(() => {});
        sqliteStorage.remove(LEGACY_RECENT_KEY).catch(() => {});

        usageMapCache = (savedMap && typeof savedMap === 'object' && !Array.isArray(savedMap)) ? savedMap : {};
        frequentListCache = buildFrequentList(usageMapCache);
        isLoaded = true;
        loadPromise = null;
        listeners.forEach((fn) => fn(frequentListCache));
        return frequentListCache;
      })
      .catch(() => {
        isLoaded = true;
        loadPromise = null;
        return frequentListCache;
      });
  }
  return loadPromise;
};

export const getQuickReactionsSync = (): string[] => {
  return frequentListCache.slice(0, 7);
};

export const getAllFrequentReactionsSync = (): string[] => {
  return frequentListCache;
};

export const recordReactionUsage = (rawEmoji: string): string[] => {
  const resolved = resolveToChar(rawEmoji);
  const char = normalizeReactionChar(resolved) || resolved;
  if (!char) return frequentListCache;

  const current = usageMapCache[char] || { count: 0, lastUsed: 0 };
  usageMapCache[char] = {
    count: current.count + 1,
    lastUsed: Date.now(),
  };

  frequentListCache = buildFrequentList(usageMapCache);
  sqliteStorage.setJson(REACTION_FREQUENCY_KEY, usageMapCache).catch(() => {});
  listeners.forEach((fn) => fn(frequentListCache));
  return frequentListCache;
};

export const subscribeReactionHistory = (listener: (list: string[]) => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
