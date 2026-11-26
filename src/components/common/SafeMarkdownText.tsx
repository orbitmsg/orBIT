import React, { useMemo } from 'react';
import { sanitizeLinkUrl, sanitizeThemeColor } from '../../utils/messageUtils';

export interface SafeMarkdownTextProps {
  text: string;
  themeColor?: string;
  disableLinks?: boolean;
  singleLine?: boolean;
  onLinkClick?: (url: string) => void;
}

const INLINE_SOURCE =
  '\\[([^\\]]+)\\]\\(((?:https?:\\/\\/|ftp:\\/\\/|[a-zA-Z0-9-]+\\.[a-zA-Z]{2,})[^\\s)]*)\\)' +
  '|((?:https?:\\/\\/|ftp:\\/\\/)[^\\s<>"\'\\)]+)' +
  '|\\b((?:[a-zA-Z0-9-]+\\.)+(?:com|ru|org|net|io|dev|app|me|co|uk|de|fr|by|kz|info|biz|cc|tv|store|online|site|tech|xyz|top|live|pro|space|fun|cloud|link|[a-zA-Z]{2,63})(?:\\/[^\\s<>"\'\\)]*)?)' +
  '|((?<![\\w@])@[a-zA-Z0-9_]{3,32}\\b)' +
  '|`([^`]+)`' +
  '|\\*\\*((?:[^*]|\\*(?!\\*))+)\\*\\*' +
  '|\\*([^*]+)\\*' +
  '|~~((?:[^~]|~(?!~))+)~~' +
  '|<u>((?:[^<]|<(?!\\/u>))*)<\\/u>' +
  '|\\|\\|((?:[^|]|\\|(?!\\|))+)\\|\\|';

function renderSafeUrlLink(
  rawUrl: string,
  labelNodes: React.ReactNode,
  safeThemeColor: string,
  onLinkClick: ((url: string) => void) | undefined,
  key: string
): React.ReactNode {
  const candidate = /^(https?:\/\/|ftp:\/\/)/i.test(rawUrl) ? rawUrl : `http://${rawUrl}`;
  const safeHref = sanitizeLinkUrl(candidate);
  if (!safeHref) {
    return <React.Fragment key={key}>{labelNodes}</React.Fragment>;
  }
  return (
    <a
      key={key}
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer"
      style={{ color: safeThemeColor, textDecoration: 'none', cursor: 'pointer' }}
      onClick={(e) => {
        if (onLinkClick) {
          e.preventDefault();
          e.stopPropagation();
          onLinkClick(safeHref);
        }
      }}
    >
      {labelNodes}
    </a>
  );
}

