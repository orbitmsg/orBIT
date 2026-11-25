export interface StickerItem {
  id: string;
  url: string;
  thumbUrl?: string;
  packId: string;
  name: string;
  tags: string[];
  emoji?: string;
}

export interface StickerPack {
  id: string;
  title: string;
  author?: string;
  avatarUrl: string;
  stickers: StickerItem[];
  animated?: boolean;
}

export interface GifItem {
  id: string;
  url: string;
  previewUrl: string;
  title: string;
  tags: string[];
  reaction?: string;
  aspectRatio?: number;
}

export const GIF_REACTIONS = [
  { emoji: '🕒', label: 'Недавние', key: 'trending' },
  { emoji: '👍', label: 'Класс', key: 'thumbs_up' },
  { emoji: '🤔', label: 'Хм', key: 'thinking' },
  { emoji: '😍', label: 'Любовь', key: 'love' },
  { emoji: '😡', label: 'Злость', key: 'angry' },
  { emoji: '🥳', label: 'Праздник', key: 'party' },
  { emoji: '😂', label: 'Смех', key: 'laugh' },
  { emoji: '😮', label: 'Шок', key: 'shock' },
  { emoji: '🙄', label: 'Мда', key: 'eyeroll' },
  { emoji: '😎', label: 'Круто', key: 'cool' },
  { emoji: '👎', label: 'Дизлайк', key: 'dislike' },
];

