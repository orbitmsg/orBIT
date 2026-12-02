export function stripReplyPrefix(text?: string | null): string {
  if (!text || typeof text !== 'string') return '';
  return parseReplyChain(text).body.trimStart();
}

export function buildReplyQuoteText(msg?: {
  text?: string | null;
  mediaType?: string | null;
  mediaName?: string | null;
  mediaItems?: unknown[] | null;
} | null): string {
  if (!msg) return '';
  const cleanText = stripReplyPrefix(msg.text).replace(/\n+/g, ' ').trim();
  if (/^\[Sticker\]/i.test(cleanText) || cleanText.includes('/stickers/') || cleanText.includes('\\stickers\\') || cleanText.includes('.stickers')) {
    return '[Sticker]';
  }
  if (cleanText) return cleanText;

  if (Array.isArray(msg.mediaItems) && msg.mediaItems.length > 1) return '[MediaGroup]';
  const mt = (msg.mediaType || '').toLowerCase();
  if (mt === 'photo' || mt === 'image') return '[Photo]';
  if (mt === 'video') return '[Video]';
  if (mt === 'gif') return '[GIF]';
  if (mt === 'voice') return '[Voice]';
  if (mt === 'video_note') return '[VideoNote]';
  if (mt === 'sticker') return '[Sticker]';
  if (mt === 'media_group') return '[MediaGroup]';
  if (mt === 'audio') return msg.mediaName ? `[Audio] ${msg.mediaName}` : '[Audio]';
  if (mt === 'file') return msg.mediaName ? `[File] ${msg.mediaName}` : '[File]';
  return msg.mediaName ? msg.mediaName.trim() : '';
}

export function formatPreviewText(
  rawText: string,
  t: any,
  mediaType?: string | null,
  mediaName?: string | null,
  duration?: number | null
): string {
  const clean = stripReplyPrefix(rawText).trim();
  const lower = (clean + ' ' + (mediaName || '')).toLowerCase();

  const isCall = mediaType === 'call' || clean.startsWith('[Call]') || /^(?:исходящий|входящий|пропущенный|отклонённый)\s+звонок/i.test(clean) || /call/i.test(clean);
  if (isCall && (clean.startsWith('[Call]') || mediaType === 'call' || /звонок|call/i.test(clean))) {
    const isMissed = /missed|пропущен/i.test(lower);
    const isRejected = /rejected|busy|отклон/i.test(lower);
    const isOutgoing = /исходящ|outgoing/i.test(lower);
    if (isMissed) return t('call.missed_call', 'Пропущенный звонок');
    if (isRejected) return t('call.rejected_call', 'Отклонённый звонок');
    const baseText = isOutgoing
      ? t('call.outgoing_call', 'Исходящий звонок')
      : t('call.incoming_call', 'Входящий звонок');

    let mins = 0;
    let secs = 0;
    let hasDuration = false;

    if (typeof duration === 'number' && duration > 0) {
      const totalSecs = Math.floor(duration);
      mins = Math.floor(totalSecs / 60);
      secs = totalSecs % 60;
      hasDuration = true;
    } else {
      const mmSsMatch = clean.match(/(?:,\s*|\s+|^)(\d+):(\d{2})(?!\d)/);
      if (mmSsMatch) {
        mins = parseInt(mmSsMatch[1], 10);
        secs = parseInt(mmSsMatch[2], 10);
        hasDuration = true;
      } else {
        const textMatch = clean.match(/(\d+)\s*(?:мин|min)\s*(\d+)\s*(?:сек|sec)/i);
        if (textMatch) {
          mins = parseInt(textMatch[1], 10);
          secs = parseInt(textMatch[2], 10);
          hasDuration = true;
        }
      }
    }

    if (hasDuration) {
      const durationFormatted = t
        ? t('call.duration', { mins, secs, defaultValue: `${mins} мин ${secs} сек` })
        : `${mins} мин ${secs} сек`;
      return `${baseText} (${durationFormatted})`;
    }
    return baseText;
  }

  const isSticker =
    mediaType === 'sticker' ||
    /^\[Sticker\]/i.test(clean) ||
    clean.includes('/stickers/') ||
    clean.includes('\\stickers\\') ||
    clean.includes('.stickers') ||
    clean.endsWith('.tgs') ||
    clean.endsWith('.webp');
  if (isSticker) return t('chatWindow.sticker', 'Стикер');

  const isVoice =
    mediaType === 'voice' ||
    /^\[Voice\]/i.test(clean) ||
    (mediaName && /^voice_/i.test(mediaName)) ||
    /^voice_\d+\.ogg/i.test(clean) ||
    /\.ogg(\?.*)?$/i.test(clean) ||
    /^(?:голосовое\s+сообщение|голосовое|voice\s+message)$/i.test(clean);
  if (isVoice) return t('chatWindow.voice_message', 'Голосовое сообщение');

  if (mediaType === 'video_note' || /^\[VideoNote\]/i.test(clean)) {
    return t('chatWindow.video_note', 'Видеосообщение');
  }

  if (mediaType === 'gif' || /^\[GIF\]/i.test(clean)) return 'GIF';

  if (mediaType === 'photo' || /^\[(?:Photo|Image)\]/i.test(clean)) {
    const caption = clean.replace(/^\[(?:Photo|Image)\]\s*(https?:\/\/[^\s]+)?/i, '').trim();
    return caption || t('chatWindow.photo', 'Фотография');
  }

  if (mediaType === 'video' || /^\[Video\]/i.test(clean)) {
    const caption = clean.replace(/^\[Video\]\s*(https?:\/\/[^\s]+)?/i, '').trim();
    return caption || t('chatWindow.video', 'Видео');
  }

  if (mediaType === 'audio' || /^\[Audio\]/i.test(clean)) {
    if (/voice_/i.test(clean)) return t('chatWindow.voice_message', 'Голосовое сообщение');
    const caption = clean.replace(/^\[Audio\]\s*/i, '').replace(/https?:\/\/[^\s]+/i, '').trim();
    return caption || mediaName || t('chatWindow.audio', 'Аудио');
  }

  if (mediaType === 'file' || /^\[(?:File|Document)\]/i.test(clean)) {
    const caption = clean.replace(/^\[(?:File|Document)\]\s*/i, '').replace(/https?:\/\/[^\s]+/i, '').trim();
    return caption || mediaName || t('chatWindow.file', 'Файл');
  }

  if (mediaType === 'media_group' || /^\[MediaGroup\]/i.test(clean)) {
    return t('chatWindow.media_items', 'Медиа');
  }

  if (!clean && mediaName) {
    return mediaName;
  }

  return clean.replace(/\n+/g, ' ');
}

