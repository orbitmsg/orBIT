import React from 'react';
import { Avatar } from '../../common/Avatar';
import type { GroupMember } from '../../../store/useChatStore';

interface MessageInputMentionMenuProps {
  members: GroupMember[];
  selectedIndex: number;
  onSelectIndex: (idx: number) => void;
  onSelectMember: (member: GroupMember) => void;
}

export const MessageInputMentionMenu: React.FC<MessageInputMentionMenuProps> = ({
  members,
  selectedIndex,
  onSelectIndex,
  onSelectMember,
}) => {
  if (members.length === 0) return null;

  return (
    <div
      role="listbox"
      style={{
        position: 'absolute',
        bottom: '100%',
        left: 0,
        right: 0,
        maxHeight: '192px',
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
      {members.map((m, idx) => {
        const displayName = m.nickname || m.userCode;
        const handle = m.username ? `@${m.username}` : m.userCode;
        return (
          <div
            key={m.userCode}
            role="option"
            aria-selected={idx === selectedIndex}
            onMouseDown={(e) => {
              e.preventDefault();
              onSelectMember(m);
            }}
            onMouseEnter={() => onSelectIndex(idx)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '7px 16px',
              minHeight: '40px',
              cursor: 'pointer',
              backgroundColor: idx === selectedIndex ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
              transition: 'background-color 0.1s ease',
            }}
          >
            <Avatar src={m.avatarUrl} alt={displayName} className="w-7 h-7 rounded-full shrink-0" />
            <span style={{ fontWeight: 600, fontSize: '13.5px', color: 'var(--text-main, #ffffff)', flexShrink: 0 }}>
              {displayName}
            </span>
            <span style={{ fontSize: '12.5px', color: 'var(--text-dim, rgba(255, 255, 255, 0.5))', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {handle}
            </span>
          </div>
        );
      })}
    </div>
  );
};