export const GIF_ITEMS: GifItem[] = [
  {
    id: 'rock_eyebrow',
    url: 'https://media.giphy.com/media/26AHONQ79FdWZhAI0/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/26AHONQ79FdWZhAI0/200w.mp4',
    title: 'The Rock Eyebrow',
    tags: ['rock', 'скала', 'бровь', 'eyebrow', 'meme', 'мем', 'shock', 'шок', 'взгляд'],
    reaction: '😮',
    aspectRatio: 1.33,
  },
  {
    id: 'rock_cool',
    url: 'https://media.giphy.com/media/artj92V8o75VPL7AeQ/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/artj92V8o75VPL7AeQ/200w.mp4',
    title: 'The Rock Sigma',
    tags: ['rock', 'скала', 'sigma', 'сигма', 'face', 'лицо', 'cool', 'крутой', 'meme'],
    reaction: '😎',
    aspectRatio: 0.9,
  },
  {
    id: 'leo_cheers',
    url: 'https://media.giphy.com/media/g9582DNuQppxC/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/g9582DNuQppxC/200w.mp4',
    title: 'Leonardo Cheers',
    tags: ['leo', 'дикаприо', 'бокал', 'cheers', 'пиво', 'тост', 'за вас', 'drink', 'beer', 'лайк'],
    reaction: '👍',
    aspectRatio: 1.77,
  },
  {
    id: 'laugh_lol',
    url: 'https://media.giphy.com/media/3o72F8t9TDi2xVnxOE/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/3o72F8t9TDi2xVnxOE/200w.mp4',
    title: 'Laughing Man',
    tags: ['laugh', 'смех', 'ржу', 'lol', 'haha', 'хаха', 'ахах', 'funny', 'смешно', 'угарает'],
    reaction: '😂',
    aspectRatio: 1.0,
  },
  {
    id: 'crying_sad',
    url: 'https://media.giphy.com/media/OPU6wzx8JrHna/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/OPU6wzx8JrHna/200w.mp4',
    title: 'Crying Boy',
    tags: ['cry', 'плачет', 'слезы', 'sad', 'грусть', 'печаль', 'tears', 'обидно', 'жалко'],
    reaction: '😭',
    aspectRatio: 1.25,
  },
  {
    id: 'party_dance',
    url: 'https://media.giphy.com/media/xT9IgG50Fb7Mi0prBC/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/xT9IgG50Fb7Mi0prBC/200w.mp4',
    title: 'Party Dance',
    tags: ['party', 'вечеринка', 'туса', 'пляс', 'dance', 'танец', 'ура', 'celebrate', 'праздник'],
    reaction: '🥳',
    aspectRatio: 1.0,
  },
  {
    id: 'kermit_tea',
    url: 'https://media.giphy.com/media/3oKIPnAiaMCws8nOsE/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/3oKIPnAiaMCws8nOsE/200w.mp4',
    title: 'Kermit Tea',
    tags: ['tea', 'чай', 'кермит', 'kermit', 'thinking', 'думаю', 'хм', 'подозрительно', 'judge'],
    reaction: '🤔',
    aspectRatio: 1.33,
  },
  {
    id: 'shocked_blink',
    url: 'https://media.giphy.com/media/l3q2K5jinAlChoCLS/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/l3q2K5jinAlChoCLS/200w.mp4',
    title: 'Blinking Guy',
    tags: ['shock', 'шок', 'моргает', 'blink', 'what', 'что', 'confused', 'непонял', 'офигел'],
    reaction: '😮',
    aspectRatio: 1.0,
  },
  {
    id: 'cat_cute_love',
    url: 'https://media.giphy.com/media/mlvseq9yvZhba/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/mlvseq9yvZhba/200w.mp4',
    title: 'Cute Cat Love',
    tags: ['cat', 'кот', 'котик', 'cute', 'милый', 'love', 'любовь', 'няшка', 'сердечки', 'kitty'],
    reaction: '😍',
    aspectRatio: 1.25,
  },
  {
    id: 'doge_cool',
    url: 'https://media.giphy.com/media/13HgwGsXF0aiGY/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/13HgwGsXF0aiGY/200w.mp4',
    title: 'Doge Cool',
    tags: ['doge', 'доге', 'собака', 'dog', 'cool', 'очки', 'glasses', 'мем', 'крутой'],
    reaction: '😎',
    aspectRatio: 1.0,
  },
  {
    id: 'ronaldo_drink',
    url: 'https://media.giphy.com/media/9Y5BbDSkSTiY8/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/9Y5BbDSkSTiY8/200w.mp4',
    title: 'Ronaldo Drink',
    tags: ['ronaldo', 'роналду', 'вода', 'drink', 'water', 'siu', 'криштиану', 'одобрение', 'лайк'],
    reaction: '👍',
    aspectRatio: 0.8,
  },
  {
    id: 'thumbs_down_no',
    url: 'https://media.giphy.com/media/ISOckXUybVfQ4/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/ISOckXUybVfQ4/200w.mp4',
    title: 'Dislike No',
    tags: ['dislike', 'дизлайк', 'нет', 'no', 'nope', 'фу', 'отстой', 'минус', 'thumbs down'],
    reaction: '👎',
    aspectRatio: 1.2,
  },
  {
    id: 'cat_crying_sad',
    url: 'https://media.giphy.com/media/MDJ9IbxxvDUQM/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/MDJ9IbxxvDUQM/200w.mp4',
    title: 'Crying Kitten',
    tags: ['cat', 'кот', 'плачет', 'crying', 'котёнок', 'слезки', 'sad', 'грустно', 'жалко'],
    reaction: '😭',
    aspectRatio: 1.0,
  },
  {
    id: 'trump_laugh',
    url: 'https://media.giphy.com/media/JIX9t2j0ZTN9S/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/JIX9t2j0ZTN9S/200w.mp4',
    title: 'Trump Laughing',
    tags: ['trump', 'трамп', 'laugh', 'смех', 'lol', 'ржач', 'smile', 'улыбка', 'funny'],
    reaction: '😂',
    aspectRatio: 1.33,
  },
  {
    id: 'cat_vibing',
    url: 'https://media.giphy.com/media/13CoXDiaCcCoyk/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/13CoXDiaCcCoyk/200w.mp4',
    title: 'Cat Vibing',
    tags: ['cat', 'кот', 'качает', 'музыка', 'vibe', 'vibing', 'танец', 'круто', 'кайф'],
    reaction: '😎',
    aspectRatio: 1.1,
  },
  {
    id: 'travolta_confused',
    url: 'https://media.giphy.com/media/3o7btPCcdNniyf0ArS/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/3o7btPCcdNniyf0ArS/200w.mp4',
    title: 'Confused Travolta',
    tags: ['travolta', 'траволта', 'где', 'непонял', 'confused', 'что', 'потерялся', 'мем'],
    reaction: '🙄',
    aspectRatio: 1.4,
  },
  {
    id: 'rickroll_dance',
    url: 'https://media.giphy.com/media/Ju7l5y9osyymQ/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/Ju7l5y9osyymQ/200w.mp4',
    title: 'Rickroll',
    tags: ['rick', 'rickroll', 'рик', 'рикролл', 'never gonna give you up', 'dance', 'танец'],
    reaction: '🥳',
    aspectRatio: 1.33,
  },
  {
    id: 'cat_zoom',
    url: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.mp4',
    previewUrl: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/200w.mp4',
    title: 'Cat Zoom',
    tags: ['cat', 'кот', 'zoom', 'взгляд', 'шок', 'смотрит', 'thinking', 'подозрение'],
    reaction: '🤔',
    aspectRatio: 1.0,
  },
];

