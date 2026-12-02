import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatedEmoji } from './AnimatedEmoji';
import { useChatStore } from '../../store/useChatStore';
import { playSingleEmojiEffect } from '../../utils/reactionBurst';
import { emojiSyncManager } from '../../services/emojiSyncManager';

function ensureEmojiPresentation(char: string): string {
  if (!char) return '';
  if (char.includes('\uFE0F') || char.includes('\uFE0E')) return char;
  return char + '\uFE0F';
}

export function renderWithAnimatedEmojis(
  text: string,
  size: number = 24,
  keyPrefix: string = 'ae',
  syncId?: string,
  allowAnimation: boolean = false
): React.ReactNode[] {
  if (!text) return [];
  const regex = /(\p{Extended_Pictographic}(?:[\uFE0E\uFE0F]|[\u{1F3FB}-\u{1F3FF}]|\u200D\p{Extended_Pictographic})*|[\u{1F1E6}-\u{1F1FF}]{2})/gu;
  const parts: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let counter = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.substring(lastIdx, match.index));
    }
    const emojiChar = match[0];
    parts.push(
      <AnimatedEmoji
        key={`${keyPrefix}-${counter++}`}
        emoji={emojiChar}
        size={size}
        syncId={syncId}
        autoplay={allowAnimation}
        staticOnly={!allowAnimation}
        loop={false}
        className="inline-block align-middle mx-[1px]"
        fallback={
          <span className="emoji-font text-[1.25em] leading-none inline-block align-middle mx-[1px] select-text">
            {ensureEmojiPresentation(emojiChar)}
          </span>
        }
      />
    );
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < text.length) {
    parts.push(text.substring(lastIdx));
  }

  return parts;
}

export const SpoilerSpan: React.FC<{
  content: string;
  isOwn?: boolean;
  emojiSize?: number;
  syncId?: string;
}> = ({ content, isOwn = true, emojiSize = 24, syncId }) => {
  const { t } = useTranslation();
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      onClick={(e) => {
        e.stopPropagation();
        setRevealed(!revealed);
      }}
      style={{
        filter: revealed ? 'none' : 'blur(4px)',
        backgroundColor: revealed
          ? 'transparent'
          : (isOwn ? 'color-mix(in srgb, var(--bubble-own-text, #ffffff) 22%, transparent)' : 'color-mix(in srgb, var(--text-main) 14%, transparent)'),
        borderRadius: '3px',
        padding: '0 4px',
        cursor: 'pointer',
        transition: 'filter 0.2s ease, background-color 0.2s ease',
        userSelect: revealed ? 'text' : 'none',
      }}
      aria-label={revealed ? undefined : t('chatWindow.clickToShowSpoiler')}
    >
      {renderWithAnimatedEmojis(content, emojiSize, 'sp', syncId)}
    </span>
  );
};

