import React from 'react';
import { AnimatedEmoji } from '../AnimatedEmoji';

export interface EmojiAutocompleteItem {
  id: string;
  char: string;
  name: string;
  path?: string;
}

interface MessageInputEmojiAutocompleteProps {
  items: EmojiAutocompleteItem[];
  selectedIndex: number;
  onSelectIndex: (idx: number) => void;
  onExecute: (item: EmojiAutocompleteItem) => void;
}

export const MessageInputEmojiAutocomplete: React.FC<MessageInputEmojiAutocompleteProps> = ({
  items,
  selectedIndex,
  onSelectIndex,
  onExecute,
}) => {
  return (
    <div
      role="listbox"
      style={{
        position: 'absolute',
        bottom: '100%',
        left: 0,
        right: 0,
        maxHeight: '180px',
        overflowY: 'auto',
        backgroundColor: 'var(--bg-secondary, #20222b)',
        borderTop: '1px solid var(--border-color, rgba(255, 255, 255, 0.08))',
        borderBottom: '1px solid var(--border-color, rgba(255, 255, 255, 0.08))',
        boxShadow: '0 -4px 16px rgba(0, 0, 0, 0.3)',
        zIndex: 50,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {items.map((item, idx) => (
        <div
          key={`${item.id}-${idx}`}
          role="option"
          aria-selected={idx === selectedIndex}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onExecute(item)}
          onMouseEnter={() => onSelectIndex(idx)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '6px 16px',
            minHeight: '36px',
            cursor: 'pointer',
            backgroundColor: idx === selectedIndex ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
            transition: 'background-color 0.1s ease',
          }}
        >
          <div
            style={{
              width: 24,
              height: 24,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <AnimatedEmoji
              src={item.path}
              char={item.char}
              size={24}
              playOnHover={true}
              autoplay={false}
              loop={true}
              fallback={<span style={{ fontSize: '18px', lineHeight: 1 }}>{item.char}</span>}
            />
          </div>
          <span style={{ fontWeight: 600, fontSize: '13.5px', color: 'var(--text-main, #ffffff)', flexShrink: 0 }}>
            :{item.id}:
          </span>
          <span style={{ fontSize: '13px', color: 'var(--text-dim, rgba(255, 255, 255, 0.5))', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {item.name}
          </span>
        </div>
      ))}
    </div>
  );
};
