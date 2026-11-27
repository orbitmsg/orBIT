import React, { useEffect, useLayoutEffect, useRef, useState, useCallback, useMemo, memo } from 'react';

import { GroupEmptyCard } from './GroupEmptyCard';
import { useChatStore, type Message, type ChatAction, type ChatTypingUser, isMessageOutgoing } from '../../store/useChatStore';
import { useAuthStore } from '../../store/useAuthStore';
import { ablyService } from '../../services/ablyService';
import { deriveChannelKey } from '../../lib/crypto';
import { useTranslation } from 'react-i18next';
import { useCallStore } from '../../store/useCallStore';
import { useConnectionStore } from '../../store/useConnectionStore';
import { supabaseService } from '../../services/supabaseService';
import { AttachedFile } from './FileAttachmentModal';
import { useSelection } from '../../hooks/useSelection';
import { useMessageDragSelect } from '../../hooks/useMessageDragSelect';
import { SelectionPanel } from './SelectionPanel';
import { handleScrollbarThumbMouseDown, handleScrollbarTrackMouseDown } from '../../utils/scrollbarDrag';
import { MessageInput } from './MessageInput';
import { useShallow } from 'zustand/react/shallow';
import { useToastStore } from '../../store/useToastStore';
import { groupService } from '../../services/groupService';
import { type ConfirmActionType } from '../common/ActionConfirmModal';
import { type MediaViewerItem } from './TelegramMediaViewer';
import { type MediaOriginRect, captureOriginRect, buildMediaMvKey, tryOpenInSeparateMediaWindow } from './media-viewer/types';
import { mediaManager } from '../../services/mediaManager';
import { stripReplyPrefix } from '../../utils/messageUtils';
import { EmptyChatGreeting } from './EmptyChatGreeting';
import { ChannelEmptyCard } from './ChannelEmptyCard';
export {
  CustomPinIcon,
  CustomUnpinIcon,
  CustomEditIcon,
  CustomReplyIcon,
  CustomClearHistoryIcon,
  CustomMuteIcon,
  CustomUnmuteIcon
} from './ChatIcons';
import { type ContextMenuState } from './MessageContextMenu';
import { ChatPinnedBar } from './ChatPinnedBar';
import { ChatHeader } from './ChatHeader';
import { LobbyVoiceStage } from './lobby/LobbyVoiceStage';
import { lobbyService } from '../../services/lobbyService';
import { ChatWindowModals } from './window/ChatWindowModals';
import { ChatScrollToBottomButton } from './window/ChatScrollToBottomButton';
import { ChatMessageItem } from './window/ChatMessageItem';
import { useChatDragDrop } from './window/useChatDragDrop';
import { useChatScroll } from './window/useChatScroll';
import { useChatRealtime } from './window/useChatRealtime';
import { useChatMessageActions } from './window/useChatMessageActions';
import { useChatMessageSend } from './window/useChatMessageSend';
import { useChatAudioAndFiles } from './window/useChatAudioAndFiles';
import { useChatChannelsAndCalls } from './window/useChatChannelsAndCalls';
import { useChatInputAndTyping } from './window/useChatInputAndTyping';

declare global {
  interface Window {
    _lastSendTime?: number;
  }
}

import {
  MAX_FILE_MB,
  getOptimalMessageBatchSize,
  MessageList,
  EMPTY_ARRAY,
  EMPTY_TYPING_USERS,
  decryptedUrlCache,
  saveChatScroll,
  restoreChatScroll,
  getChatDateLabel,
  parseMedia,
  buildChatMediaViewerItems,
  resolveMediaViewerFallback,
} from './window/chatWindowHelpers';

interface ChatWindowProps {
  isMobileView?: boolean;
  onBack?: () => void;
}