export function parseReplyChain(text: string): {
  quotes: Array<{ id?: string; senderId?: string; sender: string; text: string; time: string }>;
  body: string;
} {
  const quotes: Array<{ id?: string; senderId?: string; sender: string; text: string; time: string }> = [];
  let rest = typeof text === 'string' ? text : '';
  while (rest.startsWith('↩')) {
    const m = rest.match(/^↩\s(?:\[id:([^\]:]+)(?::([^\]]+))?\]\s)?(.+?):\s?(.*?),\s(\d{1,2}:\d{2}(?:\s?[AP]M)?)\r?\n/);
    if (!m) break;
    quotes.push({ id: m[1] || undefined, senderId: m[2] || undefined, sender: m[3], text: (m[4] || '').trim(), time: m[5] });
    rest = rest.slice(m[0].length);
  }
  return { quotes, body: rest };
}

export function countEmojis(text: string): number {
  const emojiRegex = /[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F300}-\u{1FAFF}\u{200D}\u{20E3}\u{E0020}-\u{E007F}]/u;
  let count = 0;
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new (Intl as any).Segmenter('en', { granularity: 'grapheme' });
    for (const segment of segmenter.segment(text)) {
      if (segment.segment.trim() && emojiRegex.test(segment.segment)) {
        count++;
      }
    }
    return count;
  }
  for (const char of text) {
    if (emojiRegex.test(char)) count++;
  }
  return count;
}

export function formatTimeOfDay(
  timestamp: number,
  timeFormat?: 'h12' | 'h23',
  showSeconds?: boolean
): string {
  const date = new Date(timestamp);
  const resolvedFormat =
    timeFormat ||
    (typeof document !== 'undefined' && document.documentElement.dataset.timeFormat === 'h12'
      ? 'h12'
      : 'h23');
  const includeSeconds =
    showSeconds !== undefined
      ? showSeconds
      : (typeof document !== 'undefined' && document.documentElement.dataset.showSeconds === '1');
  const secStr = includeSeconds ? `:${date.getSeconds().toString().padStart(2, '0')}` : '';

  if (resolvedFormat === 'h12') {
    const rawHours = date.getHours();
    const period = rawHours >= 12 ? 'PM' : 'AM';
    const hours12 = rawHours % 12 || 12;
    const minutes = date.getMinutes().toString().padStart(2, '0');
    return `${hours12}:${minutes}${secStr} ${period}`;
  }
  const hours = date.getHours().toString().padStart(2, '0');
  const minutes = date.getMinutes().toString().padStart(2, '0');
  return `${hours}:${minutes}${secStr}`;
}