const SPOTTY_EMOJIS: Record<number, { emoji: string; tags: string[] }> = {
  3298489: { emoji: '🐶', tags: ['dog', 'собака', 'щенок', 'spotty', 'спотти'] },
  3298490: { emoji: '👋', tags: ['hi', 'привет', 'hello', 'wave', 'салют'] },
  3298491: { emoji: '❤️', tags: ['love', 'любовь', 'сердце', 'heart', 'обожаю'] },
  3298492: { emoji: '😂', tags: ['laugh', 'смех', 'lol', 'ржу', 'haha'] },
  3298493: { emoji: '👍', tags: ['like', 'лайк', 'класс', 'круто', 'good'] },
  3298494: { emoji: '😭', tags: ['cry', 'плачет', 'слезы', 'грусть', 'sad'] },
  3298495: { emoji: '🥳', tags: ['party', 'праздник', 'туса', 'ура'] },
  3298496: { emoji: '😡', tags: ['angry', 'злость', 'бесит', 'rage'] },
  3298497: { emoji: '😎', tags: ['cool', 'крутой', 'очки', 'glasses'] },
  3298498: { emoji: '🤔', tags: ['think', 'думаю', 'хм', 'hmm'] },
  3298499: { emoji: '😮', tags: ['shock', 'шок', 'ого', 'wow', 'omg'] },
  3298500: { emoji: '😴', tags: ['sleep', 'спать', 'сон', 'устал', 'zzz'] },
  3298501: { emoji: '🔥', tags: ['fire', 'огонь', 'жара', 'hot'] },
  3298502: { emoji: '🎉', tags: ['congrats', 'поздравляю', 'ура'] },
  3298503: { emoji: '👌', tags: ['ok', 'ок', 'хорошо', 'ладно'] },
  3298504: { emoji: '😘', tags: ['kiss', 'поцелуй', 'чмок', 'люблю'] },
  3298505: { emoji: '🙏', tags: ['please', 'пожалуйста', 'спасибо', 'thanks'] },
  3298506: { emoji: '👏', tags: ['clap', 'аплодисменты', 'браво'] },
};