export const ChatWindow = memo(({ isMobileView = false, onBack }: ChatWindowProps) => {
  const { t, i18n } = useTranslation();
  const activeChatId = useChatStore((s) => s.activeChatId);
  const activeChat = useChatStore(
    useShallow((s) => {
      const chat = s.chats.find((c) => c.id === activeChatId);
      if (!chat) return undefined;
      return {
        ...chat,
        lastMsg: '',
        updatedAt: 0,
        unreadCount: 0,
        ratchetState: undefined,
      };
    })
  );
  const activeChannelId = useChatStore((s) => s.activeChannelId);
  const activeChannelName = useChatStore((s) => s.activeChannelName);
  const activeChannelType = useChatStore((s) => s.activeChannelType);
  const isLobby = Boolean(activeChatId?.startsWith('lobby_'));
  const effectiveChatKey = isLobby && activeChannelId ? `${activeChatId}:${activeChannelId}` : (activeChatId || '');

  const rawMessages = useChatStore(useShallow((s) => {
    if (!effectiveChatKey) return EMPTY_ARRAY;
    return s.messagesByChatId[effectiveChatKey] || EMPTY_ARRAY;
  }));

  const messages = useMemo(() => {
    let hasAnyLargeMediaGroup = false;
    for (let i = 0; i < rawMessages.length; i++) {
      const m = rawMessages[i];
      if (m.mediaItems && m.mediaItems.length > 10) {
        hasAnyLargeMediaGroup = true;
        break;
      }
    }
    if (!hasAnyLargeMediaGroup) return rawMessages.slice().sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));

    const result: Message[] = [];
    for (let i = 0; i < rawMessages.length; i++) {
      const msg = rawMessages[i];
      if (msg.mediaItems && msg.mediaItems.length > 10) {
        for (let j = 0; j < msg.mediaItems.length; j += 10) {
          const chunk = msg.mediaItems.slice(j, j + 10);
          const isFirst = j === 0;
          result.push({
            ...msg,
            id: isFirst ? msg.id : `${msg.id}_part_${Math.floor(j / 10)}`,
            mediaItems: chunk,
            text: isFirst ? msg.text : '',
            time: msg.time + Math.floor(j / 10),
          });
        }
      } else {
        result.push(msg);
      }
    }
    return result.sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));
  }, [rawMessages]);

  const messagesRef = useRef<Message[]>(messages);
  messagesRef.current = messages;

  const getOrderedMessageIds = useCallback(() => {
    return messagesRef.current.map((m) => m.id).filter(Boolean) as string[];
  }, []);

  const [renderedCount, setRenderedCount] = useState<number>(getOptimalMessageBatchSize);
  const [prevChatId, setPrevChatId] = useState<string | null>(activeChatId);
  const isLobbyVoice = Boolean(
    activeChat?.type === 'group' && (
      activeChannelType === 'voice' ||
      (activeChannelName && (activeChannelName.toLowerCase().includes('голос') || activeChannelName.toLowerCase().includes('voice')))
    )
  );
  const prevScrollHeightRef = useRef<number | null>(null);
  const prevScrollTopRef = useRef<number | null>(null);

  const prevMessagesLenRef = useRef<number>(messages.length);

  if (prevChatId !== effectiveChatKey) {
    setPrevChatId(effectiveChatKey);
    setRenderedCount(getOptimalMessageBatchSize());
    prevMessagesLenRef.current = messages.length;
  } else {
    const deletedDelta = prevMessagesLenRef.current - messages.length;
    if (deletedDelta > 0 && deletedDelta <= 12 && messages.length > renderedCount && renderedCount > 15) {
      setRenderedCount(Math.max(15, renderedCount - deletedDelta));
    }
    prevMessagesLenRef.current = messages.length;
  }

  useEffect(() => {
    decryptedUrlCache.clear();
    prevScrollHeightRef.current = null;
    prevScrollTopRef.current = null;
  }, [effectiveChatKey]);

  const hasMoreAbove = messages.length > renderedCount;
  const startIndex = hasMoreAbove ? messages.length - renderedCount : 0;
  const visibleMessages = useMemo(() => {
    if (!hasMoreAbove) return messages;
    return messages.slice(startIndex);
  }, [messages, hasMoreAbove, startIndex]);

  const loadMoreAbove = useCallback(() => {
    const el = messagesContainerRef.current;
    if (!el || !hasMoreAbove) return;
    prevScrollHeightRef.current = el.scrollHeight;
    prevScrollTopRef.current = el.scrollTop;
    const batch = getOptimalMessageBatchSize();
    setRenderedCount((prev) => Math.min(messages.length, prev + batch));
  }, [hasMoreAbove, messages.length]);

  useLayoutEffect(() => {
    if (prevScrollHeightRef.current !== null && prevScrollTopRef.current !== null && messagesContainerRef.current) {
      const el = messagesContainerRef.current;
      const diff = el.scrollHeight - prevScrollHeightRef.current;
      if (diff !== 0) {
        el.scrollTop = prevScrollTopRef.current + diff;
      }
      prevScrollHeightRef.current = null;
      prevScrollTopRef.current = null;
    }
  }, [renderedCount]);

  const addMessage = useChatStore((s) => s.addMessage);
  const updateChat = useChatStore((s) => s.updateChat);
  const closeChat = useChatStore((s) => s.closeChat);
  const setActiveProfileChatId = useChatStore((s) => s.setActiveProfileChatId);
  const myNickname = useAuthStore((s) => s.nickname) || 'YOU';
  const myAvatarUrl = useAuthStore((s) => s.avatarUrl);
  const myUserId = useAuthStore((s) => s.userId);
  const bubbleRadius = useChatStore((s) => s.bubbleRadius);
  const voiceCallsEnabled = useChatStore((s) => s.voiceCallsEnabled);
  const typingIndicatorsEnabled = useChatStore((s) => s.typingIndicatorsEnabled);
  const readReceiptsEnabled = useChatStore((s) => s.readReceiptsEnabled);
  const myCode = useChatStore((s) => s.myCode);

  const [inputText, setInputText] = useState('');
  const [isDiscordFileLimitModalOpen, setIsDiscordFileLimitModalOpen] = useState(false);
  const [isSendAsTxtModalOpen, setIsSendAsTxtModalOpen] = useState(false);
  const [unsafeLinkData, setUnsafeLinkData] = useState<{ isOpen: boolean; url: string }>({ isOpen: false, url: '' });
  const [isAddMemberModalOpen, setIsAddMemberModalOpen] = useState(false);

  useEffect(() => {
    const handleReplyTicketEvent = (e: any) => {
      const tNum = e?.detail?.ticketNumber;
      if (tNum) {
        setInputText(`/reply ${tNum} `);
      }
    };
    window.addEventListener('orbita:reply-ticket', handleReplyTicketEvent);
    return () => window.removeEventListener('orbita:reply-ticket', handleReplyTicketEvent);
  }, []);

  useEffect(() => {
    if (activeChat?.type === 'group' && activeChatId && !activeChatId.startsWith('lobby_') && !(activeChat as any).isLobby) {
      groupService.getGroup(activeChatId).then((info) => {
        if (info && info.members && info.members.length > 0) {
          const myUid = useAuthStore.getState().userId;
          const myC = useChatStore.getState().myCode;
          const myNick = useAuthStore.getState().nickname;
          const isStillMember = info.members.some((m: any) => {
            const mCodes = [m.userId, m.userCode, m.user_id, m.user_code].filter(Boolean);
            if (myUid && mCodes.includes(myUid)) return true;
            if (myC && mCodes.includes(myC)) return true;
            if (myNick && m.nickname === myNick) return true;
            return false;
          });
          if (!isStillMember) {
            useChatStore.getState().deleteChat(activeChatId);
            useChatStore.getState().setActiveChat(null);
            return;
          }
          useChatStore.getState().updateChat(activeChatId, {
            members: info.members as any[],
            membersCount: (info.members && info.members.length > 0) ? info.members.length : (info.membersCount || 1),
          });
        }
      }).catch(() => {});
    }
  }, [activeChatId, activeChat?.type]);

  const [memberAvatars, setMemberAvatars] = useState<Record<string, string>>({});
  const checkedMembersRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!activeChat || activeChat.type !== 'group' || !activeChat.members) return;
    let isMounted = true;
    const allChats = useChatStore.getState().chats || [];
    const usersById = useChatStore.getState().usersById || {};

    activeChat.members.forEach((m) => {
      const code = m.userId || (m as any).userCode || (m as any).user_code || (m as any).user_id;
      if (!code) return;

      const directChat = allChats.find(
        (c) => c.type === 'private' && (c.peerCode === code || c.originalPeerCode === code || (c as any).userId === code)
      );
      const knownProfile = usersById[code];

      const localAvatar = knownProfile?.avatarUrl || directChat?.avatarUrl;
      const localNickname = knownProfile?.nickname || (directChat?.name && directChat.name !== directChat.peerCode ? directChat.name : undefined);

      if (localAvatar) {
        setMemberAvatars((prev) => ({ ...prev, [code]: localAvatar }));
      }

      if (checkedMembersRef.current.has(code)) return;
      checkedMembersRef.current.add(code);

      supabaseService.lookupPublicProfile(code).then((profile) => {
        if (!isMounted || !profile) return;
        const freshAvatar = profile.avatar_url || localAvatar;
        const freshNick = profile.nickname || localNickname;

        if (freshAvatar) {
          setMemberAvatars((prev) => ({ ...prev, [code]: freshAvatar }));
        }

        if (freshAvatar || freshNick) {
          useChatStore.getState().setUserProfile(code, {
            nickname: freshNick,
            avatarUrl: freshAvatar,
          });

          const currentChat = useChatStore.getState().chats.find((c) => c.id === activeChat.id);
          if (currentChat?.members) {
            const hasChange = currentChat.members.some((mb: any) => {
              const mCodes = [mb.userId, mb.userCode, mb.user_id, mb.user_code].filter(Boolean);
              return mCodes.includes(code) && (
                (freshNick && mb.nickname !== freshNick) ||
                (freshAvatar && mb.avatarUrl !== freshAvatar)
              );
            });
            if (hasChange) {
              const updatedMembers = currentChat.members.map((mb: any) => {
                const mCodes = [mb.userId, mb.userCode, mb.user_id, mb.user_code].filter(Boolean);
                if (mCodes.includes(code)) {
                  return {
                    ...mb,
                    nickname: freshNick || mb.nickname,
                    avatarUrl: freshAvatar !== undefined ? freshAvatar : mb.avatarUrl,
                  };
                }
                return mb;
              });
              useChatStore.getState().updateChat(activeChat.id, { members: updatedMembers });
            }
          }
        }
      }).catch(() => {});
    });
    return () => {
      isMounted = false;
    };
  }, [activeChat?.id, activeChat?.type, activeChat?.members]);


  const selection = useSelection();
  const inputRef = useRef<HTMLDivElement>(null);
  const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
  const [isAttachmentModalOpen, setIsAttachmentModalOpen] = useState(false);
  const [isSendingFiles, setIsSendingFiles] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const handleCancelEdit = useCallback(() => {
    setEditingIndex(null);
    setEditText('');
  }, []);
  const handleOpenTxtModal = useCallback(() => {
    setIsSendAsTxtModalOpen(true);
  }, []);

  const triggerMessageRef = useRef<((...args: any[]) => any) | null>(null);

  const {
    stopTyping,
    handleSetInputText,
    draftDebounceTimerRef,
    isEmojiPanelOpen,
    setActivePickerTab,
    recentEmojis,
    addRecentEmoji,
    emojiButtonRef,
    handleEmojiSelect,
    handleEmojiBackspace,
    handleSendGif,
    handleSendSticker,
    handleEmojiPanelClose,
    toggleEmoji,
    handleEmojiMouseEnter,
    handleEmojiMouseLeave,
    headerRef,
    headerHeight,
    handleMessageClick,
  } = useChatInputAndTyping({
    activeChatId,
    myNickname,
    typingIndicatorsEnabled,
    setInputText,
    inputRef,
    editingIndex,
    setEditText,
    selection,
    getOrderedMessageIds,
    triggerMessage: (...args) => triggerMessageRef.current?.(...args),
  });
  const [replyingTo, setReplyingTo] = useState<{ id?: string; senderId?: string; index: number; sender: string; text: string; time: number } | null>(null);
  const [inputHeight, setInputHeight] = useState(60);
  const inputWrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!inputWrapperRef.current) return;
    const ro = new ResizeObserver((entries) => {
      if (typeof document !== 'undefined' && document.body.classList.contains('tg-resizing-sidebar')) return;
      for (const entry of entries) {
        const h = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
        if (h > 0) setInputHeight((prev) => (Math.abs(prev - h) >= 1 ? h : prev));
      }
    });
    ro.observe(inputWrapperRef.current);
    return () => ro.disconnect();
  }, []);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>({ visible: false, x: 0, y: 0, messageIndex: -1, isOwn: false, type: 'text', hasMultipleImages: false });
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    type: ConfirmActionType | null;
    messageIndex?: number;
    messageId?: string;
    selectedIndices?: number[];
    selectedIds?: string[];
    selectedCount?: number;
  }>({
    isOpen: false,
    type: null,
  });
  const [forwardingMessages, setForwardingMessages] = useState<Message[]>([]);
  const [isForwardModalOpen, setIsForwardModalOpen] = useState(false);
  const activeChatTypingUsers = useChatStore(
    useShallow((s) => (activeChatId ? s.typingByChatId[activeChatId] || EMPTY_TYPING_USERS : EMPTY_TYPING_USERS))
  );
  const otherUserTyping = Boolean(activeChat?.type !== 'group' && activeChatTypingUsers.length > 0);
  const otherUserAction: ChatAction = activeChatTypingUsers[0]?.action || 'typing';
  const groupTypingUsers: ChatTypingUser[] = activeChat?.type === 'group' ? activeChatTypingUsers : EMPTY_TYPING_USERS;
  const reactionDebounceTimers = useRef<Map<string, any>>(new Map());
  const [mediaViewerState, setMediaViewerState] = useState<{
    isOpen: boolean;
    initialIndex: number;
    customItems?: MediaViewerItem[];
    originRect?: MediaOriginRect | null;
  }>({
    isOpen: false,
    initialIndex: 0,
    originRect: null,
  });

  const sharedSecret = useMemo(() => {
    if (activeChat?.type === 'channel') {
      return activeChat.sharedSecret || deriveChannelKey(activeChat.id);
    }
    return activeChat?.sharedSecret;
  }, [activeChat?.id, activeChat?.type, activeChat?.sharedSecret]);

  const chatMediaViewerItems = useMemo(() => {
    return buildChatMediaViewerItems(messages, sharedSecret, activeChatId, myUserId);
  }, [messages, sharedSecret, activeChatId, myUserId]);

  const openMediaViewer = useCallback((url: string, messageId?: string, customItems?: MediaViewerItem[], explicitIndex?: number, originEl?: HTMLElement | null) => {
    const items = customItems || chatMediaViewerItems;
    let index = typeof explicitIndex === 'number' && explicitIndex >= 0 && customItems ? explicitIndex : -1;
    if (index === -1) {
      if (url) {
        index = items.findIndex((it) => it.url === url && (!messageId || it.messageId === messageId));
        if (index === -1) {
          index = items.findIndex((it) => it.url === url);
        }
      }
      if (index === -1 && messageId) {
        index = items.findIndex((it) => it.messageId === messageId);
      }
    }
    let finalItems = items;
    let initialIndex = index;
    if (!customItems && index === -1) {
      const fallback = resolveMediaViewerFallback(url, messageId, messages, sharedSecret, activeChatId, myUserId);
      if (items.length === 0) {
        finalItems = fallback;
        initialIndex = 0;
      } else {
        finalItems = [...items, ...fallback];
        initialIndex = items.length;
      }
    } else if (customItems) {
      finalItems = customItems;
      initialIndex = index !== -1 ? index : 0;
    } else {
      initialIndex = index !== -1 ? index : 0;
    }

    const originRect = captureOriginRect(originEl, buildMediaMvKey(messageId || finalItems[initialIndex]?.messageId, url || finalItems[initialIndex]?.url));

    finalItems = finalItems.map((it, idx) => {
      const sec = it.sharedSecret || it.key || sharedSecret || '';
      const cached = mediaManager.getCachedMedia(it.url, sec) || (it.key ? mediaManager.getCachedMedia(it.url, it.key) : null);
      if (cached?.blobUrl) {
        return {
          ...it,
          directUrl: cached.blobUrl,
        };
      }
      if (idx === initialIndex && !it.directUrl && originRect?.loadedSrc) {
        return {
          ...it,
          directUrl: originRect.loadedSrc,
        };
      }
      return it;
    });

    if (
      useChatStore.getState().openMediaInSeparateWindow &&
      tryOpenInSeparateMediaWindow({
        items: finalItems,
        initialIndex,
        sharedSecret: sharedSecret ?? undefined,
        chatId: activeChatId,
        usersById: useChatStore.getState().usersById,
        myUserId: useAuthStore.getState().userId || undefined,
        myNickname: useAuthStore.getState().nickname || undefined,
      })
    ) {
      return;
    }

    setMediaViewerState({
      isOpen: true,
      initialIndex,
      customItems: finalItems,
      originRect,
    });
  }, [chatMediaViewerItems, messages, sharedSecret, activeChatId, myUserId]);
  const atBottomRef = useRef(true);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const lastChatSwitchTimeRef = useRef(0);

  const unreadCount = useMemo(() => {
    if (!showScrollDown || !messages || messages.length === 0) return 0;
    return messages.filter((m) => !isMessageOutgoing(m, myCode, myNickname, activeChat, myUserId) && !m.read).length;
  }, [showScrollDown, messages, myCode, myNickname, activeChat, myUserId]);
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null);

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesContentRef = useRef<HTMLDivElement>(null);
  const readMessageIdsRef = useRef<Set<string>>(new Set());
  const prevMessagesLengthRef = useRef(messages.length);

  useMessageDragSelect({
    containerRef: messagesContainerRef,
    messages,
    selection,
    maxLimit: 200,
  });

  const activeChatIdRef = useRef<string | null>(activeChatId);
  const sendQueueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (activeChatIdRef.current && el && activeChatIdRef.current !== activeChatId) {
      saveChatScroll(activeChatIdRef.current, el);
    }
    activeChatIdRef.current = activeChatId;
    sendQueueRef.current = Promise.resolve();
    setShowScrollDown(false);
    lastChatSwitchTimeRef.current = performance.now();
    if (el && activeChatId) {
      const restored = restoreChatScroll(activeChatId, el);
      if (!restored) {
        el.scrollTop = el.scrollHeight;
        atBottomRef.current = true;
        setShowScrollDown(false);
      } else {
        const isBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 100;
        atBottomRef.current = isBottom;
        setShowScrollDown(!isBottom);
      }
      requestAnimationFrame(() => {
        if (el) {
          const r = restoreChatScroll(activeChatId, el);
          if (!r) el.scrollTop = el.scrollHeight;
        }
      });
      setTimeout(() => {
        if (el) {
          const r = restoreChatScroll(activeChatId, el);
          if (!r) el.scrollTop = el.scrollHeight;
        }
      }, 50);
      setTimeout(() => {
        if (el && atBottomRef.current) {
          el.scrollTop = el.scrollHeight;
        }
      }, 150);
      setTimeout(() => {
        if (el && atBottomRef.current) {
          el.scrollTop = el.scrollHeight;
        }
      }, 350);
    }
    prevMessagesLengthRef.current = messages.length;
  }, [activeChatId]);

  useEffect(() => {
    const handleForceScroll = (e?: Event) => {
      const customDetail = (e as CustomEvent)?.detail;
      if (!customDetail?.chatId || customDetail.chatId === activeChatId) {
        if (messagesContainerRef.current) {
          messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
        }
        requestAnimationFrame(() => {
          if (messagesContainerRef.current) {
            messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
          }
        });
        setTimeout(() => {
          if (messagesContainerRef.current) {
            messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
          }
        }, 50);
      }
    };

    window.addEventListener('orbita:scroll-to-bottom', handleForceScroll);
    return () => window.removeEventListener('orbita:scroll-to-bottom', handleForceScroll);
  }, [activeChatId]);

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (!el) return;

    const wasAdded = messages.length > prevMessagesLengthRef.current;
    prevMessagesLengthRef.current = messages.length;

    if (wasAdded) {
      const lastMsg = messages[messages.length - 1];
      const isOutgoing = Boolean(lastMsg && isMessageOutgoing(lastMsg, myCode, myNickname, activeChat, myUserId));
      const wasAtBottom = atBottomRef.current || (el.scrollHeight - el.scrollTop - el.clientHeight <= 160);

      if (isOutgoing || wasAtBottom) {
        el.scrollTop = el.scrollHeight;
        atBottomRef.current = true;
        setShowScrollDown(false);
        if (activeChatId) {
          saveChatScroll(activeChatId, el);
        }
        setTimeout(() => {
          if (el && atBottomRef.current) {
            el.scrollTop = el.scrollHeight;
          }
        }, 1);
        setTimeout(() => {
          if (el && atBottomRef.current) {
            el.scrollTop = el.scrollHeight;
          }
        }, 60);
      } else {
        setShowScrollDown(true);
      }
    } else if (atBottomRef.current || (el.scrollHeight - el.scrollTop - el.clientHeight <= 240)) {
      el.scrollTop = el.scrollHeight;
      atBottomRef.current = true;
      setShowScrollDown(false);
      if (activeChatId) {
        saveChatScroll(activeChatId, el);
      }
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight;
      });
    }
  }, [messages, myCode, myNickname, activeChat, activeChatId, myUserId]);

  useEffect(() => {
    if (otherUserTyping) {
      const el = messagesContainerRef.current;
      if (!el) return;
      const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 180;
      if (isNearBottom) {
        requestAnimationFrame(() => {
          if (el) el.scrollTop = el.scrollHeight;
        });
      }
    }
  }, [otherUserTyping]);

  useEffect(() => {
    if (activeChatId) {
      inputRef.current?.focus();
    }
  }, [activeChatId]);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (!activeChatId) return;
      if (useChatStore.getState().currentView !== 'chats') return;

      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl) {
        const tagName = activeEl.tagName.toLowerCase();
        if (tagName === 'input' || tagName === 'textarea' || (activeEl.isContentEditable && activeEl !== inputRef.current)) {
          return;
        }
      }

      if (e.ctrlKey || e.altKey || e.metaKey) return;

      if (inputRef.current && document.activeElement !== inputRef.current) {
        if (e.key.length === 1 || e.key === 'Backspace') {
          inputRef.current.focus();
          const sel = window.getSelection();
          if (sel) {
            const range = document.createRange();
            range.selectNodeContents(inputRef.current);
            range.collapse(false);
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [activeChatId]);

  useEffect(() => {
    const handleWindowFocus = () => {
      if (activeChatId && useChatStore.getState().currentView === 'chats') {
        inputRef.current?.focus();
      }
    };
    window.addEventListener('focus', handleWindowFocus);
    return () => window.removeEventListener('focus', handleWindowFocus);
  }, [activeChatId]);

  const handleChatWindowMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target) {
      const isInteractive = target.closest(
        'button, a, input, textarea, select, option, audio, video, [role="button"], [role="menuitem"], [role="dialog"], [role="menu"], .emoji-picker, .modal'
      );
      if (isInteractive) {
        return;
      }
    }
  }, []);

  const handleChatWindowMouseUp = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const sel = window.getSelection();
    if (sel && (!sel.isCollapsed || sel.toString().trim().length > 0)) {
      return;
    }

    const target = e.target as HTMLElement | null;
    if (target) {
      const isInteractiveOrSelectable = target.closest(
        'button, a, input, textarea, select, option, audio, video, [role="button"], [role="menuitem"], [role="dialog"], [role="menu"], .emoji-picker, .modal, .select-text, .selectable-message-text, [data-bubble], [data-message]'
      );
      if (isInteractiveOrSelectable) {
        return;
      }
    }

    if (inputRef.current && document.activeElement !== inputRef.current) {
      inputRef.current.focus();
    }
  }, []);

  const handleChatWindowClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const sel = window.getSelection();
    if (sel && (!sel.isCollapsed || sel.toString().trim().length > 0)) {
      return;
    }

    const target = e.target as HTMLElement | null;
    if (target) {
      const isInteractiveOrSelectable = target.closest(
        'button, a, input, textarea, select, option, audio, video, [role="button"], [role="menuitem"], [role="dialog"], [role="menu"], .emoji-picker, .modal, .select-text, .selectable-message-text, [data-bubble], [data-message]'
      );
      if (isInteractiveOrSelectable) {
        return;
      }
    }

    if (inputRef.current && document.activeElement !== inputRef.current) {
      inputRef.current.focus();
      const s = window.getSelection();
      if (s) {
        const range = document.createRange();
        range.selectNodeContents(inputRef.current);
        range.collapse(false);
        s.removeAllRanges();
        s.addRange(range);
      }
    }
  }, []);

  const showToast = (message: string) => {
    useToastStore.getState().showToast(message, 'text');
  };

  const isOnline = activeChat?.online ?? false;
  const isServerConnected = useConnectionStore((s) => s.isServerConnected);
  const pinnedMessage = activeChat?.pinnedMessage;

  const themeColor = 'var(--accent-color)';

  const startCall = useCallStore((state) => state.startCall);


  const scrollbarTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleIsScrolling = useCallback((scrolling: boolean) => {
    const el = document.querySelector('.custom-chat-scrollbar');
    if (!el) return;
    if (scrolling) {
      if (scrollbarTimeoutRef.current) clearTimeout(scrollbarTimeoutRef.current);
      el.classList.add('is-scrolling');
    } else {
      if (scrollbarTimeoutRef.current) clearTimeout(scrollbarTimeoutRef.current);
      scrollbarTimeoutRef.current = setTimeout(() => {
        el.classList.remove('is-scrolling');
      }, 900);
    }
  }, []);

  const getDateLabel = useCallback((ts: number) => getChatDateLabel(ts, i18n.language), [i18n.language]);

  const {
    chatThumb,
    isChatActive,
    triggerChatActive,
    handleChatMouseLeave,
    handleMessagesWheel,
    handleScroll,
    scrollToBottom,
    scrollToPinnedMessage,
    handleQuoteClick,
    notifyPeerReadBatch,
  } = useChatScroll({
    activeChatId,
    activeChat,
    messages,
    visibleMessages,
    startIndex,
    hasMoreAbove,
    loadMoreAbove,
    renderedCount,
    setRenderedCount,
    messagesContainerRef,
    messagesContentRef,
    atBottomRef,
    lastChatSwitchTimeRef,
    readMessageIdsRef,
    myCode,
    myNickname,
    myUserId,
    readReceiptsEnabled,
    pinnedMessage,
    handleIsScrolling,
    setShowScrollDown,
    setHighlightedIndex,
    headerHeight,
    inputHeight,
  });

  const isChannelOwner = useMemo(() => {
    if (activeChat?.type !== 'channel') return false;
    if (activeChat.isOwner) return true;
    if (activeChat.role === 'owner' || activeChat.role === 'admin') return true;
    if (myNickname && activeChat.creatorNickname && activeChat.creatorNickname.toLowerCase() === myNickname.toLowerCase()) return true;
    if (myUserId) {
      if (activeChat.creatorId && activeChat.creatorId === myUserId) return true;
      if (activeChat.members?.some((m) => m.userId === myUserId && (m.role === 'owner' || m.role === 'admin'))) return true;
    }
    return false;
  }, [activeChat, myUserId, myNickname]);

  const {
    isDragOver,
    handleDragEnter,
    handleDragLeave,
    handleDragOver,
    handleDropFiles,
  } = useChatDragDrop({
    activeChatId,
    sharedSecret,
    maxFileMb: MAX_FILE_MB,
    setAttachedFiles,
    setIsAttachmentModalOpen,
    setIsDiscordFileLimitModalOpen,
  });

  const isPrivateChat = activeChat?.type === 'private';

  const {
    triggerMessage,
    handleSendMessage,
    forwardMessagesToChats,
    handleSendAsTxt,
    handleRetryMessage,
  } = useChatMessageSend({
    activeChatId,
    activeChat,
    myCode,
    myNickname,
    myUserId,
    myAvatarUrl,
    isChannelOwner,
    updateChat,
    addMessage,
    replyingTo,
    setReplyingTo,
    inputText,
    setInputText,
    inputRef,
    sendQueueRef,
    draftDebounceTimerRef,
    setAttachedFiles,
    setIsAttachmentModalOpen,
    atBottomRef,
    setShowScrollDown,
    scrollToBottom,
    stopTyping,
    t,
  });
  triggerMessageRef.current = triggerMessage;

  const {
    triggerEditMessage,
    requestDeleteMessage,
    requestDeleteSelected,
    requestPinMessage,
    requestUnpinMessage,
    handleConfirmAction,
    triggerReactionMessage,
    handleContextMenu,
    handleReply,
    handleEdit,
    handleCopy,
    handleCopyImage,
    handleSaveAs,
    handleCopySelected,
    handleDownloadSelected,
    handleSelectFromMenu,
    isMessagePinned,
  } = useChatMessageActions({
    activeChatId,
    activeChat,
    messages,
    myCode,
    myNickname,
    myUserId,
    sharedSecret,
    isChannelOwner,
    selection,
    pinnedMessage,
    inputRef,
    setReplyingTo,
    setEditingIndex,
    setEditText,
    confirmModal,
    setConfirmModal,
    contextMenu,
    setContextMenu,
    reactionDebounceTimers,
    updateChat,
    triggerMessage,
    t,
  });

  const selectedStats = useMemo(() => {
    if (!selection.isSelectionMode || selection.selectedIds.size === 0) {
      return { canDownload: false, canCopy: false };
    }
    let canDownload = false;
    let canCopy = false;
    for (const m of messages) {
      if (!m.id || !selection.selectedIds.has(m.id)) continue;
      if (m.mediaItems && m.mediaItems.length > 0) {
        canDownload = true;
      } else {
        const p = parseMedia(m);
        if (p.type && p.type !== 'call' && p.type !== 'sticker' && (p.url || m.mediaUrl)) {
          canDownload = true;
        }
      }
      const clean = stripReplyPrefix(m.text)
        .replace(/^\[(?:Photo|Video|GIF|Sticker|Audio|File)\]\s*(?:https?:\/\/\S+)?/i, '')
        .trim();
      if (clean.length > 0) {
        canCopy = true;
      }
      if (canDownload && canCopy) break;
    }
    return { canDownload, canCopy };
  }, [messages, selection.isSelectionMode, selection.selectedIds]);

  const handleEditMessage = async (overrideText?: string) => {
    const textToSave = (typeof overrideText === 'string' ? overrideText : editText).trim();
    if (editingIndex === null || !textToSave) return;
    const idx = editingIndex;
    setEditingIndex(null);
    setEditText('');
    triggerEditMessage(idx, textToSave);
    inputRef.current?.focus();
  };

  const handleOpenForwardForMessage = useCallback((messageIdOrIndex?: any) => {
    let targetMsg: Message | undefined;
    if (typeof messageIdOrIndex === 'string') {
      targetMsg = messages.find((m) => m.id === messageIdOrIndex);
    } else if (typeof messageIdOrIndex === 'number' && messageIdOrIndex >= 0) {
      targetMsg = messages[messageIdOrIndex];
    }
    if (targetMsg) {
      setForwardingMessages([targetMsg]);
      setIsForwardModalOpen(true);
    }
  }, [messages]);

  const handleOpenForwardForSelected = useCallback(() => {
    const selectedMsgs = messages.filter((m) => Boolean(m.id && selection.selectedIds.has(m.id)));
    if (selectedMsgs.length > 0) {
      setForwardingMessages(selectedMsgs);
      setIsForwardModalOpen(true);
    }
  }, [messages, selection.selectedIds]);

  const handleSelectChatToForward = useCallback(async (targetChatIds: string[], comment?: string) => {
    if (!forwardingMessages.length || !targetChatIds.length) return;
    const msgsToFwd = forwardingMessages;
    setIsForwardModalOpen(false);
    selection.exitSelectionMode();
    setForwardingMessages([]);

    if (targetChatIds.length === 1 && !comment?.trim()) {
      const targetChatId = targetChatIds[0];
      useChatStore.getState().setPendingForwardMessages(msgsToFwd);
      if (useChatStore.getState().activeChatId !== targetChatId) {
        useChatStore.getState().setActiveChat(targetChatId);
        useChatStore.getState().setCurrentView('chats');
      }
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
      return;
    }

    await forwardMessagesToChats(targetChatIds, msgsToFwd, comment);
    showToast(t('forward.forwarded_success', 'Сообщения пересланы'));
  }, [forwardingMessages, selection, inputRef, forwardMessagesToChats, t]);

  useChatRealtime({
    activeChatId,
    activeChat,
    messagesContainerRef,
    myCode,
    myNickname,
    myUserId,
    notifyPeerReadBatch,
    setMemberAvatars,
  });

  const isRatchetReady = useMemo(() => {
    if (!activeChat) return false;
    return true;
  }, [activeChat]);

  const pendingForwardMessages = useChatStore((s) => s.pendingForwardMessages);
  const hasPendingForward = Boolean(pendingForwardMessages && pendingForwardMessages.length > 0);
  const canSend = (!!inputText.trim() || !!attachedFiles.length || hasPendingForward) && editingIndex === null && isRatchetReady;

  const {
    isRecording,
    isRecordingPaused,
    recordingTime,
    recordingAmplitude,
    pauseAudioRecording,
    resumeAudioRecording,
    cancelAudioRecording,
    handleStartRecording,
    handleStopRecordingAndSend,
    handleSendVideoCircle,
    handleFilePick,
    handleSendFiles,
    handleAddMoreFiles,
  } = useChatAudioAndFiles({
    activeChatId,
    activeChat,
    isChannelOwner,
    sharedSecret,
    isRatchetReady,
    myCode,
    myNickname,
    myUserId,
    addMessage,
    updateChat,
    triggerMessage,
    attachedFiles,
    setAttachedFiles,
    setIsAttachmentModalOpen,
    setIsDiscordFileLimitModalOpen,
    setIsSendingFiles,
    draftDebounceTimerRef,
    setInputText,
    scrollToBottom,
    showToast,
    t,
  });

  useEffect(() => {
    if (!activeChatId || activeChatId === 'notes' || !typingIndicatorsEnabled) return;
    if (isRecording) {
      ablyService.sendTyping(activeChatId, true, myNickname, 'voice');
      const timer = setInterval(() => {
        if (activeChatId && activeChatId !== 'notes') {
          ablyService.sendTyping(activeChatId, true, myNickname, 'voice');
        }
      }, 1500);
      return () => {
        clearInterval(timer);
        if (activeChatId && activeChatId !== 'notes') {
          ablyService.sendTyping(activeChatId, false, myNickname, 'voice');
        }
      };
    }
  }, [isRecording, activeChatId, myNickname, typingIndicatorsEnabled]);

  const {
    handleLinkClick,
    handleOpenDirectChat,
    handleAudioCallPress,
    handleCallPress,
    handleMediaGoToMessage,
    handleMediaDeleteMessage,
    isSubscribed,
    isSubscribing,
    handleSubscribeToChannel,
    handleMessageButtonClick,
  } = useChatChannelsAndCalls({
    activeChatId,
    activeChat,
    isChannelOwner,
    messages,
    messagesContainerRef,
    atBottomRef,
    lastChatSwitchTimeRef,
    setShowScrollDown,
    setHighlightedIndex,
    setReplyingTo,
    setInputText,
    inputRef,
    setUnsafeLinkData,
    myCode,
    myNickname,
    myUserId,
    memberAvatars,
    voiceCallsEnabled,
    startCall,
    showToast,
    t,
  });

  const handleLobbyVoiceConnect = useCallback(() => {
    if (activeChatId?.startsWith('lobby_')) {
      const voiceRoom = `lobby-voice-${activeChatId}`;
      useCallStore.getState().startCall(activeChatId, 'audio', myNickname || 'User', voiceRoom);
      const currentMyCode = useChatStore.getState().myCode;
      if (currentMyCode) {
        lobbyService.setMemberVoiceChannel(activeChatId, currentMyCode, 'lobby-voice').catch(() => {});
      }
    } else {
      handleAudioCallPress();
    }
  }, [activeChatId, myNickname, handleAudioCallPress]);

  const handleLobbyVoiceDisconnect = useCallback(() => {
    useCallStore.getState().endCall();
    if (activeChatId?.startsWith('lobby_')) {
      const currentMyCode = useChatStore.getState().myCode;
      if (currentMyCode) {
        lobbyService.setMemberVoiceChannel(activeChatId, currentMyCode, null).catch(() => {});
      }
    }
  }, [activeChatId]);


  useEffect(() => {
    return () => {
      if (scrollbarTimeoutRef.current) clearTimeout(scrollbarTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    readMessageIdsRef.current.clear();
  }, [activeChatId]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === 'o') {
        e.preventDefault();
        closeChat();
        return;
      }
      if (!selection.isSelectionMode) return;
      const target = e.target as HTMLElement | null;
      const isEditingField = Boolean(
        target && (
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable
        )
      );
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        const nativeSel = window.getSelection()?.toString();
        if (!nativeSel && !isEditingField) {
          e.preventDefault();
          handleCopySelected();
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !isEditingField && !confirmModal.isOpen) {
        if (activeChat?.type !== 'channel' || isChannelOwner) {
          e.preventDefault();
          requestDeleteSelected();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closeChat, selection.isSelectionMode, handleCopySelected, requestDeleteSelected, confirmModal.isOpen, activeChat?.type, isChannelOwner]);

  useEffect(() => {
    const blockBrowserMenu = (e: MouseEvent) => { const target = e.target as HTMLElement; if (!target.closest('[data-message]')) e.preventDefault(); };
    document.addEventListener('contextmenu', blockBrowserMenu);
    return () => document.removeEventListener('contextmenu', blockBrowserMenu);
  }, []);

  const renderMessage = useCallback((index: number, msg: Message, isSelected: boolean, isSelectionMode: boolean) => {
    const prevMsg = index > 0 ? messagesRef.current[index - 1] : null;
    const nextMsg = index < messagesRef.current.length - 1 ? messagesRef.current[index + 1] : null;

    return (
      <ChatMessageItem
        key={msg.id || `msg_${msg.time}_${index}`}
        index={index}
        msg={msg}
        prevMsg={prevMsg}
        nextMsg={nextMsg}
        myCode={myCode}
        myNickname={myNickname}
        myUserId={myUserId}
        activeChat={activeChat}
        activeChatId={activeChatId}
        sharedSecret={sharedSecret}
        bubbleRadius={bubbleRadius}
        themeColor={themeColor}
        highlightedIndex={highlightedIndex}
        isSelected={isSelected}
        isSelectionMode={isSelectionMode}
        editingIndex={editingIndex}
        editText={editText}
        setEditText={setEditText}
        setEditingIndex={setEditingIndex}
        memberAvatars={memberAvatars}
        isMessagePinned={isMessagePinned}
        getDateLabel={getDateLabel}
        openMediaViewer={openMediaViewer}
        triggerReactionMessage={triggerReactionMessage}
        triggerEditMessage={triggerEditMessage}
        handleMessageClick={handleMessageClick}
        handleContextMenu={handleContextMenu}
        handleCallPress={handleCallPress}
        handleQuoteClick={handleQuoteClick}
        handleLinkClick={handleLinkClick}
        handleMessageButtonClick={handleMessageButtonClick}
        handleOpenDirectChat={handleOpenDirectChat}
        handleRetryMessage={handleRetryMessage}
      />
    );
  }, [myCode, myNickname, myUserId, activeChat, activeChatId, sharedSecret, bubbleRadius, themeColor, highlightedIndex, editingIndex, editText, memberAvatars, isMessagePinned, getDateLabel, openMediaViewer, triggerReactionMessage, triggerEditMessage, handleMessageClick, handleContextMenu, handleCallPress, handleQuoteClick, handleLinkClick, handleMessageButtonClick, handleOpenDirectChat, handleRetryMessage]);



  return (
    <div
      className="flex flex-col h-full w-full bg-transparent overflow-hidden min-h-0 relative"
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDropFiles}
      onMouseDown={handleChatWindowMouseDown}
      onMouseUp={handleChatWindowMouseUp}
      onClick={handleChatWindowClick}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="absolute top-0 left-0 right-0 z-20 pointer-events-none w-full" style={{ backgroundColor: 'transparent' }}>
        <ChatHeader
          headerRef={headerRef}
          activeChatId={activeChatId}
          activeChat={activeChat}
          activeChannelName={activeChannelName || undefined}
          isMobileView={isMobileView}
          onBack={onBack}
          isOnline={isOnline}
          otherUserTyping={otherUserTyping}
          otherUserAction={otherUserAction}
          groupTypingUsers={groupTypingUsers}
          isServerConnected={isServerConnected}
          voiceCallsEnabled={voiceCallsEnabled}
          onAudioCallPress={handleLobbyVoiceConnect}
          onAddMember={() => setIsAddMemberModalOpen(true)}
          onProfileClick={() => setActiveProfileChatId(activeChatId)}
          isSelectionMode={selection.isSelectionMode}
        />

        {selection.isSelectionMode && (
          <SelectionPanel
            selectedCount={selection.selectedIds.size}
            isMobileView={isMobileView}
            canDownload={selectedStats.canDownload}
            canCopy={selectedStats.canCopy}
            onDownload={handleDownloadSelected}
            onCopy={handleCopySelected}
            onDelete={activeChat?.type === 'channel' && !isChannelOwner ? undefined : requestDeleteSelected}
            onForward={handleOpenForwardForSelected}
            onCancel={selection.exitSelectionMode}
          />
        )}

        <ChatPinnedBar
          pinnedMessage={pinnedMessage}
          activeChat={activeChat}
          isChannelOwner={isChannelOwner}
          isMobileView={isMobileView}
          onScrollToPinned={scrollToPinnedMessage}
          onUnpin={requestUnpinMessage}
          onLinkClick={handleLinkClick}
        />
      </div>

      {isLobbyVoice ? (
        <LobbyVoiceStage
          channelName={activeChannelName || ''}
          onConnect={handleLobbyVoiceConnect}
          onDisconnect={handleLobbyVoiceDisconnect}
        />
      ) : (
        <>
        <div
          className="absolute inset-0 flex flex-col overflow-hidden z-10"
          onMouseMove={triggerChatActive}
          onMouseEnter={triggerChatActive}
          onMouseLeave={handleChatMouseLeave}
        >
          <div
            ref={messagesContainerRef}
            onScroll={handleScroll}
            onWheel={handleMessagesWheel}
            className="chat-list-scrollbar flex-1 min-h-0 overflow-y-scroll overflow-x-hidden flex flex-col"
            style={{
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
              height: '100%',
              paddingTop: `${(headerHeight || 56) + (pinnedMessage ? 52 : 0) + 8}px`,
              paddingBottom: `${(inputHeight || 60) + 8}px`,
              paddingLeft: isMobileView ? 0 : '16px',
              paddingRight: isMobileView ? 0 : '16px',
              boxSizing: 'border-box',
              transform: 'translateZ(0)',
              willChange: 'scroll-position',
              overscrollBehaviorY: 'contain',
              overflowAnchor: 'none',
              ['--sticky-date-top' as any]: `${(headerHeight || 56) + (pinnedMessage ? 52 : 0) + 8}px`,
              maskImage: `linear-gradient(to bottom, rgba(0,0,0,0.2) 0px, rgba(0,0,0,0.2) ${(headerHeight || 56) + (pinnedMessage ? 52 : 0) - 4}px, #000 ${(headerHeight || 56) + (pinnedMessage ? 52 : 0)}px, #000 calc(100% - ${(inputHeight || 60)}px), rgba(0,0,0,0.2) calc(100% - ${(inputHeight || 60) - 8}px), rgba(0,0,0,0.2) 100%)`,
              WebkitMaskImage: `linear-gradient(to bottom, rgba(0,0,0,0.2) 0px, rgba(0,0,0,0.2) ${(headerHeight || 56) + (pinnedMessage ? 52 : 0) - 4}px, #000 ${(headerHeight || 56) + (pinnedMessage ? 52 : 0)}px, #000 calc(100% - ${(inputHeight || 60)}px), rgba(0,0,0,0.2) calc(100% - ${(inputHeight || 60) - 8}px), rgba(0,0,0,0.2) 100%)`,
            }}
          >
          <div
            ref={messagesContentRef}
            style={{
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
              maxWidth: isMobileView ? '100%' : '720px',
              margin: '0 auto',
              minHeight: '100%',
              flex: '1 0 auto',
              padding: isMobileView ? '0 8px' : '0px',
              boxSizing: 'border-box',
            }}
          >
            {messages.length === 0 ? (
              activeChat?.type === 'channel' ? (
                <ChannelEmptyCard key={activeChat.id} chat={activeChat} />
              ) : activeChat?.type === 'group' ? (
                <GroupEmptyCard key={activeChat.id} chat={activeChat} />
              ) : (
                <EmptyChatGreeting
                  onSendGreeting={(stk) => {
                    if (stk) {
                      handleSendSticker(stk);
                    } else {
                      triggerMessage('👋');
                    }
                  }}
                  chatId={activeChatId}
                />
              )
            ) : (
              <MessageList
                messages={visibleMessages}
                allMessages={messages}
                startIndex={startIndex}
                selectedIds={selection.selectedIds}
                isSelectionMode={selection.isSelectionMode}
                dateLanguage={i18n.language}
                renderFn={renderMessage}
              />
            )}

            <div style={{ height: '10px', flexShrink: 0 }} />
          </div>
        </div>

        {chatThumb && (
          <>
            <div
              className="chat-overlay-scroll-track"
              onMouseDown={(e) => handleScrollbarTrackMouseDown(e, messagesContainerRef.current)}
              style={{
                top: `${(headerHeight || 56) + 6}px`,
                bottom: `${(inputHeight || 60) + 6}px`,
                opacity: isChatActive ? 1 : 0,
              }}
            />

            <div
              className="chat-overlay-scroll-thumb"
              onMouseDown={(e) => handleScrollbarThumbMouseDown(e, messagesContainerRef.current)}
              style={{
                top: chatThumb.top + (headerHeight || 56) + 6,
                height: chatThumb.height,
                opacity: isChatActive ? 1 : 0,
              }}
            />
          </>
        )}

        <ChatScrollToBottomButton
          show={showScrollDown}
          unreadCount={unreadCount}
          isMobileView={isMobileView}
          bottomOffset={(inputHeight || 60) + 16}
          onClick={() => scrollToBottom(false)}
        />
      </div>

      <div
        ref={inputWrapperRef}
        className="mt-auto relative z-20 w-full pointer-events-none"
        style={{ backgroundColor: 'transparent' }}
      >
      {activeChat?.type === 'channel' && !isChannelOwner ? (
        !isSubscribed ? (
          <div
            style={{
              padding: '12px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              margin: '0 auto',
              pointerEvents: 'auto',
            }}
          >
            <button
              onClick={handleSubscribeToChannel}
              disabled={isSubscribing}
              aria-label={t('channel_settings.subscribe', 'Подписаться')}
              style={{
                width: '100%',
                maxWidth: '280px',
                padding: '11px 28px',
                borderRadius: '9999px',
                border: 'none',
                outline: 'none',
                background: 'var(--accent-gradient, var(--accent-color, #5865F2))',
                color: '#ffffff',
                fontSize: '14.5px',
                fontWeight: 600,
                cursor: isSubscribing ? 'default' : 'pointer',
                opacity: isSubscribing ? 0.7 : 1,
                transition: 'background 0.2s ease, opacity 0.2s ease, transform 0.1s ease',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 2px 10px var(--accent-glow, rgba(88, 101, 242, 0.25))',
              }}
              onMouseDown={(e) => {
                if (!isSubscribing) (e.currentTarget as HTMLElement).style.transform = 'scale(0.98)';
              }}
              onMouseUp={(e) => {
                (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
              }}
            >
              {t('channel_settings.subscribe', 'Подписаться')}
            </button>
          </div>
        ) : null
      ) : (
        <div style={{ pointerEvents: 'auto' }}>
          <MessageInput
            key={activeChatId || 'empty'}
            isMobileView={isMobileView}
            inputText={inputText}
            setInputText={handleSetInputText}
            editingIndex={editingIndex}
            editingOriginalText={editingIndex !== null && messages[editingIndex] ? messages[editingIndex].text : ''}
            onCancelEdit={handleCancelEdit}
            editText={editText}
            setEditText={setEditText}
            replyingTo={replyingTo}
            setReplyingTo={setReplyingTo}
            isRecording={isRecording}
            isRecordingPaused={isRecordingPaused}
            recordingTime={recordingTime}
            recordingAmplitude={recordingAmplitude}
            onSendMessage={handleSendMessage}
            onEditMessage={handleEditMessage}
            onStartRecording={handleStartRecording}
            onStopRecording={handleStopRecordingAndSend}
            onPauseRecording={pauseAudioRecording}
            onResumeRecording={resumeAudioRecording}
            onCancelRecording={cancelAudioRecording}
            onSendVideoCircle={handleSendVideoCircle}
            onFilePick={handleFilePick}
            onToggleEmoji={toggleEmoji}
            isEmojiOpen={isEmojiPanelOpen}
            canSend={canSend}
            isRatchetReady={isRatchetReady}
            isPrivateChat={isPrivateChat}
            isChannel={activeChat?.type === 'channel'}
            emojiButtonRef={emojiButtonRef}
            inputRef={inputRef}
            onOpenTxtModal={handleOpenTxtModal}
            onEmojiMouseEnter={handleEmojiMouseEnter}
            onEmojiMouseLeave={handleEmojiMouseLeave}
          />
        </div>
      )}
      </div>
        </>
      )}

      <ChatWindowModals
          isDiscordFileLimitModalOpen={isDiscordFileLimitModalOpen}
          setIsDiscordFileLimitModalOpen={setIsDiscordFileLimitModalOpen}
          maxFileMb={MAX_FILE_MB}
          isSendAsTxtModalOpen={isSendAsTxtModalOpen}
          setIsSendAsTxtModalOpen={setIsSendAsTxtModalOpen}
          handleSendAsTxt={handleSendAsTxt}
          inputTextLength={inputText.length}
          confirmModal={confirmModal}
          setConfirmModal={setConfirmModal}
          activeChatId={activeChatId}
          activeChat={activeChat}
          handleConfirmAction={handleConfirmAction}
          mediaViewerState={mediaViewerState}
          setMediaViewerState={setMediaViewerState}
          chatMediaViewerItems={chatMediaViewerItems}
          sharedSecret={sharedSecret}
          handleMediaGoToMessage={handleMediaGoToMessage}
          handleMediaForwardMessage={handleOpenForwardForMessage}
          handleMediaDeleteMessage={handleMediaDeleteMessage}
          isForwardModalOpen={isForwardModalOpen}
          setIsForwardModalOpen={setIsForwardModalOpen}
          messagesToForward={forwardingMessages}
          handleExecuteForward={handleSelectChatToForward}
          onForwardMessage={handleOpenForwardForMessage}
          attachedFiles={attachedFiles}
          isAttachmentModalOpen={isAttachmentModalOpen}
          setIsAttachmentModalOpen={setIsAttachmentModalOpen}
          setAttachedFiles={setAttachedFiles}
          handleAddMoreFiles={handleAddMoreFiles}
          handleSendFiles={handleSendFiles}
          isSendingFiles={isSendingFiles}
          isDragOver={isDragOver}
          contextMenu={contextMenu}
          setContextMenu={setContextMenu}
          handleReply={handleReply}
          handleEdit={handleEdit}
          isMessagePinned={isMessagePinned}
          requestUnpinMessage={requestUnpinMessage}
          requestPinMessage={requestPinMessage}
          requestDeleteMessage={requestDeleteMessage}
          handleCopy={handleCopy}
          handleCopyImage={handleCopyImage}
          handleSaveAs={handleSaveAs}
          handleSelectFromMenu={handleSelectFromMenu}
          triggerReactionMessage={triggerReactionMessage}
          isChannelOwner={isChannelOwner}
          messages={messages}
          handleRetryMessage={handleRetryMessage}
          isEmojiPanelOpen={isEmojiPanelOpen}
          emojiButtonRef={emojiButtonRef}
          headerRef={headerRef}
          handleEmojiSelect={handleEmojiSelect}
          handleEmojiBackspace={handleEmojiBackspace}
          handleSendGif={handleSendGif}
          handleSendSticker={handleSendSticker}
          handleEmojiPanelClose={handleEmojiPanelClose}
          recentEmojis={recentEmojis}
          addRecentEmoji={addRecentEmoji}
          handleEmojiMouseEnter={handleEmojiMouseEnter}
          handleEmojiMouseLeave={handleEmojiMouseLeave}
          setActivePickerTab={setActivePickerTab}
          unsafeLinkData={unsafeLinkData}
          setUnsafeLinkData={setUnsafeLinkData}
          isAddMemberModalOpen={isAddMemberModalOpen}
          setIsAddMemberModalOpen={setIsAddMemberModalOpen}
        />
    </div>
  );
});
ChatWindow.displayName = 'ChatWindow';