export function formatTelegramFileDate(dateInput?: number | string | Date): string {
  const d = dateInput ? new Date(dateInput) : new Date();
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${valid.getFullYear()}-${pad(valid.getMonth() + 1)}-${pad(valid.getDate())}_${pad(valid.getHours())}-${pad(valid.getMinutes())}-${pad(valid.getSeconds())}`;
}

export function formatLastSeen(
  timestamp: number | null | undefined,
  t: (key: string, options?: any) => string
): string {
  if (!timestamp || typeof timestamp !== 'number' || timestamp <= 0) {
    return t('userStatus.offline');
  }

  const now = Date.now();
  const diff = now - timestamp;

  if (diff < 60 * 1000) {
    return t('userStatus.just_now');
  }

  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  const isToday = date.toDateString() === today.toDateString();
  const isYesterday = date.toDateString() === yesterday.toDateString();

  const timeStr = formatTimeOfDay(timestamp);

  if (isToday) {
    return t('userStatus.today_at', { time: timeStr });
  }

  if (isYesterday) {
    return t('userStatus.yesterday_at', { time: timeStr });
  }

  const day = date.getDate().toString().padStart(2, '0');
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const year = date.getFullYear();
  const currentYear = today.getFullYear();
  const dateStr = year === currentYear ? `${day}.${month}` : `${day}.${month}.${year}`;

  return t('userStatus.date_at', { date: dateStr, time: timeStr });
}

export function htmlToMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent || '';
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'br') {
    return '\n';
  }

  let inner = '';
  el.childNodes.forEach((child, index) => {
    const childTag = child.nodeType === Node.ELEMENT_NODE ? (child as HTMLElement).tagName.toLowerCase() : '';
    const isBlock = childTag === 'div' || childTag === 'p' || childTag === 'blockquote';
    if (isBlock && index > 0 && inner.length > 0 && !inner.endsWith('\n')) {
      inner += '\n';
    }
    inner += htmlToMarkdown(child);
  });

  if (tag === 'b' || tag === 'strong' || el.style?.fontWeight === 'bold' || parseInt(el.style?.fontWeight || '400') >= 600) {
    return inner ? `**${inner}**` : '';
  }
  if (tag === 'i' || tag === 'em' || el.style?.fontStyle === 'italic') {
    return inner ? `*${inner}*` : '';
  }
  if (tag === 'u' || el.style?.textDecoration?.includes('underline')) {
    return inner ? `<u>${inner}</u>` : '';
  }
  if (tag === 's' || tag === 'strike' || tag === 'del' || el.style?.textDecoration?.includes('line-through')) {
    return inner ? `~~${inner}~~` : '';
  }
  if (tag === 'code' || el.style?.fontFamily?.includes('monospace')) {
    return inner ? `\`${inner}\`` : '';
  }
  if (tag === 'blockquote') {
    return inner ? inner.split('\n').map((line) => `> ${line}`).join('\n') : '';
  }
  if (el.classList?.contains('spoiler') || el.getAttribute?.('data-spoiler') === 'true' || el.style?.filter?.includes('blur')) {
    return inner ? `||${inner}||` : '';
  }
  if (tag === 'a') {
    const href = el.getAttribute('href') || '';
    if (href === inner) return inner; // raw link
    return inner ? `[${inner}](${href})` : '';
  }

  return inner;
}

function isValidCssVar(value: string): boolean {
  if (!value.startsWith('var(--') || !value.endsWith(')')) return false;
  if (/[;"'<>\\{}\r\n]/.test(value)) return false;
  if (/(?:url|expression)\s*\(/i.test(value)) return false;
  if (!/^var\(--[a-zA-Z0-9_-]+(?:\s*,|\)$)/.test(value)) return false;
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth < 0) return false;
      if (depth === 0 && i !== value.length - 1) return false;
    }
  }
  return depth === 0;
}