const MUFFIN_META: Record<string, { emoji: string; tags: string[] }> = {
  '001': { emoji: '😂', tags: ['haha', 'смех', 'ржу', 'lol'] },
  '002': { emoji: '😘', tags: ['kiss', 'чмок', 'поцелуй'] },
  '003': { emoji: '👍', tags: ['like', 'лайк', 'класс', 'супер'] },
  '004': { emoji: '😮', tags: ['shock', 'шок', 'ого'] },
  '005': { emoji: '👋', tags: ['hi', 'привет', 'hello', 'wave'] },
  '006': { emoji: '😋', tags: ['tongue', 'язык', 'дразнит'] },
  '007': { emoji: '🤷', tags: ['why', 'зачем', 'почему'] },
  '008': { emoji: '🥺', tags: ['miss', 'скучаю', 'грустно'] },
  '009': { emoji: '👀', tags: ['iseeyou', 'слежу', 'вижу'] },
  '010': { emoji: '🥰', tags: ['cute', 'милый', 'няша'] },
  '011': { emoji: '😉', tags: ['wink', 'подмигивает'] },
  '012': { emoji: '🙏', tags: ['please', 'пожалуйста', 'прошу'] },
  '013': { emoji: '🧐', tags: ['look', 'смотри'] },
  '014': { emoji: '❤️', tags: ['love', 'любовь', 'сердечко'] },
  '015': { emoji: '😡', tags: ['angry', 'злость', 'рычит'] },
  '016': { emoji: '😴', tags: ['sleep', 'спать', 'сон', 'zzz'] },
  '017': { emoji: '🥳', tags: ['woohoo', 'ура', 'радость'] },
  '018': { emoji: '🤷', tags: ['dunno', 'не знаю', 'хз'] },
  '019': { emoji: '😌', tags: ['calm', 'спокоен', 'релакс'] },
  '020': { emoji: '😊', tags: ['cheeks', 'щечки', 'улыбка'] },
  '021': { emoji: '🙅', tags: ['no', 'нет', 'нельзя'] },
  '022': { emoji: '👌', tags: ['good', 'хорошо', 'отлично'] },
  '023': { emoji: '🤔', tags: ['hmm', 'хм', 'думаю'] },
  '024': { emoji: '👏', tags: ['claps', 'хлопает', 'браво'] },
  '025': { emoji: '🎂', tags: ['cake', 'торт', 'праздник'] },
};

const UTYA_META: Record<string, { emoji: string; tags: string[] }> = {
  '001': { emoji: '😂', tags: ['смех', 'хаха', 'ржу', 'lol'] },
  '002': { emoji: '😘', tags: ['чмок', 'поцелуй', 'kiss'] },
  '003': { emoji: '👍', tags: ['лайк', 'класс', 'like'] },
  '004': { emoji: '😮', tags: ['шок', 'ого', 'shock'] },
  '005': { emoji: '👋', tags: ['привет', 'хай', 'hi', 'hello'] },
  '006': { emoji: '😭', tags: ['грусть', 'плачет', 'sad', 'cry'] },
  '007': { emoji: '😨', tags: ['флэшбек', 'ужас', 'шок'] },
  '008': { emoji: '😡', tags: ['злость', 'бесит', 'angry'] },
  '009': { emoji: '😈', tags: ['хехе', 'хитрый'] },
  '010': { emoji: '😎', tags: ['deal', 'очки', 'cool'] },
  '011': { emoji: '🙄', tags: ['пфф', 'whatever'] },
  '012': { emoji: '🤢', tags: ['фу', 'тошнит'] },
  '013': { emoji: '🤷', tags: ['хз', 'не знаю'] },
  '014': { emoji: '🔥', tags: ['сатана', 'демон', 'огонь'] },
  '015': { emoji: '🎩', tags: ['классик', 'джентльмен'] },
  '016': { emoji: '🔪', tags: ['нож', 'опасно'] },
  '017': { emoji: '🤔', tags: ['думаю', 'хм', 'think'] },
  '018': { emoji: '💰', tags: ['деньги', 'богач', 'money'] },
  '019': { emoji: '🐸', tags: ['пепе', 'pepe'] },
  '020': { emoji: '💀', tags: ['скелет', 'skull'] },
  '021': { emoji: '⛄', tags: ['снеговик', 'зима'] },
  '022': { emoji: '☢️', tags: ['радиация', 'взрыв'] },
  '023': { emoji: '❌', tags: ['отказ', 'нельзя'] },
  '024': { emoji: '❤️', tags: ['сердечки', 'любовь', 'love'] },
  '025': { emoji: '😴', tags: ['сон', 'спит', 'zzz'] },
  '026': { emoji: '🦠', tags: ['вирус', 'маска'] },
};