function parseInlineMarkdown(
  input: string,
  safeThemeColor: string,
  disableLinks: boolean,
  onLinkClick: ((url: string) => void) | undefined,
  keyPrefix: string,
  depth: number = 0
): React.ReactNode[] {
  if (!input) return [];
  if (depth > 6) return [input];

  const regex = new RegExp(INLINE_SOURCE, 'gi');
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let counter = 0;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(input.slice(lastIndex, match.index));
    }

    const mdLabel = match[1];
    const mdUrl = match[2];
    const rawUrl = match[3];
    const bareDomain = match[4];
    const mention = match[5];
    const codeText = match[6];
    const boldText = match[7];
    const italicText = match[8];
    const strikeText = match[9];
    const underlineText = match[10];
    const spoilerText = match[11];

    const itemKey = `${keyPrefix}-${counter++}`;

    if (mdLabel !== undefined && mdUrl !== undefined) {
      const labelNodes = parseInlineMarkdown(
        mdLabel,
        safeThemeColor,
        true,
        undefined,
        `${itemKey}-lbl`,
        depth + 1
      );
      if (disableLinks) {
        nodes.push(<React.Fragment key={itemKey}>{labelNodes}</React.Fragment>);
      } else {
        nodes.push(renderSafeUrlLink(mdUrl, labelNodes, safeThemeColor, onLinkClick, itemKey));
      }
    } else if (rawUrl !== undefined) {
      if (disableLinks) {
        nodes.push(rawUrl);
      } else {
        nodes.push(renderSafeUrlLink(rawUrl, rawUrl, safeThemeColor, onLinkClick, itemKey));
      }
    } else if (bareDomain !== undefined) {
      if (disableLinks) {
        nodes.push(bareDomain);
      } else {
        nodes.push(renderSafeUrlLink(bareDomain, bareDomain, safeThemeColor, onLinkClick, itemKey));
      }
    } else if (mention !== undefined) {
      if (disableLinks) {
        nodes.push(mention);
      } else if (onLinkClick) {
        nodes.push(
          <a
            key={itemKey}
            href={mention}
            style={{ color: safeThemeColor, textDecoration: 'none', cursor: 'pointer' }}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onLinkClick(mention);
            }}
          >
            {mention}
          </a>
        );
      } else {
        nodes.push(
          <span key={itemKey} style={{ color: safeThemeColor }}>
            {mention}
          </span>
        );
      }
    } else if (codeText !== undefined) {
      nodes.push(
        <code
          key={itemKey}
          style={{
            fontFamily: 'monospace',
            background: 'rgba(255,255,255,0.12)',
            padding: '2px 4px',
            borderRadius: '4px',
          }}
        >
          {codeText}
        </code>
      );
    } else if (boldText !== undefined) {
      nodes.push(
        <b key={itemKey}>
          {parseInlineMarkdown(boldText, safeThemeColor, disableLinks, onLinkClick, itemKey, depth + 1)}
        </b>
      );
    } else if (italicText !== undefined) {
      nodes.push(
        <i key={itemKey}>
          {parseInlineMarkdown(italicText, safeThemeColor, disableLinks, onLinkClick, itemKey, depth + 1)}
        </i>
      );
    } else if (strikeText !== undefined) {
      nodes.push(
        <s key={itemKey}>
          {parseInlineMarkdown(strikeText, safeThemeColor, disableLinks, onLinkClick, itemKey, depth + 1)}
        </s>
      );
    } else if (underlineText !== undefined) {
      nodes.push(
        <u key={itemKey}>
          {parseInlineMarkdown(underlineText, safeThemeColor, disableLinks, onLinkClick, itemKey, depth + 1)}
        </u>
      );
    } else if (spoilerText !== undefined) {
      nodes.push(
        <span
          key={itemKey}
          className="spoiler"
          data-spoiler="true"
          style={{
            background: 'rgba(255,255,255,0.18)',
            filter: 'blur(3px)',
            padding: '0 3px',
            borderRadius: '4px',
            cursor: 'pointer',
          }}
        >
          {parseInlineMarkdown(spoilerText, safeThemeColor, disableLinks, onLinkClick, itemKey, depth + 1)}
        </span>
      );
    } else {
      nodes.push(match[0]);
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    nodes.push(input.slice(lastIndex));
  }

  return nodes;
}

export const SafeMarkdownText: React.FC<SafeMarkdownTextProps> = ({
  text,
  themeColor = '#7C3AED',
  disableLinks = false,
  singleLine = false,
  onLinkClick,
}) => {
  const safeThemeColor = sanitizeThemeColor(themeColor, '#7C3AED');

  const content = useMemo(() => {
    if (!text) return null;
    const lines = text.split(/\r?\n/);
    const rendered: React.ReactNode[] = [];

    lines.forEach((line, idx) => {
      const quoteMatch = line.match(/^>\s?(.*)$/);
      if (quoteMatch) {
        const inner = parseInlineMarkdown(
          quoteMatch[1],
          safeThemeColor,
          disableLinks,
          onLinkClick,
          `q-${idx}`
        );
        if (singleLine) {
          rendered.push(
            <span
              key={`quote-${idx}`}
              style={{
                borderLeft: `3px solid ${safeThemeColor}`,
                paddingLeft: '8px',
                marginRight: '4px',
              }}
            >
              {inner}
            </span>
          );
        } else {
          rendered.push(
            <blockquote
              key={`quote-${idx}`}
              style={{
                borderLeft: `3px solid ${safeThemeColor}`,
                paddingLeft: '8px',
                margin: '4px 0',
              }}
            >
              {inner}
            </blockquote>
          );
        }
      } else {
        rendered.push(
          <React.Fragment key={`line-${idx}`}>
            {parseInlineMarkdown(line, safeThemeColor, disableLinks, onLinkClick, `l-${idx}`)}
          </React.Fragment>
        );
      }

      if (idx < lines.length - 1) {
        rendered.push(singleLine ? ' ' : <br key={`br-${idx}`} />);
      }
    });

    return rendered;
  }, [text, safeThemeColor, disableLinks, singleLine, onLinkClick]);

  return <>{content}</>;
};