export function sanitizeThemeColor(themeColor?: string, fallback: string = '#7C3AED'): string {
  if (typeof themeColor !== 'string') return fallback;
  const trimmed = themeColor.trim();
  if (!trimmed) return fallback;
  if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed)) {
    return trimmed;
  }
  if (trimmed === 'inherit') {
    return 'inherit';
  }
  if (/^currentColor$/i.test(trimmed)) {
    return 'currentColor';
  }
  if (isValidCssVar(trimmed)) {
    return trimmed;
  }
  return fallback;
}

export function sanitizeLinkUrl(rawUrl: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const cleaned = rawUrl.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) return null;
  const schemeProbe = cleaned.replace(/\s+/g, '');
  if (/^(?:javascript|vbscript|data):/i.test(schemeProbe)) {
    return null;
  }
  if (!/^(?:https?:\/\/|ftp:\/\/)/i.test(cleaned)) {
    return null;
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'ftp:') {
      return cleaned;
    }
  } catch {
    return null;
  }
  return null;
}

function escapeHtmlChars(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeBasicEntities(str: string): string {
  return str
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

export function markdownToHtml(md: string, themeColor: string = '#7C3AED', disableLinks: boolean = false): string {
  if (!md) return '';
  const safeThemeColor = sanitizeThemeColor(themeColor, '#7C3AED');
  let html = escapeHtmlChars(md.replace(/\u0000/g, ''));

  const links: string[] = [];
  const addLink = (href: string, label: string, isMention: boolean = false) => {
    if (disableLinks) {
      return label;
    }
    let safeHref: string;
    if (isMention) {
      if (!/^@[a-zA-Z0-9_]{3,32}$/.test(href)) {
        return label;
      }
      safeHref = escapeHtmlChars(href);
    } else {
      const validated = sanitizeLinkUrl(decodeBasicEntities(href));
      if (!validated) {
        return label;
      }
      safeHref = escapeHtmlChars(validated);
    }
    const linkHtml = `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" style="color:${safeThemeColor};text-decoration:none;cursor:pointer;">${label}</a>`;
    links.push(linkHtml);
    return `\u0000LINK_${links.length - 1}\u0000`;
  };

  html = html.replace(/\[([^\]]+)\]\(((?:https?:\/\/|ftp:\/\/|[a-zA-Z0-9-]+\.[a-zA-Z]{2,})(?:(?!&quot;|&#39;|&lt;|&gt;)[^\s)\u0000])*)\)/gi, (_match, label, url) => {
    const href = /^(https?:\/\/|ftp:\/\/)/i.test(url) ? url : `http://${url}`;
    return addLink(href, label);
  });

  html = html.replace(/(?:https?:\/\/|ftp:\/\/)(?:(?!&quot;|&#39;|&lt;|&gt;)[^\s<>"'\)\u0000])+/gi, (match) => {
    return addLink(match, match);
  });

  html = html.replace(/\b(?:[a-zA-Z0-9-]+\.)+(?:com|ru|org|net|io|dev|app|me|co|uk|de|fr|by|kz|info|biz|cc|tv|store|online|site|tech|xyz|top|live|pro|space|fun|cloud|link|[a-zA-Z]{2,63})(?:\/(?:(?!&quot;|&#39;|&lt;|&gt;)[^\s<>"'\)\u0000])*)?/gi, (match) => {
    const href = `http://${match}`;
    return addLink(href, match);
  });

  html = html.replace(/(?<![\w@])@[a-zA-Z0-9_]{3,32}\b/gi, (match) => {
    return addLink(match, match, true);
  });

  html = html
    .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
    .replace(/\*(.*?)\*/g, '<i>$1</i>')
    .replace(/~~(.*?)~~/g, '<s>$1</s>')
    .replace(/&lt;u&gt;(.*?)&lt;\/u&gt;/gi, '<u>$1</u>')
    .replace(/`([^`]+)`/g, '<code style="font-family:monospace;background:rgba(255,255,255,0.12);padding:2px 4px;border-radius:4px;">$1</code>')
    .replace(/\|\|(.*?)\|\|/g, '<span class="spoiler" data-spoiler="true" style="background:rgba(255,255,255,0.18);filter:blur(3px);padding:0 3px;border-radius:4px;cursor:pointer;">$1</span>')
    .replace(/^&gt;\s?(.*)$/gm, `<blockquote style="border-left:3px solid ${safeThemeColor};padding-left:8px;margin:4px 0;">$1</blockquote>`)
    .replace(/\n/g, '<br>');

  html = html.replace(/\u0000LINK_(\d+)\u0000/g, (_match, index) => {
    return links[parseInt(index, 10)] || '';
  });

  return html;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}