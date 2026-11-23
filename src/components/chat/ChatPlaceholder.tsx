import React from 'react';
import type { IncomingFriendRequest } from '../../store/useChatStore';

export interface ChatPlaceholderProps {
  onConnectRequest?: (friendCode: string, callback: (success: boolean, error?: string) => void) => void;
  onAcceptFriendRequest?: (req: IncomingFriendRequest) => Promise<void>;
  onRejectFriendRequest?: (req: IncomingFriendRequest) => Promise<void>;
}

export const ChatPlaceholder: React.FC<ChatPlaceholderProps> = () => {
  return (
    <div
      className="flex-1 w-full h-full flex flex-col items-center justify-center select-none overflow-hidden"
      style={{
        backgroundColor: 'transparent',
      }}
    />
  );
};
