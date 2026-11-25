import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useChatStore } from '../../../store/useChatStore';
import { ablyService } from '../../../services/ablyService';
import { htmlToMarkdown } from '../../../utils/messageUtils';

export interface UseChatInputAndTypingProps {
  activeChatId: string | null;
  myNickname: string;
  typingIndicatorsEnabled: boolean;
  setInputText: React.Dispatch<React.SetStateAction<string>>;
  inputRef: React.RefObject<any>;
  editingIndex: number | null;
  setEditText: React.Dispatch<React.SetStateAction<string>>;
  selection: any;
  getOrderedMessageIds?: () => string[];
  triggerMessage?: (
    text: string,
    mediaPayload?: any,
    linkPreviewPayload?: any,
    existingMessageId?: string,
    mediaItemsPayload?: any
  ) => Promise<void> | void;
}

export interface UseChatInputAndTypingReturn {
  stopTyping: () => void;
  handleSetInputText: (text: string) => void;
  draftDebounceTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  isEmojiPanelOpen: boolean;
  activePickerTab: 'emoji' | 'stickers' | 'gif';
  setActivePickerTab: React.Dispatch<React.SetStateAction<'emoji' | 'stickers' | 'gif'>>;
  recentEmojis: string[];
  addRecentEmoji: (emoji: string) => void;
  emojiButtonRef: React.RefObject<HTMLButtonElement | null>;
  handleEmojiSelect: (emoji: string) => void;
  handleEmojiBackspace: () => void;
  handleSendGif: (gifOrUrl: any) => void;
  handleSendSticker: (stickerOrUrl: any) => void;
  handleEmojiPanelClose: () => void;
  toggleEmoji: () => void;
  handleEmojiMouseEnter: () => void;
  handleEmojiMouseLeave: () => void;
  headerRef: React.RefObject<HTMLDivElement | null>;
  headerHeight: number;
  handleMessageClick: (e: React.MouseEvent, messageId: string) => void;
}