export function renderFormattedInlineText(
  rawText: string,
  _themeColor: string,
  onLinkClick?: (url: string) => void,
  isOwn: boolean = true,
  emojiSize: number = 24,
  syncId?: string,
  allowAnimation: boolean = false
): React.ReactNode[] {
  const regex = /(\[(.*?)\]\(((?:https?:\/\/|ftp:\/\/|[a-zA-Z0-9-]+\.[a-zA-Z]{2,})[^\s)]*)\)|(?:https?:\/\/|ftp:\/\/)[^\s<>"'\)]+|\b(?:[a-zA-Z0-9-]+\.)+(?:com|ru|org|net|io|dev|app|me|co|uk|de|fr|by|kz|info|biz|cc|tv|store|online|site|tech|xyz|top|live|pro|space|fun|cloud|link|[a-zA-Z]{2,63})(?:\/[^\s<>"'\)]*)?|(?<![\w@])@[a-zA-Zа-яА-ЯёЁ0-9_]{2,32}(?![a-zA-Zа-яА-ЯёЁ0-9_])|\*\*(.*?)\*\*|<b>(.*?)<\/b>|\*(.*?)\*|<i>(.*?)<\/i>|<u>(.*?)<\/u>|~~(.*?)~~|<s>(.*?)<\/s>|`(.*?)`|\|\|(.*?)\|\||<spoiler>(.*?)<\/spoiler>)/gi;
  const result: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;
  const linkColor = 'var(--accent-text, var(--accent-color, #917bbd))';

  while ((match = regex.exec(rawText)) !== null) {
    if (match.index > lastIndex) {
      result.push(...renderWithAnimatedEmojis(rawText.substring(lastIndex, match.index), emojiSize, `txt-${keyCounter++}`, syncId, allowAnimation));
    }

    const fullMatch = match[0];
    const mdLinkLabel = match[2];
    const mdLinkUrl = match[3];
    const boldText = match[4] || match[5];
    const italicText = match[6] || match[7];
    const underlineText = match[8];
    const strikeText = match[9] || match[10];
    const codeText = match[11];
    const spoilerText = match[12] || match[13];

    if (fullMatch.startsWith('@')) {
      result.push(
        <a
          key={`mention-${keyCounter++}`}
          href={fullMatch}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (window.getSelection()?.toString()?.trim()) return;
            if (onLinkClick) {
              onLinkClick(fullMatch);
            }
          }}
          style={{ color: linkColor, textDecoration: isOwn ? 'underline' : 'none', cursor: 'pointer', fontWeight: 500 }}
        >
          {fullMatch}
        </a>
      );
    } else if (mdLinkLabel && mdLinkUrl) {
      const targetUrl = mdLinkUrl.match(/^(https?:\/\/|ftp:\/\/)/i) ? mdLinkUrl : `http://${mdLinkUrl}`;
      result.push(
        <a
          key={`link-${keyCounter++}`}
          href={targetUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (window.getSelection()?.toString()?.trim()) return;
            if (onLinkClick) {
              onLinkClick(targetUrl);
            }
          }}
          style={{ color: linkColor, textDecoration: 'underline', cursor: 'pointer' }}
        >
          {renderWithAnimatedEmojis(mdLinkLabel, emojiSize, `lnk-${keyCounter}`, syncId, allowAnimation)}
        </a>
      );
    } else if (
      fullMatch.match(/^(https?:\/\/|ftp:\/\/)/i) ||
      fullMatch.match(/^\b(?:[a-zA-Z0-9-]+\.)+(?:com|ru|org|net|io|dev|app|me|co|uk|de|fr|by|kz|info|biz|cc|tv|store|online|site|tech|xyz|top|live|pro|space|fun|cloud|link|[a-zA-Z]{2,63})(?:\/[^\s<>"'\)]*)?/)
    ) {
      const targetUrl = fullMatch.match(/^(https?:\/\/|ftp:\/\/)/i) ? fullMatch : `http://${fullMatch}`;
      result.push(
        <a
          key={`link-${keyCounter++}`}
          href={targetUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (window.getSelection()?.toString()?.trim()) return;
            if (onLinkClick) {
              onLinkClick(targetUrl);
            }
          }}
          style={{ color: linkColor, textDecoration: 'underline', cursor: 'pointer' }}
        >
          {fullMatch}
        </a>
      );
    } else if (boldText !== undefined) {
      result.push(<strong key={`bold-${keyCounter++}`}>{renderWithAnimatedEmojis(boldText, emojiSize, `b-${keyCounter}`, syncId, allowAnimation)}</strong>);
    } else if (italicText !== undefined) {
      result.push(<em key={`italic-${keyCounter++}`}>{renderWithAnimatedEmojis(italicText, emojiSize, `i-${keyCounter}`, syncId, allowAnimation)}</em>);
    } else if (underlineText !== undefined) {
      result.push(<u key={`underline-${keyCounter++}`}>{renderWithAnimatedEmojis(underlineText, emojiSize, `u-${keyCounter}`, syncId, allowAnimation)}</u>);
    } else if (strikeText !== undefined) {
      result.push(<del key={`strike-${keyCounter++}`}>{renderWithAnimatedEmojis(strikeText, emojiSize, `s-${keyCounter}`, syncId, allowAnimation)}</del>);
    } else if (codeText !== undefined) {
      result.push(
        <code
          key={`code-${keyCounter++}`}
          style={{
            backgroundColor: isOwn ? 'color-mix(in srgb, var(--bubble-own-text, #ffffff) 16%, transparent)' : 'color-mix(in srgb, var(--text-main) 10%, transparent)',
            padding: '2px 6px',
            borderRadius: '4px',
            fontFamily: 'monospace',
            fontSize: '0.9em',
          }}
        >
          {codeText}
        </code>
      );
    } else if (spoilerText !== undefined) {
      result.push(<SpoilerSpan key={`spoiler-${keyCounter++}`} content={spoilerText} isOwn={isOwn} emojiSize={emojiSize} syncId={syncId} />);
    } else {
      result.push(...renderWithAnimatedEmojis(fullMatch, emojiSize, `m-${keyCounter++}`, syncId, allowAnimation));
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < rawText.length) {
    result.push(...renderWithAnimatedEmojis(rawText.substring(lastIndex), emojiSize, `end-${keyCounter++}`, syncId, allowAnimation));
  }

  return result;
}

interface MessageTextProps {
  text: string;
  timeNode: React.ReactNode;
  themeColor: string;
  isOwn?: boolean;
  isPinned?: boolean;
  isEmojiOnly?: boolean;
  emojiCount?: number;
  syncId?: string;
  onLinkClick?: (url: string) => void;
}

export const MessageText: React.FC<MessageTextProps> = React.memo(({
  text,
  timeNode,
  themeColor,
  isOwn = true,
  isPinned: _isPinned = false,
  isEmojiOnly = false,
  emojiCount = 0,
  syncId,
  onLinkClick,
}) => {
  const emojiAutoplayChat = useChatStore((s) => s.emojiAutoplayChat);
  const chatElementAnimations = useChatStore((s) => s.chatElementAnimations);
  const isEmojiAnimationEnabled = Boolean(emojiAutoplayChat && chatElementAnimations !== false);

  const emojiSize = useMemo(() => {
    if (!isEmojiOnly) return 22;
    if (emojiCount === 1) return 64;
    if (emojiCount <= 3) return 40;
    return 24;
  }, [isEmojiOnly, emojiCount]);

  if (isEmojiOnly) {
    const isSingle = emojiCount === 1;
    const emojiMatches = text.match(/(\p{Extended_Pictographic}(?:[\uFE0E\uFE0F]|[\u{1F3FB}-\u{1F3FF}]|\u200D\p{Extended_Pictographic})*|[\u{1F1E6}-\u{1F1FF}]{2})/gu) || [text];
    const itemSize = isSingle ? 72 : emojiCount <= 3 ? 40 : 34;
    const animateSingle = isSingle && isEmojiAnimationEnabled;

    return (
      <div
        className="flex items-center justify-between gap-2 w-full select-text"
        style={{
          padding: '2px 0',
        }}
      >
        <span
          className={`select-text inline-flex flex-wrap items-center gap-0.5 leading-none ${animateSingle ? 'cursor-pointer' : ''}`}
          onClick={animateSingle ? (e) => {
            e.stopPropagation();
            if (syncId) emojiSyncManager.replayAll(syncId);
            playSingleEmojiEffect(emojiMatches[0] || text.trim(), e.currentTarget, isOwn);
          } : undefined}
        >
          {emojiMatches.map((char, idx) => (
            <AnimatedEmoji
              key={`emoji-only-${idx}`}
              emoji={char}
              size={itemSize}
              staticOnly={!animateSingle}
              autoplay={animateSingle}
              loop={false}
              syncId={animateSingle ? syncId : undefined}
              fallback={
                <span className="emoji-font text-[28px] leading-none select-text">
                  {ensureEmojiPresentation(char)}
                </span>
              }
            />
          ))}
        </span>
        {Boolean(timeNode) && (
          <span
            aria-hidden
            className="flex-shrink-0 select-none message-time-badge self-end"
            style={{
              marginBottom: '-2px',
              marginRight: isOwn ? '-4px' : '-2px',
              display: 'inline-flex',
              alignItems: 'center',
              lineHeight: 1,
              whiteSpace: 'nowrap',
              userSelect: 'none',
              WebkitUserSelect: 'none',
            }}
          >
            {timeNode}
          </span>
        )}
      </div>
    );
  }

  const allowInlineAnimation = useMemo(() => {
    if (!isEmojiAnimationEnabled) return false;
    const matches = text.match(/(\p{Extended_Pictographic}(?:[\uFE0E\uFE0F]|[\u{1F3FB}-\u{1F3FF}]|\u200D\p{Extended_Pictographic})*|[\u{1F1E6}-\u{1F1FF}]{2})/gu);
    return Boolean(matches && matches.length > 0 && matches.length <= 3);
  }, [isEmojiAnimationEnabled, text]);

  const processedNodes = useMemo(() => {
    const lines = text.split('\n');
    const nodes: React.ReactNode[] = [];
    let inQuote = false;
    let quoteLines: string[] = [];

    lines.forEach((line, idx) => {
      if (line.startsWith('> ')) {
        inQuote = true;
        quoteLines.push(line.substring(2));
      } else {
        if (inQuote) {
          nodes.push(
            <blockquote
              key={`quote-${idx}`}
              style={{
                borderLeft: isOwn ? '3px solid var(--bubble-own-text, #ffffff)' : '3px solid var(--accent-text, var(--accent-color, #7C3AED))',
                paddingLeft: '8px',
                margin: '4px 0',
                opacity: 0.95,
              }}
            >
              {renderFormattedInlineText(quoteLines.join('\n'), themeColor, onLinkClick, isOwn, emojiSize, syncId, allowInlineAnimation)}
            </blockquote>
          );
          quoteLines = [];
          inQuote = false;
        }
        nodes.push(
          <React.Fragment key={`line-${idx}`}>
            {renderFormattedInlineText(line, themeColor, onLinkClick, isOwn, emojiSize, syncId, allowInlineAnimation)}
            {idx < lines.length - 1 && <br />}
          </React.Fragment>
        );
      }
    });

    if (inQuote && quoteLines.length > 0) {
      nodes.push(
        <blockquote
          key="quote-last"
          style={{
            borderLeft: isOwn ? '3px solid var(--bubble-own-text, #ffffff)' : '3px solid var(--accent-text, var(--accent-color, #7C3AED))',
            paddingLeft: '8px',
            margin: '4px 0',
            opacity: 0.95,
          }}
        >
          {renderFormattedInlineText(quoteLines.join('\n'), themeColor, onLinkClick, isOwn, emojiSize, syncId, allowInlineAnimation)}
        </blockquote>
      );
    }

    return nodes;
  }, [text, themeColor, onLinkClick, isOwn, emojiSize, syncId, allowInlineAnimation]);

  return (
    <div
      className={`select-text ${isOwn ? 'select-text-own' : 'select-text-incoming'}`}
      style={{
        fontSize: 'inherit',
        lineHeight: isEmojiOnly ? 1.2 : 1.3,
        wordBreak: 'break-word',
        whiteSpace: 'pre-wrap',
        width: '100%',
        position: 'relative',
      }}
    >
      <span className="selectable-message-text" style={{ userSelect: 'text', WebkitUserSelect: 'text', cursor: 'text' }}>
        {processedNodes}
      </span>
      {Boolean(timeNode) && (
        <span
          aria-hidden
          className="flex-shrink-0 select-none message-time-badge"
          style={{
            float: 'right',
            marginLeft: '10px',
            marginRight: isOwn ? '-9px' : '-7px',
            marginBottom: '-4.5px',
            marginTop: '6px',
            display: 'inline-flex',
            alignItems: 'center',
            lineHeight: 1,
            whiteSpace: 'nowrap',
            userSelect: 'none',
            WebkitUserSelect: 'none',
          }}
        >
          {timeNode}
        </span>
      )}
      <div style={{ clear: 'both' }} />
    </div>
  );
});
