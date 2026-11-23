import catalogData from './animated-emojis-catalog.json';

export type AnimatedEmojiCategory =
  | 'people'
  | 'nature'
  | 'foods'
  | 'activity'
  | 'places'
  | 'objects'
  | 'symbols'
  | 'flags';

export interface AnimatedEmojiItem {
  id: string;
  file: string;
  path: string;
  name: string;
  char: string;
  category: AnimatedEmojiCategory | string;
  keywords: string[];
}

export const ANIMATED_EMOJI_CATEGORIES: { id: AnimatedEmojiCategory; labelKey: string }[] = [
  { id: 'people', labelKey: 'smileys' },
  { id: 'nature', labelKey: 'animals' },
  { id: 'foods', labelKey: 'food' },
  { id: 'activity', labelKey: 'activities' },
  { id: 'places', labelKey: 'travel' },
  { id: 'objects', labelKey: 'objects' },
  { id: 'symbols', labelKey: 'symbols' },
  { id: 'flags', labelKey: 'flags' }
];

const catalog: AnimatedEmojiItem[] = catalogData as AnimatedEmojiItem[];

const byCharMap = new Map<string, AnimatedEmojiItem>();
const byIdMap = new Map<string, AnimatedEmojiItem>();
const byCategoryMap = new Map<string, AnimatedEmojiItem[]>();
const searchCache = new Map<string, AnimatedEmojiItem[]>();

for (const item of catalog) {
  if (item.char) {
    if (!byCharMap.has(item.char)) {
      byCharMap.set(item.char, item);
    }
    const stripped = item.char.replace(/[\uFE0E\uFE0F]/g, '');
    if (stripped && !byCharMap.has(stripped)) {
      byCharMap.set(stripped, item);
    }
  }
  if (item.id && !byIdMap.has(item.id)) {
    byIdMap.set(item.id, item);
  }
  const catList = byCategoryMap.get(item.category);
  if (catList) {
    catList.push(item);
  } else {
    byCategoryMap.set(item.category, [item]);
  }
}

export function getAnimatedEmojis(): AnimatedEmojiItem[] {
  return catalog;
}

export function searchAnimatedEmojis(query: string): AnimatedEmojiItem[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return catalog;
  }
  const cached = searchCache.get(trimmed);
  if (cached) {
    return cached;
  }
  const results = catalog.filter((item) => {
    if (item.name.toLowerCase().includes(trimmed)) return true;
    if (item.char === trimmed) return true;
    for (let i = 0; i < item.keywords.length; i++) {
      if (item.keywords[i].toLowerCase().includes(trimmed)) return true;
    }
    return false;
  });
  if (searchCache.size > 200) {
    searchCache.clear();
  }
  searchCache.set(trimmed, results);
  return results;
}

export function getAnimatedEmojiByChar(char: string): AnimatedEmojiItem | undefined {
  if (!char) return undefined;
  const match = byCharMap.get(char);
  if (match) return match;
  return byCharMap.get(char.replace(/[\uFE0E\uFE0F]/g, ''));
}

export function getAnimatedEmojiById(id: string): AnimatedEmojiItem | undefined {
  return byIdMap.get(id);
}

export function getAnimatedEmojisByCategory(cat: string): AnimatedEmojiItem[] {
  return byCategoryMap.get(cat) || [];
}

export function isAnimatedEmoji(char: string): boolean {
  if (!char) return false;
  return byCharMap.has(char) || byCharMap.has(char.replace(/[\uFE0E\uFE0F]/g, ''));
}