function createSpottyPack(): StickerPack {
  return {
    id: 'spotty',
    title: 'Spotty',
    author: 'Telegram',
    avatarUrl: './stickers/SpottyAnimated/file_3298489.tgs',
    animated: true,
    stickers: Array.from({ length: 49 }, (_, i) => {
      const fileId = 3298489 + i;
      const meta = SPOTTY_EMOJIS[fileId];
      const tags = ['spotty', 'спотти', 'dog', 'собака', 'пес', 'telegram', 'tgs', 'анимация', 'animated'];
      if (meta?.tags) {
        tags.push(...meta.tags);
      }
      return {
        id: `spotty_${fileId}`,
        url: `./stickers/SpottyAnimated/file_${fileId}.tgs`,
        packId: 'spotty',
        name: `Spotty ${i + 1}`,
        tags,
        emoji: meta?.emoji,
      };
    }),
  };
}

function createMuffinPack(): StickerPack {
  return {
    id: 'muffin',
    title: 'Muffin',
    author: 'Telegram',
    avatarUrl: './stickers/Muffin_tgs/001.tgs',
    animated: true,
    stickers: Array.from({ length: 28 }, (_, i) => {
      const num = String(i + 1).padStart(3, '0');
      const meta = MUFFIN_META[num];
      const tags = ['muffin', 'маффин', 'dog', 'щенок', 'собака', 'cute', 'милый', 'tgs', 'animated', 'анимация'];
      if (meta?.tags) {
        tags.push(...meta.tags);
      }
      return {
        id: `muffin_${num}`,
        url: `./stickers/Muffin_tgs/${num}.tgs`,
        packId: 'muffin',
        name: `Muffin ${i + 1}`,
        tags,
        emoji: meta?.emoji,
      };
    }),
  };
}

function createSnailPack(): StickerPack {
  return {
    id: 'snail',
    title: 'Snail',
    author: 'Telegram',
    avatarUrl: './stickers/Snail_tgs/001.tgs',
    animated: true,
    stickers: Array.from({ length: 26 }, (_, i) => {
      const num = String(i + 1).padStart(3, '0');
      const tags = ['snail', 'улитка', 'cute', 'милый', 'tgs', 'animated', 'анимация'];
      let emoji: string | undefined;
      if (num === '005') {
        emoji = '👋';
        tags.push('hi', 'привет');
      } else if (num === '001') {
        emoji = '😊';
      }
      return {
        id: `snail_${num}`,
        url: `./stickers/Snail_tgs/${num}.tgs`,
        packId: 'snail',
        name: `Snail ${i + 1}`,
        tags,
        emoji,
      };
    }),
  };
}

function createUtyaPack(): StickerPack {
  return {
    id: 'utya',
    title: 'Utya Duck',
    author: 'Telegram',
    avatarUrl: './stickers/UtyaDuck_tgs/001.tgs',
    animated: true,
    stickers: Array.from({ length: 40 }, (_, i) => {
      const num = String(i + 1).padStart(3, '0');
      const meta = UTYA_META[num];
      const tags = ['utya', 'duck', 'утя', 'утка', 'уточка', 'cute', 'tgs', 'animated', 'анимация'];
      if (meta?.tags) {
        tags.push(...meta.tags);
      }
      return {
        id: `utya_${num}`,
        url: `./stickers/UtyaDuck_tgs/${num}.tgs`,
        packId: 'utya',
        name: `Utya ${i + 1}`,
        tags,
        emoji: meta?.emoji,
      };
    }),
  };
}