export const useChatInputAndTyping = ({
  activeChatId,
  myNickname,
  typingIndicatorsEnabled,
  setInputText,
  inputRef,
  editingIndex,
  setEditText,
  selection,
  getOrderedMessageIds,
  triggerMessage,
}: UseChatInputAndTypingProps): UseChatInputAndTypingReturn => {
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingHeartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isTypingSentRef = useRef<boolean>(false);
  const lastTypingSentTimeRef = useRef<number>(0);
  const draftDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const emojiHoverOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const emojiHoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedSelectionRangeRef = useRef<Range | null>(null);
  const emojiButtonRef = useRef<HTMLButtonElement | null>(null);

  const isEmojiPanelOpen = useChatStore((s) => s.isEmojiPanelOpen);
  const setEmojiPanelOpen = useChatStore((s) => s.setEmojiPanelOpen);
  const getRecentEmojis = useChatStore((s) => s.getRecentEmojis);
  const addRecentEmoji = useChatStore((s) => s.addRecentEmoji);
  const recentEmojis = getRecentEmojis();
  const [activePickerTab, setActivePickerTab] = useState<'emoji' | 'stickers' | 'gif'>('emoji');

  useEffect(() => {
    const handleSelectionChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !inputRef.current) return;
      if (inputRef.current.contains(sel.anchorNode)) {
        savedSelectionRangeRef.current = sel.getRangeAt(0).cloneRange();
      }
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [inputRef]);

  const stopTyping = useCallback(() => {
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (typingHeartbeatRef.current) {
      clearInterval(typingHeartbeatRef.current);
      typingHeartbeatRef.current = null;
    }
    if (activeChatId && activeChatId !== 'notes' && isTypingSentRef.current) {
      ablyService.sendTyping(activeChatId, false, myNickname);
      isTypingSentRef.current = false;
      lastTypingSentTimeRef.current = 0;
    }
  }, [activeChatId, myNickname]);

  const handleSetInputText = useCallback((text: string) => {
    setInputText(text);
    const currentActiveId = activeChatId || useChatStore.getState().activeChatId;
    if (currentActiveId && currentActiveId !== 'notes') {
      if (draftDebounceTimerRef.current) {
        clearTimeout(draftDebounceTimerRef.current);
      }
      draftDebounceTimerRef.current = setTimeout(() => {
        useChatStore.getState().setDraft(currentActiveId, text);
        draftDebounceTimerRef.current = null;
      }, 500);
    }
    if (!currentActiveId || currentActiveId === 'notes' || !typingIndicatorsEnabled) return;

    if (text.trim().length > 0) {
      const now = Date.now();
      if (!isTypingSentRef.current || now - lastTypingSentTimeRef.current >= 4500) {
        ablyService.sendTyping(currentActiveId, true, myNickname);
        isTypingSentRef.current = true;
        lastTypingSentTimeRef.current = now;
      }
      if (!typingHeartbeatRef.current) {
        typingHeartbeatRef.current = setInterval(() => {
          if (activeChatId && activeChatId !== 'notes') {
            ablyService.sendTyping(activeChatId, true, myNickname);
            lastTypingSentTimeRef.current = Date.now();
          }
        }, 4000);
      }
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
      }
      typingTimerRef.current = setTimeout(() => {
        stopTyping();
      }, 5000);
    } else {
      stopTyping();
    }
  }, [activeChatId, myNickname, stopTyping, typingIndicatorsEnabled, setInputText]);

  useEffect(() => {
    if (draftDebounceTimerRef.current) {
      clearTimeout(draftDebounceTimerRef.current);
      draftDebounceTimerRef.current = null;
    }
    if (activeChatId) {
      const savedDraft = useChatStore.getState().draftsByChatId[activeChatId] || '';
      setInputText(savedDraft);
    } else {
      setInputText('');
    }
    return () => {
      if (draftDebounceTimerRef.current) {
        clearTimeout(draftDebounceTimerRef.current);
        draftDebounceTimerRef.current = null;
      }
    };
  }, [activeChatId, setInputText]);

  useEffect(() => {
    if (!activeChatId || activeChatId === 'notes' || !typingIndicatorsEnabled) return;
    const typingUnsubscribe = ablyService.subscribeToTyping(activeChatId);
    return () => {
      typingUnsubscribe();
    };
  }, [activeChatId, typingIndicatorsEnabled]);

  useEffect(() => {
    if (!activeChatId || activeChatId === 'notes' || !typingIndicatorsEnabled) return;
    if (isEmojiPanelOpen && activePickerTab === 'stickers') {
      ablyService.sendTyping(activeChatId, true, myNickname, 'sticker');
      const timer = setInterval(() => {
        if (activeChatId && activeChatId !== 'notes') {
          ablyService.sendTyping(activeChatId, true, myNickname, 'sticker');
        }
      }, 1500);
      return () => {
        clearInterval(timer);
        if (activeChatId && activeChatId !== 'notes') {
          ablyService.sendTyping(activeChatId, false, myNickname, 'sticker');
        }
      };
    }
  }, [isEmojiPanelOpen, activePickerTab, activeChatId, myNickname, typingIndicatorsEnabled]);

  const handleEmojiSelect = (emoji: string) => {
    if (inputRef.current) {
      const el = inputRef.current;
      el.focus();
      const sel = window.getSelection();

      let targetRange: Range | null = null;
      if (
        savedSelectionRangeRef.current &&
        savedSelectionRangeRef.current.startContainer &&
        savedSelectionRangeRef.current.startContainer.isConnected &&
        el.contains(savedSelectionRangeRef.current.commonAncestorContainer)
      ) {
        targetRange = savedSelectionRangeRef.current.cloneRange();
      } else if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        targetRange = sel.getRangeAt(0).cloneRange();
      } else {
        targetRange = document.createRange();
        targetRange.selectNodeContents(el);
        targetRange.collapse(false);
      }

      if (sel && targetRange) {
        sel.removeAllRanges();
        sel.addRange(targetRange);
      }

      let inserted = false;
      try {
        inserted = document.execCommand('insertText', false, emoji);
      } catch {
        inserted = false;
      }

      if (!inserted && targetRange) {
        targetRange.deleteContents();
        const textNode = document.createTextNode(emoji);
        targetRange.insertNode(textNode);
        targetRange.setStartAfter(textNode);
        targetRange.setEndAfter(textNode);
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(targetRange);
        }
      }

      const postSel = window.getSelection();
      if (postSel && postSel.rangeCount > 0 && el.contains(postSel.anchorNode)) {
        savedSelectionRangeRef.current = postSel.getRangeAt(0).cloneRange();
      }

      el.dispatchEvent(new Event('input', { bubbles: true }));

      const currentMd = htmlToMarkdown(el);
      if (editingIndex !== null) {
        setEditText(currentMd);
      } else {
        setInputText(currentMd);
      }
    } else {
      if (editingIndex !== null) {
        setEditText((prev) => prev + emoji);
      } else {
        setInputText((prev) => prev + emoji);
      }
    }
  };

  const handleEmojiBackspace = useCallback(() => {
    if (inputRef.current) {
      const el = inputRef.current;
      el.focus();
      let deleted = false;
      try {
        deleted = document.execCommand('delete');
      } catch {
        deleted = false;
      }
      if (!deleted) {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          if (range.collapsed) {
            range.setStart(el, Math.max(0, range.startOffset - 1));
            range.deleteContents();
          } else {
            range.deleteContents();
          }
        }
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      const currentMd = htmlToMarkdown(el);
      if (editingIndex !== null) {
        setEditText(currentMd);
      } else {
        setInputText(currentMd);
      }
    } else {
      if (editingIndex !== null) {
        setEditText((prev) => prev.slice(0, -1));
      } else {
        setInputText((prev) => prev.slice(0, -1));
      }
    }
  }, [editingIndex, inputRef, setEditText, setInputText]);

  const handleSendGif = (gifOrUrl: any) => {
    let url = typeof gifOrUrl === 'string' ? gifOrUrl : gifOrUrl?.url;
    if (url && url.includes('giphy.com') && /\.gif(\?.*)?$/i.test(url)) {
      url = url.replace(/\/giphy\.gif/i, '/giphy.mp4').replace(/\.gif(\?.*)?$/i, '.mp4$1');
    }
    const rawTitle = typeof gifOrUrl === 'object' && gifOrUrl?.title ? gifOrUrl.title : 'animation';
    const cleanTitle = rawTitle.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 40) || 'animation';
    const fileName = `${cleanTitle}.mp4`;

    triggerMessage?.(`[GIF] ${url}`, {
      type: 'gif' as any,
      url: url,
      name: fileName,
      mime: 'video/mp4',
    });
    setEmojiPanelOpen(false);
  };

  const handleSendSticker = (stickerOrUrl: any) => {
    const url = typeof stickerOrUrl === 'string' ? stickerOrUrl : stickerOrUrl?.url;
    const name = typeof stickerOrUrl === 'object' && stickerOrUrl?.name ? stickerOrUrl.name : 'sticker';
    const isTgs = url?.endsWith('.tgs');

    triggerMessage?.(`[Sticker] ${url}`, {
      type: 'sticker' as any,
      url: url,
      name: name,
      mime: isTgs ? 'application/x-tgsticker' : 'image/webp',
    });
    setEmojiPanelOpen(false);
  };

  const handleEmojiPanelClose = () => {
    if (emojiHoverOpenTimerRef.current) {
      clearTimeout(emojiHoverOpenTimerRef.current);
      emojiHoverOpenTimerRef.current = null;
    }
    if (emojiHoverCloseTimerRef.current) {
      clearTimeout(emojiHoverCloseTimerRef.current);
      emojiHoverCloseTimerRef.current = null;
    }
    setEmojiPanelOpen(false);
    inputRef.current?.focus();
  };

  const toggleEmoji = useCallback(() => {
    if (emojiHoverOpenTimerRef.current) {
      clearTimeout(emojiHoverOpenTimerRef.current);
      emojiHoverOpenTimerRef.current = null;
    }
    if (emojiHoverCloseTimerRef.current) {
      clearTimeout(emojiHoverCloseTimerRef.current);
      emojiHoverCloseTimerRef.current = null;
    }
    setEmojiPanelOpen(!isEmojiPanelOpen);
  }, [isEmojiPanelOpen, setEmojiPanelOpen]);

  const handleEmojiMouseEnter = useCallback(() => {
    if (emojiHoverCloseTimerRef.current) {
      clearTimeout(emojiHoverCloseTimerRef.current);
      emojiHoverCloseTimerRef.current = null;
    }
    if (!useChatStore.getState().isEmojiPanelOpen) {
      if (emojiHoverOpenTimerRef.current) clearTimeout(emojiHoverOpenTimerRef.current);
      emojiHoverOpenTimerRef.current = setTimeout(() => {
        useChatStore.getState().setEmojiPanelOpen(true);
      }, 200);
    }
  }, []);

  const handleEmojiMouseLeave = useCallback(() => {
    if (emojiHoverOpenTimerRef.current) {
      clearTimeout(emojiHoverOpenTimerRef.current);
      emojiHoverOpenTimerRef.current = null;
    }
    if (!useChatStore.getState().isEmojiPanelOpen) return;
    if (emojiHoverCloseTimerRef.current) clearTimeout(emojiHoverCloseTimerRef.current);
    emojiHoverCloseTimerRef.current = setTimeout(() => {
      useChatStore.getState().setEmojiPanelOpen(false);
    }, 300);
  }, []);

  const headerRef = useRef<HTMLDivElement>(null);
  const [headerHeight, setHeaderHeight] = useState(56);

  useEffect(() => {
    if (!headerRef.current) return;
    const observer = new ResizeObserver((entries) => {
      if (typeof document !== 'undefined' && document.body.classList.contains('tg-resizing-sidebar')) return;
      for (const entry of entries) {
        const h = entry.contentRect.height;
        setHeaderHeight((prev) => (Math.abs(prev - h) >= 1 ? h : prev));
      }
    });
    observer.observe(headerRef.current);
    return () => observer.disconnect();
  }, []);

  const handleMessageClick = useCallback((e: React.MouseEvent, messageId: string) => {
    if (selection?.isSelectionMode) {
      e.stopPropagation();
      selection.toggleSelection(messageId, {
        withShift: e.shiftKey,
        orderedIds: getOrderedMessageIds ? getOrderedMessageIds() : undefined,
      });
    }
  }, [selection?.isSelectionMode, selection?.toggleSelection, getOrderedMessageIds]);

  useEffect(() => {
    selection?.clearSelection?.();
  }, [activeChatId, selection?.clearSelection]);

  return {
    stopTyping,
    handleSetInputText,
    draftDebounceTimerRef,
    isEmojiPanelOpen,
    activePickerTab,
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
  };
};