export const SPOTTY_STICKER_PACK: StickerPack = createSpottyPack();
export const MUFFIN_STICKER_PACK: StickerPack = createMuffinPack();
export const SNAIL_STICKER_PACK: StickerPack = createSnailPack();
export const UTYA_STICKER_PACK: StickerPack = createUtyaPack();

export const STICKER_PACKS: StickerPack[] = [
  SPOTTY_STICKER_PACK,
  MUFFIN_STICKER_PACK,
  SNAIL_STICKER_PACK,
  UTYA_STICKER_PACK,
];

let stickerByIdCache: Map<string, StickerItem> | null = null;
let stickerUrlCache: Map<string, string> | null = null;
let allStickersCache: StickerItem[] | null = null;
let emojiToStickersCache: Map<string, StickerItem[]> | null = null;

function ensureStickerIndices(): void {
  if (stickerByIdCache && stickerUrlCache && allStickersCache && emojiToStickersCache) return;
  const byId = new Map<string, StickerItem>();
  const byUrl = new Map<string, string>();
  const emojiMap = new Map<string, StickerItem[]>();
  const all: StickerItem[] = [];

  for (const pack of STICKER_PACKS) {
    byUrl.set(pack.avatarUrl, pack.avatarUrl);
    for (const s of pack.stickers) {
      byId.set(s.id, s);
      byUrl.set(s.id, s.url);
      byUrl.set(s.url, s.url);
      const filename = s.url.substring(s.url.lastIndexOf('/') + 1);
      byUrl.set(filename, s.url);
      all.push(s);

      if (s.emoji) {
        const list = emojiMap.get(s.emoji) || [];
        list.push(s);
        emojiMap.set(s.emoji, list);
      }
    }
  }

  stickerByIdCache = byId;
  stickerUrlCache = byUrl;
  allStickersCache = all;
  emojiToStickersCache = emojiMap;
}

export function getStickerPacks(): StickerPack[] {
  return STICKER_PACKS;
}

export function getStickerPack(id: string): StickerPack | undefined {
  return STICKER_PACKS.find((p) => p.id === id);
}

export function getStickerById(id: string): StickerItem | undefined {
  ensureStickerIndices();
  return stickerByIdCache!.get(id);
}

export function getStickersByEmoji(emoji: string): StickerItem[] {
  ensureStickerIndices();
  return emojiToStickersCache!.get(emoji) || [];
}

export function getAllStickers(): StickerItem[] {
  ensureStickerIndices();
  return allStickersCache!;
}

export const GREETING_STICKERS: StickerItem[] = [
  {
    id: 'spotty_3298490',
    url: './stickers/SpottyAnimated/file_3298490.tgs',
    packId: 'spotty',
    name: 'Spotty Hi',
    tags: ['spotty', 'hi', 'привет', 'greeting'],
    emoji: '👋',
  },
  {
    id: 'muffin_006',
    url: './stickers/Muffin_tgs/006.tgs',
    packId: 'muffin',
    name: 'Muffin Hi',
    tags: ['muffin', 'hi', 'привет', 'greeting'],
    emoji: '👋',
  },
  {
    id: 'snail_005',
    url: './stickers/Snail_tgs/005.tgs',
    packId: 'snail',
    name: 'Snail Hi',
    tags: ['snail', 'hi', 'привет', 'greeting'],
    emoji: '👋',
  },
  {
    id: 'utya_005',
    url: './stickers/UtyaDuck_tgs/005.tgs',
    packId: 'utya',
    name: 'Utya Hi',
    tags: ['utya', 'hi', 'привет', 'greeting'],
    emoji: '👋',
  },
];

export function resolveStickerUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const clean = rawUrl.trim();
  if (
    clean.startsWith('http://') ||
    clean.startsWith('https://') ||
    clean.startsWith('data:') ||
    clean.startsWith('blob:')
  ) {
    return clean;
  }

  ensureStickerIndices();
  const direct = stickerUrlCache!.get(clean);
  if (direct) return direct;

  if (clean.startsWith('./stickers/') || clean.startsWith('/stickers/')) {
    return clean;
  }
  if (clean.startsWith('stickers/')) {
    return `./${clean}`;
  }
  if (clean.includes('SpottyAnimated') || clean.includes('spotty')) {
    const match = clean.match(/file_(\d+)/i) || clean.match(/(\d{7})/);
    if (match) {
      return `./stickers/SpottyAnimated/file_${match[1]}.tgs`;
    }
  }
  if (clean.includes('Muffin') || clean.includes('muffin')) {
    const match = clean.match(/(\d+)/);
    if (match) {
      const num = match[1].padStart(3, '0');
      return `./stickers/Muffin_tgs/${num}.tgs`;
    }
  }
  if (clean.includes('Snail') || clean.includes('snail')) {
    const match = clean.match(/(\d+)/);
    if (match) {
      const num = match[1].padStart(3, '0');
      return `./stickers/Snail_tgs/${num}.tgs`;
    }
  }
  if (clean.includes('Utya') || clean.includes('utya')) {
    const match = clean.match(/(\d+)/);
    if (match) {
      const num = match[1].padStart(3, '0');
      return `./stickers/UtyaDuck_tgs/${num}.tgs`;
    }
  }
  if (clean.endsWith('.tgs')) {
    return `./stickers/SpottyAnimated/${clean}`;
  }
  return clean;
}

export function searchStickers(query: string): StickerItem[] {
  ensureStickerIndices();
  const q = query.toLowerCase().trim();
  if (!q) {
    return allStickersCache!;
  }
  return allStickersCache!.filter((s) => {
    if (s.name.toLowerCase().includes(q)) return true;
    if (s.packId.toLowerCase().includes(q)) return true;
    if (s.emoji && s.emoji.includes(q)) return true;
    for (let i = 0; i < s.tags.length; i++) {
      if (s.tags[i].toLowerCase().includes(q)) return true;
    }
    return false;
  });
}

export function searchGifs(query: string, reactionKey?: string): GifItem[] {
  const q = query.toLowerCase().trim();
  let results = GIF_ITEMS;

  if (reactionKey && reactionKey !== 'trending') {
    const reactionObj = GIF_REACTIONS.find((r) => r.key === reactionKey);
    if (reactionObj) {
      results = results.filter((g) => g.reaction === reactionObj.emoji);
    }
  }

  if (!q) return results;

  return results.filter(
    (g) =>
      g.title.toLowerCase().includes(q) ||
      g.tags.some((t) => t.toLowerCase().includes(q))
  );
}

const GIPHY_API_KEY = 'sXpGFDGZs0Dv1mmNFvYaGUvYwKX0PWIh';
const gifCache = new Map<string, GifItem[]>();

const REACTION_QUERIES: Record<string, string> = {
  trending: '',
  thumbs_up: 'thumbs up',
  thinking: 'thinking',
  love: 'love hearts',
  angry: 'angry rage',
  party: 'party celebration',
  laugh: 'laugh lol haha meme',
  shock: 'shock wow omg',
  eyeroll: 'eye roll whatever',
  cool: 'cool deal with it sigma',
  dislike: 'dislike no thumbs down',
};

const TENOR_API_KEY = 'LIVDSRZULELA';

export async function fetchGifsOnline(query: string, reactionKey?: string, limit: number = 60): Promise<GifItem[]> {
  const trimmed = query.trim();
  const reaction = reactionKey || 'trending';
  const cacheKey = `${trimmed}::${reaction}::${limit}`;

  if (gifCache.has(cacheKey)) {
    return gifCache.get(cacheKey)!;
  }

  let searchQuery = trimmed;
  if (!searchQuery && reaction !== 'trending') {
    searchQuery = REACTION_QUERIES[reaction] || reaction;
  }

  let tenorUrl = '';
  if (searchQuery) {
    tenorUrl = `https://tenor.googleapis.com/v2/search?q=${encodeURIComponent(searchQuery)}&key=${TENOR_API_KEY}&limit=${limit}&client_key=orbita_desktop`;
  } else {
    tenorUrl = `https://tenor.googleapis.com/v2/featured?key=${TENOR_API_KEY}&limit=${limit}&client_key=orbita_desktop`;
  }

  try {
    const res = await fetch(tenorUrl);
    if (res.ok) {
      const json = await res.json();
      if (json && Array.isArray(json.results) && json.results.length > 0) {
        const items: GifItem[] = json.results.map((item: any) => {
          const formats = item.media_formats || {};
          const mp4Obj = formats.mp4 || formats.tinymp4 || formats.nanomp4 || {};
          const previewMp4Obj = formats.nanomp4 || formats.tinymp4 || mp4Obj;
          const fallbackObj = formats.tinywebp || formats.webp || formats.tinygif || formats.gif || {};

          const dims = mp4Obj.dims || previewMp4Obj.dims || fallbackObj.dims || [200, 200];
          const width = Number(dims[0]) || 200;
          const height = Number(dims[1]) || 200;

          const bestUrl = mp4Obj.url || previewMp4Obj.url || fallbackObj.url || '';
          const bestPreview = previewMp4Obj.url || mp4Obj.url || fallbackObj.url || bestUrl;

          return {
            id: String(item.id),
            url: bestUrl,
            previewUrl: bestPreview,
            title: item.title || item.content_description || searchQuery || 'GIF',
            tags: item.tags || [searchQuery || ''],
            aspectRatio: width / height,
          };
        });

        gifCache.set(cacheKey, items);
        return items;
      }
    }
  } catch (err) {
    console.warn('[Tenor] Failed to fetch online GIFs, falling back to Giphy:', err);
  }

  let giphyUrl = '';
  if (searchQuery) {
    giphyUrl = `https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_API_KEY}&q=${encodeURIComponent(searchQuery)}&limit=${limit}&rating=g`;
  } else {
    giphyUrl = `https://api.giphy.com/v1/gifs/trending?api_key=${GIPHY_API_KEY}&limit=${limit}&rating=g`;
  }

  try {
    const res = await fetch(giphyUrl);
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    const json = await res.json();
    if (json && Array.isArray(json.data) && json.data.length > 0) {
      const items: GifItem[] = json.data.map((item: any) => {
        const small = item.images?.fixed_height_small || item.images?.fixed_width_small || {};
        const fixed = item.images?.fixed_height || item.images?.fixed_width || item.images?.downsized || {};
        const original = item.images?.original || item.images?.downsized_medium || fixed;
        const width = Number(fixed.width) || 200;
        const height = Number(fixed.height) || 200;

        let bestUrl = fixed.mp4 || original.mp4 || original.webp || original.url;
        if (bestUrl && bestUrl.includes('giphy.com') && bestUrl.endsWith('.gif')) {
          bestUrl = bestUrl.replace(/\/giphy\.gif$/i, '/giphy.mp4').replace(/\.gif$/i, '.mp4');
        }
        let bestPreview = small.mp4 || fixed.mp4 || original.mp4 || fixed.webp || fixed.url || bestUrl;
        if (bestPreview && bestPreview.includes('giphy.com') && bestPreview.endsWith('.gif')) {
          bestPreview = bestPreview.replace(/\/giphy\.gif$/i, '/200w.mp4').replace(/\.gif$/i, '.mp4');
        }

        return {
          id: String(item.id),
          url: bestUrl,
          previewUrl: bestPreview,
          title: item.title || searchQuery || 'GIF',
          tags: [item.title || '', item.slug || ''],
          aspectRatio: width / height,
        };
      });

      gifCache.set(cacheKey, items);
      return items;
    }
  } catch (err) {
    console.warn('[GIPHY] Failed to fetch online GIFs, falling back to local list:', err);
  }

  return searchGifs(query, reactionKey);
}

