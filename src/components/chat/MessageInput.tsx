import React, { useRef, useEffect, useState, memo, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useChatStore, type LinkPreviewData } from '../../store/useChatStore';
import { InputContextMenu, FormattingType } from './InputContextMenu';
import { extractFirstUrl, fetchLinkPreview, isOrbitaInviteUrl } from '../../utils/linkPreviewUtils';
import { htmlToMarkdown, markdownToHtml } from '../../utils/messageUtils';
import { supportService } from '../../services/supportService';
import {
  FileWithArrowIcon,
  AttachIcon,
  EmojiIcon,
  MicIcon,
  VideoCircleIcon,
  SendIcon,
  ConfirmEditIcon,
} from './input/MessageInputIcons';
import { MessageInputCommandsMenu } from './input/MessageInputCommandsMenu';
import { MessageInputEmojiAutocomplete, EmojiAutocompleteItem } from './input/MessageInputEmojiAutocomplete';
import { MessageInputMentionMenu } from './input/MessageInputMentionMenu';
import { MessageInputLinkPreview } from './input/MessageInputLinkPreview';
import { MessageInputActionBanner } from './input/MessageInputActionBanner';
import { MessageInputVoiceRecorder } from './input/MessageInputVoiceRecorder';
import { VideoCircleModal } from './input/VideoCircleModal';
import { searchAnimatedEmojis } from '../../lib/animated-emojis';
import { searchEmojis } from '../../lib/emoji-data';

export { htmlToMarkdown, markdownToHtml };

interface MessageInputProps {
  inputText: string;
  setInputText: (text: string) => void;
  editingIndex: number | null;
  editingOriginalText?: string;
  onCancelEdit?: () => void;
  editText: string;
  setEditText: (text: string) => void;
  replyingTo: { index: number; sender: string; text: string; time: number } | null;
  setReplyingTo: (reply: null | { index: number; sender: string; text: string; time: number }) => void;
  isRecording: boolean;
  isRecordingPaused?: boolean;
  recordingTime: number;
  recordingAmplitude?: number;
  onSendMessage: (overrideText?: string, linkPreview?: LinkPreviewData) => void;
  onEditMessage: (overrideText?: string) => void;
  onStopRecording: () => void;
  onStartRecording: () => void;
  onPauseRecording?: () => void;
  onResumeRecording?: () => void;
  onCancelRecording?: () => void;
  onSendVideoCircle?: (circle: {
    filePath: string;
    duration: number;
    width: number;
    height: number;
    size: number;
    mime: string;
    thumbnail?: string | null;
    blurPreview?: string | null;
  }) => void;
  onFilePick: () => void;
  onToggleEmoji: () => void;
  isEmojiOpen: boolean;
  canSend: boolean;
  isPrivateChat: boolean;
  isRatchetReady?: boolean;
  emojiButtonRef: React.RefObject<HTMLButtonElement | null>;
  inputRef?: React.RefObject<HTMLDivElement | null>;
  onOpenTxtModal?: () => void;
  onEmojiMouseEnter?: () => void;
  onEmojiMouseLeave?: () => void;
  isMobileView?: boolean;
}

export const MessageInput = memo<MessageInputProps>(({
  inputText,
  setInputText,
  editingIndex,
  editingOriginalText,
  onCancelEdit,
  editText,
  setEditText,
  replyingTo,
  setReplyingTo,
  isRecording,
  isRecordingPaused = false,
  recordingTime,
  recordingAmplitude = 0,
  onSendMessage,
  onEditMessage,
  onStopRecording,
  onStartRecording,
  onPauseRecording: _onPauseRecording,
  onResumeRecording: _onResumeRecording,
  onCancelRecording,
  onSendVideoCircle,
  onFilePick,
  onToggleEmoji,
  isEmojiOpen,
  canSend,
  isPrivateChat: _isPrivateChat,
  isRatchetReady = true,
  emojiButtonRef,
  inputRef,
  onOpenTxtModal,
  onEmojiMouseEnter,
  onEmojiMouseLeave,
  isMobileView = false,
}) => {
  const { t, i18n } = useTranslation();
  const editorRef = useRef<HTMLDivElement>(null);
  const sendOnEnter = useChatStore((state) => state.sendOnEnter);
  const pendingForwardMessages = useChatStore((state) => state.pendingForwardMessages);
  const setPendingForwardMessages = useChatStore((state) => state.setPendingForwardMessages);
  const anonymousForwardingEnabled = useChatStore((state) => state.anonymousForwardingEnabled);

  const [hoverAttach, setHoverAttach] = useState(false);
  const [hoverEmoji, setHoverEmoji] = useState(false);
  const [hoverMic, setHoverMic] = useState(false);

  const inputContainerRef = useRef<HTMLDivElement>(null);
  const [recordMode, setRecordMode] = useState<'voice' | 'video_note'>('voice');
  const [isVideoCircleModalOpen, setIsVideoCircleModalOpen] = useState(false);
  const [isHoldingVoice, setIsHoldingVoice] = useState(false);
  const [isLockedRecording, setIsLockedRecording] = useState(false);
  const [isCancelIntent, setIsCancelIntent] = useState(false);
  const [lockProgress, setLockProgress] = useState(0);
  const dragStartYRef = useRef(0);
  const dragStartXRef = useRef(0);
  const holdStartTimeRef = useRef(0);
  const hasLockedRef = useRef(false);
  const recordingStartedRef = useRef(false);
  const holdDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isRecording) {
      setIsHoldingVoice(false);
      setIsLockedRecording(false);
      setIsCancelIntent(false);
      setLockProgress(0);
      hasLockedRef.current = false;
      recordingStartedRef.current = false;
    }
  }, [isRecording]);

  useEffect(() => {
    return () => {
      if (holdDelayTimerRef.current) {
        clearTimeout(holdDelayTimerRef.current);
        holdDelayTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!isHoldingVoice) return;

    const handlePointerMove = (e: MouseEvent) => {
      if (hasLockedRef.current) return;
      const deltaY = dragStartYRef.current - e.clientY;
      const deltaX = e.clientX - dragStartXRef.current;

      if (!recordingStartedRef.current && (Math.abs(deltaY) > 10 || deltaX < -10)) {
        if (holdDelayTimerRef.current) {
          clearTimeout(holdDelayTimerRef.current);
          holdDelayTimerRef.current = null;
        }
        recordingStartedRef.current = true;
        onStartRecording();
      }

      const progress = Math.min(1, Math.max(0, deltaY / 80));
      setLockProgress(progress);

      const rect = inputContainerRef.current?.getBoundingClientRect();
      const outside = Boolean(
        deltaX < -90 ||
        (rect &&
          (e.clientX < rect.left - 40 ||
            e.clientX > rect.right + 40 ||
            e.clientY < rect.top - 120 ||
            e.clientY > rect.bottom + 60))
      );
      setIsCancelIntent(outside);

      if (deltaY >= 80 && recordingStartedRef.current) {
        hasLockedRef.current = true;
        setIsLockedRecording(true);
        setIsCancelIntent(false);
        setIsHoldingVoice(false);
      }
    };

    const handlePointerUp = (e: MouseEvent) => {
      setIsHoldingVoice(false);
      setIsCancelIntent(false);
      if (holdDelayTimerRef.current) {
        clearTimeout(holdDelayTimerRef.current);
        holdDelayTimerRef.current = null;
      }

      if (hasLockedRef.current) {
        return;
      }

      const elapsed = Date.now() - holdStartTimeRef.current;
      const deltaX = e.clientX - dragStartXRef.current;

      if (!recordingStartedRef.current && elapsed < 220) {
        setRecordMode((prev) => (prev === 'voice' ? 'video_note' : 'voice'));
        return;
      }

      if (elapsed < 400 || deltaX < -90) {
        if (onCancelRecording) onCancelRecording();
        return;
      }

      const rect = inputContainerRef.current?.getBoundingClientRect();
      if (
        rect &&
        (e.clientX < rect.left - 40 ||
          e.clientX > rect.right + 40 ||
          e.clientY < rect.top - 120 ||
          e.clientY > rect.bottom + 60)
      ) {
        if (onCancelRecording) onCancelRecording();
        return;
      }

      onStopRecording();
    };

    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('mouseup', handlePointerUp);

    return () => {
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('mouseup', handlePointerUp);
    };
  }, [isHoldingVoice, onCancelRecording, onStartRecording, onStopRecording]);

  const handleMicMouseDown = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !isRatchetReady) return;
    e.preventDefault();
    if (recordMode === 'video_note') {
      setIsVideoCircleModalOpen(true);
      return;
    }
    setIsHoldingVoice(true);
    setIsLockedRecording(false);
    setLockProgress(0);
    dragStartYRef.current = e.clientY;
    dragStartXRef.current = e.clientX;
    holdStartTimeRef.current = Date.now();
    hasLockedRef.current = false;
    recordingStartedRef.current = false;
    if (holdDelayTimerRef.current) clearTimeout(holdDelayTimerRef.current);
    holdDelayTimerRef.current = setTimeout(() => {
      holdDelayTimerRef.current = null;
      if (!recordingStartedRef.current) {
        recordingStartedRef.current = true;
        onStartRecording();
      }
    }, 180);
  }, [isRatchetReady, recordMode, onStartRecording]);

  useEffect(() => {
    setHoverMic(false);
    setHoverAttach(false);
    setHoverEmoji(false);
  }, [isRecording]);

  const [contextMenuPos, setContextMenuPos] = useState({ x: 0, y: 0 });
  const [isContextMenuOpen, setIsContextMenuOpen] = useState(false);
  const [hasSelection, setHasSelection] = useState(false);
  const savedRangeRef = useRef<Range | null>(null);
  const historyRef = useRef<Array<{ html: string; start: number; end: number }>>([{ html: '', start: 0, end: 0 }]);
  const historyIndexRef = useRef<number>(0);
  const [historyMeta, setHistoryMeta] = useState<{ canUndo: boolean; canRedo: boolean }>({ canUndo: false, canRedo: false });

  const [linkModalData, setLinkModalData] = useState<{ open: boolean; text: string; url: string; range: Range | null }>({ open: false, text: '', url: '', range: null });

  const currentText = editingIndex !== null ? editText : inputText;
  const setCurrentText = editingIndex !== null ? setEditText : setInputText;

  const linkPreviewsEnabled = useChatStore((state) => state.linkPreviewsEnabled);
  const [liveLinkPreview, setLiveLinkPreview] = useState<LinkPreviewData | null>(null);
  const [dismissedUrl, setDismissedUrl] = useState<string | null>(null);

  const linkPreviewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeChatId = useChatStore((state) => state.activeChatId);
  const [slashQuery, setSlashQuery] = useState('');
  const [showCommandsMenu, setShowCommandsMenu] = useState(false);
  const [selectedCommandIndex, setSelectedCommandIndex] = useState(0);

  const availableCommands = useMemo(() => {
    if (activeChatId === 'system_support') {
      if (supportService.isAdmin) {
        return [
          { command: '/reply', desc: t('commands.support_admin_reply_desc', 'Ответить на обращение: /reply #T-XXXXX <текст>') },
          { command: '/tickets', desc: t('commands.support_admin_tickets_desc', 'Показать список открытых обращений') },
          { command: '/help', desc: t('support.admin_help', 'Справка администратора поддержки') },
        ];
      }
      return [
        { command: '/start', desc: t('commands.support_start_desc', 'Начать диалог с поддержкой') },
        { command: '/ticket', desc: t('commands.support_ticket_desc', 'Проверить статус обращений') },
        { command: '/help', desc: t('commands.support_help_desc', 'Как получить помощь') },
        { command: '/faq', desc: t('commands.support_faq_desc', 'Частые вопросы перед обращением') },
      ];
    }
    return [
      { command: '/start', desc: t('commands.start_desc', 'Запустить бота и получить приветствие') },
      { command: '/help', desc: t('commands.help_desc', 'Справка и список возможностей') },
      { command: '/backup', desc: t('commands.backup_desc', 'Инструкция и создание резервной копии') },
      { command: '/security', desc: t('commands.security_desc', 'Сквозное шифрование и безопасность') },
      { command: '/privacy', desc: t('commands.privacy_desc', 'Конфиденциальность и скрытие ID') },
      { command: '/calls', desc: t('commands.calls_desc', 'Голосовые и видеозвонки P2P') },
      { command: '/appearance', desc: t('commands.appearance_desc', 'Оформление, темы и кастомизация') },
      { command: '/network', desc: t('commands.network_desc', 'Сеть, WebRTC и прокси') },
      { command: '/proxy', desc: t('commands.proxy_desc', 'Настройки сетевого прокси') },
      { command: '/faq', desc: t('commands.faq_desc', 'Часто задаваемые вопросы') },
      { command: '/about', desc: t('commands.about_desc', 'О мессенджере Orbita') },
    ];
  }, [activeChatId, t]);

  const filteredCommands = useMemo(() => {
    if (!slashQuery.startsWith('/')) return [];
    const q = slashQuery.slice(1).toLowerCase().trim();
    if (!q) return availableCommands;
    return availableCommands.filter((c) => c.command.slice(1).toLowerCase().includes(q) || c.desc.toLowerCase().includes(q));
  }, [availableCommands, slashQuery]);

  const executeCommand = useCallback((cmdStr: string) => {
    setShowCommandsMenu(false);
    setSlashQuery('');
    if (cmdStr === '/reply') {
      setCurrentText('/reply ');
      if (editorRef.current) {
        editorRef.current.innerHTML = '/reply ';
        setIsEditorEmpty(false);
        placeCaretAtEnd(editorRef.current);
      }
      return;
    }
    if (editorRef.current) {
      editorRef.current.innerHTML = '';
      setIsEditorEmpty(true);
    }
    setCurrentText('');
    onSendMessage(cmdStr);
  }, [onSendMessage, setCurrentText]);

  const [emojiQuery, setEmojiQuery] = useState('');
  const [showEmojiAutocomplete, setShowEmojiAutocomplete] = useState(false);
  const [selectedEmojiIndex, setSelectedEmojiIndex] = useState(0);
  const [showMentionMenu, setShowMentionMenu] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [selectedMentionIndex, setSelectedMentionIndex] = useState(0);
  const activeChatObj = useChatStore((state) => state.chats.find((c) => c.id === state.activeChatId));
  const myCodeForMention = useChatStore((state) => state.myCode) || '';
  const filteredMentionMembers = useMemo(() => {
    if (!showMentionMenu || activeChatObj?.type !== 'group') return [];
    const members = activeChatObj.members || [];
    const q = mentionQuery.trim().toLowerCase();
    return members
      .filter((m) => m.userCode && m.userCode !== myCodeForMention)
      .filter((m) => {
        if (!q) return true;
        return (
          (m.nickname || '').toLowerCase().includes(q) ||
          (m.username || '').toLowerCase().includes(q) ||
          m.userCode.toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [showMentionMenu, activeChatObj, mentionQuery, myCodeForMention]);

  const filteredEmojis = useMemo<EmojiAutocompleteItem[]>(() => {
    if (!emojiQuery || emojiQuery.trim().length === 0) return [];
    const q = emojiQuery.toLowerCase().trim();
    const results: EmojiAutocompleteItem[] = [];
    const seen = new Set<string>();

    const animatedMatches = searchAnimatedEmojis(q);
    for (const item of animatedMatches) {
      if (results.length >= 10) break;
      results.push({
        id: item.id,
        char: item.char,
        name: item.name,
        path: item.path,
      });
      seen.add(item.char);
      seen.add(item.id);
    }

    if (results.length < 10) {
      const staticMatches = searchEmojis(q);
      for (const item of staticMatches) {
        if (results.length >= 10) break;
        if (!seen.has(item.char) && !seen.has(item.id)) {
          results.push({
            id: item.id,
            char: item.char,
            name: item.name,
          });
          seen.add(item.char);
          seen.add(item.id);
        }
      }
    }

    return results;
  }, [emojiQuery]);

  const executeEmojiAutocomplete = useCallback((item: EmojiAutocompleteItem) => {
    setShowEmojiAutocomplete(false);
    setEmojiQuery('');
    const el = editorRef.current;
    if (!el) return;

    el.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    const node = range.startContainer;
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent || '';
      const textBefore = text.slice(0, range.startOffset);
      const match = textBefore.match(/(?:^|\s):([a-zA-Zа-яА-Я0-9_+-]{1,20})$/);
      if (match) {
        const queryLen = match[1].length + 1;
        const matchStart = Math.max(0, range.startOffset - queryLen);
        range.setStart(node, matchStart);
        range.setEnd(node, range.startOffset);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }

    const emojiText = item.char ? `${item.char} ` : `:${item.id}: `;
    let inserted = false;
    try {
      inserted = document.execCommand('insertText', false, emojiText);
    } catch {
      inserted = false;
    }

    if (!inserted) {
      range.deleteContents();
      const textNode = document.createTextNode(emojiText);
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.setEndAfter(textNode);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    handleEditorInput();
  }, []);

  const executeMentionAutocomplete = useCallback((member: { nickname?: string; username?: string | null; userCode: string }) => {
    setShowMentionMenu(false);
    setMentionQuery('');
    const el = editorRef.current;
    if (!el) return;

    el.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    const node = range.startContainer;
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent || '';
      const textBefore = text.slice(0, range.startOffset);
      const match = textBefore.match(/(?:^|\s)@([a-zA-Zа-яА-Я0-9_.-]{0,32})$/);
      if (match) {
        const queryLen = match[1].length + 1;
        const matchStart = Math.max(0, range.startOffset - queryLen);
        range.setStart(node, matchStart);
        range.setEnd(node, range.startOffset);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }

    const tagName = (member.username || member.nickname || member.userCode).replace(/\s+/g, '_');
    const mentionText = `@${tagName} `;
    let inserted = false;
    try {
      inserted = document.execCommand('insertText', false, mentionText);
    } catch {
      inserted = false;
    }

    if (!inserted) {
      range.deleteContents();
      const textNode = document.createTextNode(mentionText);
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.setEndAfter(textNode);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    handleEditorInput();
  }, []);

  useEffect(() => {
    const trimmed = currentText.trim();
    if (trimmed.startsWith('/')) {
      setSlashQuery(trimmed);
      setShowCommandsMenu(true);
      setSelectedCommandIndex(0);
    } else {
      setShowCommandsMenu(false);
      setSlashQuery('');
    }
  }, [currentText]);

  useEffect(() => {
    if (!linkPreviewsEnabled || editingIndex !== null) {
      setLiveLinkPreview(null);
      return;
    }
    if (linkPreviewTimerRef.current) clearTimeout(linkPreviewTimerRef.current);
    linkPreviewTimerRef.current = setTimeout(() => {
      const url = extractFirstUrl(currentText);
      if (!url || url === dismissedUrl || isOrbitaInviteUrl(url)) {
        if (!url) setDismissedUrl(null);
        setLiveLinkPreview(null);
        return;
      }
      let isMounted = true;
      fetchLinkPreview(url).then((data) => {
        if (isMounted) {
          setLiveLinkPreview(data);
        }
      });
    }, 400);

    return () => {
      if (linkPreviewTimerRef.current) clearTimeout(linkPreviewTimerRef.current);
    };
  }, [currentText, linkPreviewsEnabled, dismissedUrl, editingIndex]);

  const [isEditorEmpty, setIsEditorEmpty] = useState(!currentText.trim());

  useEffect(() => {
    if (inputRef) {
      (inputRef as React.MutableRefObject<HTMLDivElement | null>).current = editorRef.current;
    }
  }, [inputRef]);

  const placeCaretAtEnd = (el: HTMLElement) => {
    el.focus();
    if (typeof window.getSelection !== 'undefined' && typeof document.createRange !== 'undefined') {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
  };

  useEffect(() => {
    if (editorRef.current) {
      setTimeout(() => {
        if (editorRef.current) {
          placeCaretAtEnd(editorRef.current);
        }
      }, 0);
    }
  }, [editingIndex, replyingTo, activeChatId]);

  const isInternalInputRef = useRef(false);
  const syncDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevEditingIndexRef = useRef(editingIndex);

  useEffect(() => {
    return () => {
      if (syncDebounceTimerRef.current) {
        clearTimeout(syncDebounceTimerRef.current);
        syncDebounceTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (editorRef.current) {
      if (editingIndex !== prevEditingIndexRef.current) {
        prevEditingIndexRef.current = editingIndex;
        editorRef.current.innerHTML = currentText ? markdownToHtml(currentText, 'inherit', true) : '';
        setIsEditorEmpty(currentText.trim() === '');
        setTimeout(() => {
          if (editorRef.current) {
            placeCaretAtEnd(editorRef.current);
          }
        }, 0);
        return;
      }

      if (document.activeElement === editorRef.current) {
        return;
      }

      if (isInternalInputRef.current) {
        isInternalInputRef.current = false;
        return;
      }

      if (currentText === '') {
        if (editorRef.current.innerHTML !== '') {
          editorRef.current.innerHTML = '';
        }
        setIsEditorEmpty(true);
        return;
      }

      const currentMd = htmlToMarkdown(editorRef.current);
      if (currentMd.trim() !== currentText.trim()) {
        editorRef.current.innerHTML = markdownToHtml(currentText, 'inherit', true);
        setIsEditorEmpty(currentText.trim() === '');
        setTimeout(() => {
          if (editorRef.current) {
            editorRef.current.focus({ preventScroll: true });
          }
        }, 0);
      }
    }
  }, [currentText, editingIndex]);

  const syncHistoryFlags = useCallback(() => {
    const idx = historyIndexRef.current;
    const len = historyRef.current.length;
    const next = { canUndo: idx > 0, canRedo: idx < len - 1 };
    setHistoryMeta((prev) => (prev.canUndo === next.canUndo && prev.canRedo === next.canRedo ? prev : next));
  }, []);

  const getSelectionOffsets = useCallback((root: HTMLElement): { start: number; end: number } => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !root.contains(sel.anchorNode)) {
      const total = (root.textContent || '').length;
      return { start: total, end: total };
    }
    const range = sel.getRangeAt(0);
    const calcOffset = (container: Node, offset: number) => {
      const pre = document.createRange();
      pre.selectNodeContents(root);
      try {
        pre.setEnd(container, offset);
      } catch {
        return 0;
      }
      return pre.toString().length;
    };
    const start = calcOffset(range.startContainer, range.startOffset);
    const end = range.collapsed ? start : calcOffset(range.endContainer, range.endOffset);
    return { start, end };
  }, []);

  const restoreSelectionOffsets = useCallback((root: HTMLElement, start: number, end: number) => {
    const sel = window.getSelection();
    if (!sel) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    let currentOffset = 0;
    let startNode: Node | null = null;
    let startPos = 0;
    let endNode: Node | null = null;
    let endPos = 0;
    let node: Node | null = walker.nextNode();
    while (node) {
      const len = (node.textContent || '').length;
      if (!startNode && currentOffset + len >= start) {
        startNode = node;
        startPos = Math.max(0, start - currentOffset);
      }
      if (!endNode && currentOffset + len >= end) {
        endNode = node;
        endPos = Math.max(0, end - currentOffset);
        break;
      }
      currentOffset += len;
      node = walker.nextNode();
    }
    const range = document.createRange();
    if (startNode && endNode) {
      range.setStart(startNode, startPos);
      range.setEnd(endNode, endPos);
    } else {
      range.selectNodeContents(root);
      range.collapse(false);
    }
    sel.removeAllRanges();
    sel.addRange(range);
    savedRangeRef.current = range.cloneRange();
  }, []);

  const pushHistorySnapshot = useCallback((force = false) => {
    const el = editorRef.current;
    if (!el) return;
    const html = el.innerHTML;
    const current = historyRef.current[historyIndexRef.current];
    if (!force && current && current.html === html) return;
    const { start, end } = getSelectionOffsets(el);
    const nextStack = historyRef.current.slice(0, historyIndexRef.current + 1);
    nextStack.push({ html, start, end });
    if (nextStack.length > 100) {
      nextStack.shift();
    }
    historyRef.current = nextStack;
    historyIndexRef.current = nextStack.length - 1;
    syncHistoryFlags();
  }, [getSelectionOffsets, syncHistoryFlags]);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    historyRef.current = [{ html: el.innerHTML, start: 0, end: 0 }];
    historyIndexRef.current = 0;
    syncHistoryFlags();
  }, [activeChatId, syncHistoryFlags]);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          (active !== editorRef.current && active.getAttribute('contenteditable') === 'true') ||
          active.closest('[role="dialog"]') ||
          active.closest('.modal-container') ||
          active.closest('.orbita-modal'))
      ) {
        return;
      }
      if (e.key.length === 1 && editorRef.current && active !== editorRef.current) {
        editorRef.current.focus({ preventScroll: true });
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, []);

  const cancelCurrentAction = () => {
    setShowEmojiAutocomplete(false);
    setEmojiQuery('');
    if (editingIndex !== null) {
      if (onCancelEdit) {
        onCancelEdit();
      } else {
        setEditText('');
      }
    } else if (replyingTo) {
      setReplyingTo(null);
    } else if (pendingForwardMessages) {
      setPendingForwardMessages(null);
    }
    if (editorRef.current) {
      editorRef.current.focus({ preventScroll: true });
    }
  };

  const syncEditorToState = useCallback(() => {
    if (editorRef.current) {
      isInternalInputRef.current = true;
      const rawText = (editorRef.current.textContent || '').replace(/\u200B/g, '');
      const empty = rawText.trim() === '' && !editorRef.current.querySelector('br, blockquote');
      if (rawText === '' && editorRef.current.innerHTML !== '') {
        editorRef.current.innerHTML = '';
      }
      setIsEditorEmpty(rawText.trim() === '');
      const md = rawText.trim() === '' && empty ? '' : htmlToMarkdown(editorRef.current).replace(/\u200B/g, '');
      setCurrentText(md);
    }
  }, [setCurrentText]);

  const handleEditorInput = () => {
    const el = editorRef.current;
    if (!el) return;
    isInternalInputRef.current = true;
    const raw = (el.textContent || '').replace(/\u200B/g, '');
    const empty = raw.trim() === '';
    if (empty !== isEditorEmpty) {
      setIsEditorEmpty(empty);
    }
    pushHistorySnapshot();

    const trimmed = raw.trim();
    if (trimmed.startsWith('/')) {
      setSlashQuery(trimmed);
      setShowCommandsMenu(true);
      setSelectedCommandIndex(0);
      setShowEmojiAutocomplete(false);
      setEmojiQuery('');
    } else {
      setShowCommandsMenu(false);
      setSlashQuery('');

      const sel = window.getSelection();
      let foundColon = false;
      if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        const range = sel.getRangeAt(0);
        const node = range.startContainer;
        if (node.nodeType === Node.TEXT_NODE) {
          const textBefore = (node.textContent || '').slice(0, range.startOffset);
          const match = textBefore.match(/(?:^|\s):([a-zA-Zа-яА-Я0-9_+-]{1,20})$/);
          if (match) {
            setEmojiQuery(match[1]);
            setShowEmojiAutocomplete(true);
            setSelectedEmojiIndex(0);
            foundColon = true;
          }
        }
      }
      if (!foundColon) {
        setShowEmojiAutocomplete(false);
        setEmojiQuery('');
      }

      let foundMention = false;
      if (activeChatObj?.type === 'group' && sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        const range = sel.getRangeAt(0);
        const node = range.startContainer;
        if (node.nodeType === Node.TEXT_NODE) {
          const textBefore = (node.textContent || '').slice(0, range.startOffset);
          const match = textBefore.match(/(?:^|\s)@([a-zA-Zа-яА-Я0-9_.-]{0,32})$/);
          if (match) {
            setMentionQuery(match[1]);
            setShowMentionMenu(true);
            setSelectedMentionIndex(0);
            foundMention = true;
          }
        }
      }
      if (!foundMention) {
        setShowMentionMenu(false);
        setMentionQuery('');
      }
    }

    if (empty) {
      if (syncDebounceTimerRef.current) {
        clearTimeout(syncDebounceTimerRef.current);
        syncDebounceTimerRef.current = null;
      }
      setCurrentText('');
      const currentChatId = activeChatId || useChatStore.getState().activeChatId;
      if (currentChatId) {
        useChatStore.getState().clearDraft(currentChatId);
      }
      return;
    }

    if (syncDebounceTimerRef.current) clearTimeout(syncDebounceTimerRef.current);
    syncDebounceTimerRef.current = setTimeout(() => {
      syncEditorToState();
    }, 200);
  };

  const handleSend = () => {
    if (!isRatchetReady) return;
    setShowCommandsMenu(false);
    setSlashQuery('');
    setShowEmojiAutocomplete(false);
    setEmojiQuery('');
    if (syncDebounceTimerRef.current) {
      clearTimeout(syncDebounceTimerRef.current);
      syncDebounceTimerRef.current = null;
    }
    let textToSend = currentText;
    if (editorRef.current) {
      textToSend = htmlToMarkdown(editorRef.current).replace(/\u200B/g, '');
      editorRef.current.innerHTML = '';
      setIsEditorEmpty(true);
      historyRef.current = [{ html: '', start: 0, end: 0 }];
      historyIndexRef.current = 0;
      savedRangeRef.current = null;
      syncHistoryFlags();
    }
    isInternalInputRef.current = false;
    setCurrentText('');
    const targetChatId = activeChatId || useChatStore.getState().activeChatId;
    if (targetChatId) {
      useChatStore.getState().clearDraft(targetChatId);
    }
    const hasForward = Boolean(useChatStore.getState().pendingForwardMessages?.length);
    if (!textToSend.trim() && !hasForward) return;
    if (editingIndex !== null) {
      onEditMessage(textToSend);
      if (onCancelEdit) {
        onCancelEdit();
      } else {
        setEditText('');
      }
    } else {
      onSendMessage(textToSend, liveLinkPreview || undefined);
      setLiveLinkPreview(null);
      setDismissedUrl(null);
    }
  };

  const restoreEditorRange = useCallback((): Range | null => {
    const el = editorRef.current;
    if (!el) return null;
    if (document.activeElement !== el) {
      el.focus({ preventScroll: true });
    }
    const sel = window.getSelection();
    if (!sel) return null;

    if (savedRangeRef.current && el.contains(savedRangeRef.current.startContainer) && el.contains(savedRangeRef.current.endContainer)) {
      const r = savedRangeRef.current.cloneRange();
      sel.removeAllRanges();
      sel.addRange(r);
      return r;
    }

    if (sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      return sel.getRangeAt(0);
    }

    const fallback = document.createRange();
    fallback.selectNodeContents(el);
    fallback.collapse(false);
    sel.removeAllRanges();
    sel.addRange(fallback);
    return fallback;
  }, []);

  const saveCurrentSelection = useCallback(() => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (el && sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      const r = sel.getRangeAt(0);
      savedRangeRef.current = r.cloneRange();
      setHasSelection(!r.collapsed && r.toString().length > 0);
    } else {
      setHasSelection(false);
    }
  }, []);

  const handleUndo = useCallback(() => {
    const el = editorRef.current;
    if (!el || historyIndexRef.current <= 0) return;
    historyIndexRef.current -= 1;
    const snap = historyRef.current[historyIndexRef.current];
    el.innerHTML = snap.html;
    el.focus({ preventScroll: true });
    restoreSelectionOffsets(el, snap.start, snap.end);
    syncHistoryFlags();
    syncEditorToState();
    saveCurrentSelection();
  }, [restoreSelectionOffsets, syncHistoryFlags, syncEditorToState, saveCurrentSelection]);

  const handleRedo = useCallback(() => {
    const el = editorRef.current;
    if (!el || historyIndexRef.current >= historyRef.current.length - 1) return;
    historyIndexRef.current += 1;
    const snap = historyRef.current[historyIndexRef.current];
    el.innerHTML = snap.html;
    el.focus({ preventScroll: true });
    restoreSelectionOffsets(el, snap.start, snap.end);
    syncHistoryFlags();
    syncEditorToState();
    saveCurrentSelection();
  }, [restoreSelectionOffsets, syncHistoryFlags, syncEditorToState, saveCurrentSelection]);

  const findFormatAncestor = (node: Node | null, matcher: (el: HTMLElement) => boolean): HTMLElement | null => {
    const root = editorRef.current;
    let cur: Node | null = node;
    while (cur && cur !== root) {
      if (cur.nodeType === Node.ELEMENT_NODE && matcher(cur as HTMLElement)) {
        return cur as HTMLElement;
      }
      cur = cur.parentNode;
    }
    return null;
  };

  const unwrapElementKeepSelection = (target: HTMLElement, sel: Selection | null) => {
    const parent = target.parentNode;
    if (!parent) return;
    const range = document.createRange();
    const firstChild = target.firstChild;
    const lastChild = target.lastChild;
    while (target.firstChild) {
      parent.insertBefore(target.firstChild, target);
    }
    parent.removeChild(target);
    if (sel && firstChild && lastChild) {
      try {
        range.setStartBefore(firstChild);
        range.setEndAfter(lastChild);
        sel.removeAllRanges();
        sel.addRange(range);
      } catch {}
    }
  };

  const getWordRangeAtCaret = (range: Range): Range | null => {
    if (!range.collapsed || range.startContainer.nodeType !== Node.TEXT_NODE) return null;
    const textNode = range.startContainer;
    const text = textNode.textContent || '';
    const offset = range.startOffset;
    if (!text) return null;
    let start = offset;
    let end = offset;
    while (start > 0 && !/\s/.test(text[start - 1])) start -= 1;
    while (end < text.length && !/\s/.test(text[end])) end += 1;
    if (start === end) return null;
    const wordRange = document.createRange();
    wordRange.setStart(textNode, start);
    wordRange.setEnd(textNode, end);
    return wordRange;
  };

  const handleContextCopy = useCallback(async () => {
    const range = restoreEditorRange();
    if (!range || range.collapsed) return;
    const selectedText = range.toString();
    if (!selectedText) return;
    let copied = false;
    if (window.orbita?.writeClipboardText) {
      try {
        copied = await window.orbita.writeClipboardText(selectedText);
      } catch {
        copied = false;
      }
    }
    if (!copied) {
      try {
        await navigator.clipboard.writeText(selectedText);
      } catch {
        try {
          document.execCommand('copy');
        } catch {}
      }
    }
  }, [restoreEditorRange]);

  const handleContextCut = useCallback(async () => {
    const range = restoreEditorRange();
    if (!range || range.collapsed) return;
    const selectedText = range.toString();
    if (!selectedText) return;
    pushHistorySnapshot(true);
    let copied = false;
    if (window.orbita?.writeClipboardText) {
      try {
        copied = await window.orbita.writeClipboardText(selectedText);
      } catch {
        copied = false;
      }
    }
    if (!copied) {
      try {
        await navigator.clipboard.writeText(selectedText);
      } catch {
        try {
          document.execCommand('copy');
        } catch {}
      }
    }
    range.deleteContents();
    const sel = window.getSelection();
    if (sel) {
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    saveCurrentSelection();
    syncEditorToState();
    pushHistorySnapshot(true);
  }, [restoreEditorRange, pushHistorySnapshot, saveCurrentSelection, syncEditorToState]);

  const handleContextPaste = useCallback(async () => {
    let clipImage: string | null = null;
    if (window.orbita?.readClipboardImage) {
      try {
        clipImage = await window.orbita.readClipboardImage();
      } catch {
        clipImage = null;
      }
    }
    if (!clipImage && typeof navigator !== 'undefined' && navigator.clipboard?.read) {
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imageType = item.types.find((type) => type.startsWith('image/'));
          if (imageType) {
            const blob = await item.getType(imageType);
            clipImage = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result as string);
              reader.readAsDataURL(blob);
            });
            break;
          }
        }
      } catch {}
    }

    let clipText = '';
    if (window.orbita?.readClipboardText) {
      try {
        clipText = await window.orbita.readClipboardText();
      } catch {
        clipText = '';
      }
    }
    if (!clipText) {
      try {
        clipText = await navigator.clipboard.readText();
      } catch {
        clipText = '';
      }
    }

    if (clipImage && !clipText) {
      window.dispatchEvent(new CustomEvent('orbita:paste-clipboard-image', { detail: { dataUrl: clipImage } }));
      return;
    }

    const range = restoreEditorRange();
    if (!range) return;
    if (!clipText) {
      if (clipImage) {
        window.dispatchEvent(new CustomEvent('orbita:paste-clipboard-image', { detail: { dataUrl: clipImage } }));
        return;
      }
      try {
        document.execCommand('paste');
        saveCurrentSelection();
        syncEditorToState();
        pushHistorySnapshot(true);
      } catch {}
      return;
    }
    pushHistorySnapshot(true);
    range.deleteContents();
    const frag = document.createDocumentFragment();
    const lines = clipText.replace(/\r\n/g, '\n').split('\n');
    let lastInserted: Node | null = null;
    lines.forEach((line, idx) => {
      if (idx > 0) {
        const br = document.createElement('br');
        frag.appendChild(br);
        lastInserted = br;
      }
      if (line.length > 0) {
        const tn = document.createTextNode(line);
        frag.appendChild(tn);
        lastInserted = tn;
      }
    });
    range.insertNode(frag);
    const sel = window.getSelection();
    if (sel && lastInserted) {
      const nextRange = document.createRange();
      nextRange.setStartAfter(lastInserted);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }
    saveCurrentSelection();
    syncEditorToState();
    pushHistorySnapshot(true);
  }, [restoreEditorRange, pushHistorySnapshot, saveCurrentSelection, syncEditorToState]);

  const handleContextDelete = useCallback(() => {
    const range = restoreEditorRange();
    if (!range || range.collapsed) return;
    pushHistorySnapshot(true);
    range.deleteContents();
    const sel = window.getSelection();
    if (sel) {
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    saveCurrentSelection();
    syncEditorToState();
    pushHistorySnapshot(true);
  }, [restoreEditorRange, pushHistorySnapshot, saveCurrentSelection, syncEditorToState]);

  const handleContextSelectAll = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }
    saveCurrentSelection();
  }, [saveCurrentSelection]);

  const applyFormatting = (type: FormattingType) => {
    const el = editorRef.current;
    if (!el) return;
    let range = restoreEditorRange();
    if (!range) return;
    const sel = window.getSelection();

    if (type === 'link') {
      setIsContextMenuOpen(false);
      const selected = range.toString();
      setLinkModalData({ open: true, text: selected, url: '', range: range.cloneRange() });
      return;
    }

    pushHistorySnapshot(true);

    const wrapSelectionWith = (createEl: () => HTMLElement, matcher: (node: HTMLElement) => boolean, selectWordIfCollapsed = true) => {
      if (!range) return;
      const existing = findFormatAncestor(range.commonAncestorContainer, matcher);
      if (existing) {
        unwrapElementKeepSelection(existing, sel);
        return;
      }

      if (range.collapsed && selectWordIfCollapsed) {
        const wordRange = getWordRangeAtCaret(range);
        if (wordRange) {
          range = wordRange;
          if (sel) {
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }
      }

      const wrapper = createEl();
      if (range.collapsed) {
        const zwsp = document.createTextNode('\u200B');
        wrapper.appendChild(zwsp);
        range.insertNode(wrapper);
        if (sel) {
          const inner = document.createRange();
          inner.setStart(zwsp, 1);
          inner.collapse(true);
          sel.removeAllRanges();
          sel.addRange(inner);
        }
        return;
      }

      const contents = range.extractContents();
      const nested = Array.from(contents.querySelectorAll('*')).filter((n): n is HTMLElement => matcher(n as HTMLElement));
      nested.forEach((n) => {
        const p = n.parentNode;
        if (!p) return;
        while (n.firstChild) p.insertBefore(n.firstChild, n);
        p.removeChild(n);
      });
      wrapper.appendChild(contents);
      range.insertNode(wrapper);
      if (sel) {
        const newRange = document.createRange();
        newRange.selectNodeContents(wrapper);
        sel.removeAllRanges();
        sel.addRange(newRange);
      }
    };

    switch (type) {
      case 'bold':
        document.execCommand('bold', false);
        break;
      case 'italic':
        document.execCommand('italic', false);
        break;
      case 'underline':
        document.execCommand('underline', false);
        break;
      case 'strikethrough':
        document.execCommand('strikeThrough', false);
        break;
      case 'monospace':
        wrapSelectionWith(
          () => {
            const codeEl = document.createElement('code');
            codeEl.style.fontFamily = 'monospace';
            codeEl.style.backgroundColor = 'rgba(255, 255, 255, 0.12)';
            codeEl.style.padding = '2px 5px';
            codeEl.style.borderRadius = '6px';
            return codeEl;
          },
          (n) => n.tagName.toLowerCase() === 'code' || n.style.fontFamily.includes('monospace')
        );
        break;
      case 'quote':
        wrapSelectionWith(
          () => {
            const blockquoteEl = document.createElement('blockquote');
            blockquoteEl.style.borderLeft = '3px solid var(--accent-color, #7C3AED)';
            blockquoteEl.style.paddingLeft = '8px';
            blockquoteEl.style.margin = '4px 0';
            return blockquoteEl;
          },
          (n) => n.tagName.toLowerCase() === 'blockquote',
          false
        );
        break;
      case 'spoiler':
        wrapSelectionWith(
          () => {
            const spoilerEl = document.createElement('span');
            spoilerEl.className = 'spoiler';
            spoilerEl.setAttribute('data-spoiler', 'true');
            spoilerEl.style.backgroundColor = 'rgba(255, 255, 255, 0.18)';
            spoilerEl.style.filter = 'blur(3px)';
            spoilerEl.style.padding = '0 4px';
            spoilerEl.style.borderRadius = '6px';
            return spoilerEl;
          },
          (n) => n.classList.contains('spoiler') || n.getAttribute('data-spoiler') === 'true'
        );
        break;
      case 'date': {
        const dateLocale = i18n.language === 'ru' ? 'ru-RU' : 'en-US';
        const dateStr = new Date().toLocaleDateString(dateLocale, {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
        range.deleteContents();
        const tn = document.createTextNode(dateStr);
        range.insertNode(tn);
        if (sel) {
          const r = document.createRange();
          r.setStartAfter(tn);
          r.collapse(true);
          sel.removeAllRanges();
          sel.addRange(r);
        }
        break;
      }
      case 'clear': {
        const isFormatTag = (n: HTMLElement) => {
          const tag = n.tagName.toLowerCase();
          return (
            tag === 'b' ||
            tag === 'strong' ||
            tag === 'i' ||
            tag === 'em' ||
            tag === 'u' ||
            tag === 's' ||
            tag === 'strike' ||
            tag === 'del' ||
            tag === 'code' ||
            tag === 'blockquote' ||
            tag === 'a' ||
            n.classList.contains('spoiler') ||
            n.getAttribute('data-spoiler') === 'true' ||
            (tag === 'span' && Boolean(n.getAttribute('style')))
          );
        };
        if (range.collapsed) {
          let ancestor = findFormatAncestor(range.commonAncestorContainer, isFormatTag);
          while (ancestor) {
            unwrapElementKeepSelection(ancestor, sel);
            const curNode = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).commonAncestorContainer : null;
            ancestor = findFormatAncestor(curNode, isFormatTag);
          }
          if (sel && sel.rangeCount > 0 && sel.getRangeAt(0).collapsed) {
            Array.from(el.querySelectorAll('*'))
              .reverse()
              .forEach((node) => {
                if (isFormatTag(node as HTMLElement)) {
                  const p = node.parentNode;
                  if (!p) return;
                  while (node.firstChild) p.insertBefore(node.firstChild, node);
                  p.removeChild(node);
                }
              });
          }
        } else {
          const frag = range.extractContents();
          Array.from(frag.querySelectorAll('*'))
            .reverse()
            .forEach((node) => {
              if (isFormatTag(node as HTMLElement)) {
                const p = node.parentNode;
                if (!p) return;
                while (node.firstChild) p.insertBefore(node.firstChild, node);
                p.removeChild(node);
              }
            });
          const wrapperNodes = Array.from(frag.childNodes);
          range.insertNode(frag);
          let ancestor = findFormatAncestor(range.commonAncestorContainer, isFormatTag);
          while (ancestor) {
            unwrapElementKeepSelection(ancestor, sel);
            const curNode = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).commonAncestorContainer : null;
            ancestor = findFormatAncestor(curNode, isFormatTag);
          }
          if (sel && wrapperNodes.length > 0 && el.contains(wrapperNodes[0])) {
            try {
              const r = document.createRange();
              r.setStartBefore(wrapperNodes[0]);
              r.setEndAfter(wrapperNodes[wrapperNodes.length - 1]);
              sel.removeAllRanges();
              sel.addRange(r);
            } catch {}
          }
        }
        try {
          document.execCommand('removeFormat', false);
        } catch {}
        break;
      }
    }

    saveCurrentSelection();
    syncEditorToState();
    pushHistorySnapshot(true);
    el.focus({ preventScroll: true });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const isCmdOrCtrl = e.ctrlKey || e.metaKey;

    if (isCmdOrCtrl) {
      if (e.code === 'KeyA' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        handleContextSelectAll();
        return;
      }
      if (e.code === 'KeyZ' && !e.altKey) {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if (e.code === 'KeyY' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.code === 'KeyB' || e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        applyFormatting('bold');
        return;
      }
      if (e.code === 'KeyI' || e.key === 'i' || e.key === 'I') {
        e.preventDefault();
        applyFormatting('italic');
        return;
      }
      if (e.code === 'KeyU' || e.key === 'u' || e.key === 'U') {
        e.preventDefault();
        applyFormatting('underline');
        return;
      }
      if (e.code === 'KeyK' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        applyFormatting('link');
        return;
      }
      if (e.shiftKey) {
        if (e.code === 'KeyX' || e.key === 'X' || e.key === 'x') {
          e.preventDefault();
          applyFormatting('strikethrough');
          return;
        }
        if (e.code === 'KeyM' || e.key === 'M' || e.key === 'm') {
          e.preventDefault();
          applyFormatting('monospace');
          return;
        }
        if (e.code === 'KeyP' || e.key === 'P' || e.key === 'p') {
          e.preventDefault();
          applyFormatting('spoiler');
          return;
        }
        if (e.code === 'Period' || e.key === '>' || e.key === '.') {
          e.preventDefault();
          applyFormatting('quote');
          return;
        }
        if (e.code === 'KeyN' || e.key === 'N' || e.key === 'n') {
          e.preventDefault();
          applyFormatting('clear');
          return;
        }
      }
    }

    if (showCommandsMenu && filteredCommands.length > 0) {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedCommandIndex((prev) => (prev > 0 ? prev - 1 : filteredCommands.length - 1));
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedCommandIndex((prev) => (prev < filteredCommands.length - 1 ? prev + 1 : 0));
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const targetCmd = filteredCommands[selectedCommandIndex] || filteredCommands[0];
        if (targetCmd) {
          executeCommand(targetCmd.command);
          return;
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowCommandsMenu(false);
        return;
      }
    }

    if (showEmojiAutocomplete && filteredEmojis.length > 0) {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedEmojiIndex((prev) => (prev > 0 ? prev - 1 : filteredEmojis.length - 1));
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedEmojiIndex((prev) => (prev < filteredEmojis.length - 1 ? prev + 1 : 0));
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const targetEmoji = filteredEmojis[selectedEmojiIndex] || filteredEmojis[0];
        if (targetEmoji) {
          executeEmojiAutocomplete(targetEmoji);
          return;
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowEmojiAutocomplete(false);
        setEmojiQuery('');
        return;
      }
    }

    if (showMentionMenu && filteredMentionMembers.length > 0) {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedMentionIndex((prev) => (prev > 0 ? prev - 1 : filteredMentionMembers.length - 1));
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedMentionIndex((prev) => (prev < filteredMentionMembers.length - 1 ? prev + 1 : 0));
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const targetMember = filteredMentionMembers[selectedMentionIndex] || filteredMentionMembers[0];
        if (targetMember) {
          executeMentionAutocomplete(targetMember);
          return;
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowMentionMenu(false);
        setMentionQuery('');
        return;
      }
    }

    if (e.key === 'Enter') {
      if (sendOnEnter) {
        if (!e.shiftKey && !isCmdOrCtrl) {
          e.preventDefault();
          if (editingIndex !== null) {
            handleSend();
          } else {
            if (canSend || !isEditorEmpty) {
              handleSend();
            }
          }
        }
      } else {
        if (isCmdOrCtrl) {
          e.preventDefault();
          if (editingIndex !== null) {
            handleSend();
          } else {
            if (canSend || !isEditorEmpty) {
              handleSend();
            }
          }
        }
      }
    }
    if (e.key === 'Escape') {
      if (isRecordingActive) {
        setIsLockedRecording(false);
        setIsHoldingVoice(false);
        setLockProgress(0);
        hasLockedRef.current = false;
        if (onCancelRecording) onCancelRecording();
        return;
      }
      cancelCurrentAction();
    }
  };

  const handleEditorContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const el = editorRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      const activeRange = sel.getRangeAt(0);
      savedRangeRef.current = activeRange.cloneRange();
      setHasSelection(!activeRange.collapsed && activeRange.toString().length > 0);
    } else {
      let caretRange: Range | null = null;
      if (typeof (document as any).caretRangeFromPoint === 'function') {
        try {
          const r = (document as any).caretRangeFromPoint(e.clientX, e.clientY) as Range | null;
          if (r && el.contains(r.startContainer)) {
            caretRange = r;
          }
        } catch {}
      }
      if (!caretRange) {
        caretRange = document.createRange();
        caretRange.selectNodeContents(el);
        caretRange.collapse(false);
      }
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(caretRange);
      }
      savedRangeRef.current = caretRange.cloneRange();
      setHasSelection(false);
    }
    setContextMenuPos({ x: e.clientX, y: e.clientY });
    setIsContextMenuOpen(true);
  };

  const isHasContent = canSend || !isEditorEmpty;
  const attachColor = hoverAttach ? 'var(--text-main)' : 'var(--text-dim)';
  const emojiColor = (hoverEmoji || isEmojiOpen) ? 'var(--text-main)' : 'var(--text-dim)';

  const showActionBanner = editingIndex !== null || replyingTo !== null || Boolean(pendingForwardMessages && pendingForwardMessages.length > 0);
  const isRecordingActive = isRecording || isRecordingPaused || isLockedRecording || (isHoldingVoice && recordingTime > 0);

  const isGroupSendRestricted = (() => {
    if (activeChatObj?.type !== 'group') return false;
    const myMember = (activeChatObj.members || []).find((m) => m.userCode === myCodeForMention);
    const myRole = myMember?.role || (activeChatObj.creatorCode === myCodeForMention ? 'owner' : 'member');
    if (myRole === 'owner' || myRole === 'admin') return false;
    return activeChatObj.permissions?.canSendMessages === false;
  })();

  if (isGroupSendRestricted) {
    return (
      <div
        ref={inputContainerRef}
        style={{
          position: 'relative',
          flexShrink: 0,
          zIndex: 10,
          padding: isMobileView ? '0 10px 10px 10px' : '0 16px 12px 16px',
          display: 'flex',
          justifyContent: 'center',
          width: '100%',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: isMobileView ? '100%' : '720px',
            minHeight: '46px',
            borderRadius: '24px',
            backgroundColor: 'var(--surface-container-soft, rgba(255,255,255,0.06))',
            color: 'var(--text-dim)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '13.5px',
            fontWeight: 500,
            padding: '0 16px',
          }}
        >
          {t('group.sendRestricted', 'Администраторы запретили отправку сообщений')}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={inputContainerRef}
      style={{
        position: 'relative',
        flexShrink: 0,
        zIndex: 10,
        backgroundColor: 'transparent',
        padding: isMobileView ? '0 10px 10px 10px' : '0 16px 12px 16px',
        borderTop: 'none',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        overflow: 'visible',
        width: '100%',
        margin: '0 auto',
        boxSizing: 'border-box',
        pointerEvents: 'auto',
      }}
    >
      {showCommandsMenu && filteredCommands.length > 0 && !isRecordingActive && (
        <div style={{ width: '100%', maxWidth: isMobileView ? '100%' : '720px', margin: '0 auto', position: 'relative' }}>
          <MessageInputCommandsMenu
            commands={filteredCommands}
            selectedIndex={selectedCommandIndex}
            onSelectIndex={setSelectedCommandIndex}
            onExecute={executeCommand}
          />
        </div>
      )}

      {showEmojiAutocomplete && filteredEmojis.length > 0 && !isRecordingActive && (
        <div style={{ width: '100%', maxWidth: isMobileView ? '100%' : '720px', margin: '0 auto', position: 'relative' }}>
          <MessageInputEmojiAutocomplete
            items={filteredEmojis}
            selectedIndex={selectedEmojiIndex}
            onSelectIndex={setSelectedEmojiIndex}
            onExecute={executeEmojiAutocomplete}
          />
        </div>
      )}

      {showMentionMenu && filteredMentionMembers.length > 0 && !isRecordingActive && (
        <div style={{ width: '100%', maxWidth: isMobileView ? '100%' : '720px', margin: '0 auto', position: 'relative' }}>
          <MessageInputMentionMenu
            members={filteredMentionMembers}
            selectedIndex={selectedMentionIndex}
            onSelectIndex={setSelectedMentionIndex}
            onSelectMember={executeMentionAutocomplete}
          />
        </div>
      )}

      {liveLinkPreview && !isRecordingActive && (
        <div style={{ width: '100%', maxWidth: isMobileView ? '100%' : '720px', margin: '0 auto' }}>
          <MessageInputLinkPreview
            preview={liveLinkPreview}
            onDismiss={(url) => {
              setDismissedUrl(url);
              setLiveLinkPreview(null);
            }}
          />
        </div>
      )}

      {showActionBanner && !isRecordingActive && (
        <div style={{ width: '100%', maxWidth: isMobileView ? '100%' : '720px', margin: '0 auto' }}>
          <MessageInputActionBanner
            editingIndex={editingIndex}
            editingOriginalText={editingOriginalText}
            editText={editText}
            replyingTo={replyingTo}
            forwardingMessages={pendingForwardMessages}
            anonymousForwardingEnabled={anonymousForwardingEnabled}
            onCancel={cancelCurrentAction}
          />
        </div>
      )}

      {isRecordingActive ? (
        <div style={{ width: '100%', maxWidth: isMobileView ? '100%' : '720px', margin: '0 auto' }}>
          <MessageInputVoiceRecorder
            recordingTime={recordingTime}
            recordingAmplitude={recordingAmplitude}
            isLocked={isLockedRecording}
            isCancelIntent={isHoldingVoice && !isLockedRecording && isCancelIntent}
            lockProgress={lockProgress}
            onCancel={() => {
              setHoverMic(false);
              setHoverAttach(false);
              setHoverEmoji(false);
              window.getSelection()?.removeAllRanges();
              if (onCancelRecording) onCancelRecording();
            }}
            onStop={() => {
              setHoverMic(false);
              setHoverAttach(false);
              setHoverEmoji(false);
              window.getSelection()?.removeAllRanges();
              onStopRecording();
            }}
          />
        </div>
      ) : (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            width: '100%',
            maxWidth: isMobileView ? '100%' : '720px',
            minHeight: '48px',
            backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
            backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
            WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
            border: 'none',
            borderRadius: '26px',
            padding: '5px',
            margin: '0 auto',
            boxSizing: 'border-box',
            position: 'relative',
            boxShadow: 'var(--tg-menu-shadow, 0 4px 20px rgba(0, 0, 0, 0.25))',
          }}
        >
          {currentText.length > 256 && onOpenTxtModal && (
            <button
              type="button"
              tabIndex={-1}
              onClick={onOpenTxtModal}
              aria-label={t('chatWindow.send_as_file', 'Отправить как файл')}
              className="tg-btn-circle tg-glass-surface"
              style={{
                position: 'absolute',
                bottom: '100%',
                left: '12px',
                marginBottom: '8px',
                backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
                backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
                WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
                border: '1px solid var(--border-color, rgba(255, 255, 255, 0.08))',
                outline: 'none',
                boxShadow: 'var(--tg-menu-shadow, 0 4px 16px rgba(0, 0, 0, 0.35))',
                color: 'var(--accent-color, #7C3AED)',
                borderRadius: '9999px',
                width: '36px',
                height: '36px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                zIndex: 20,
              }}
            >
              <FileWithArrowIcon />
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            disabled={!isRatchetReady}
            onClick={isRatchetReady ? onFilePick : undefined}
            onFocus={(e) => e.currentTarget.blur()}
            aria-label={t('chatWindow.attach_file', 'Прикрепить файл')}
            onMouseEnter={() => isRatchetReady && setHoverAttach(true)}
            onMouseLeave={() => setHoverAttach(false)}
            className="tg-btn-icon"
            style={{
              backgroundColor: hoverAttach ? 'var(--surface-hover, rgba(255, 255, 255, 0.08))' : 'transparent',
              color: attachColor,
              width: '38px',
              height: '38px',
              flexShrink: 0,
            }}
          >
            <AttachIcon />
          </button>

          <div
            style={{
              flex: 1,
              minWidth: 0,
              display: 'flex',
              alignItems: 'center',
              minHeight: '38px',
              padding: '0 8px',
            }}
          >
            <div
              ref={editorRef}
              contentEditable={true}
              suppressContentEditableWarning
              spellCheck={false}
              data-empty={isEditorEmpty}
              data-placeholder={
                editingIndex !== null
                  ? t('chatWindow.edit_message_placeholder')
                  : t('chatWindow.placeholder')
              }
              onInput={handleEditorInput}
              onKeyDown={handleKeyDown}
              onContextMenu={handleEditorContextMenu}
              className="rich-editor select-text"
              style={{
                flex: 1,
                position: 'relative',
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: 'var(--text-main, #ffffff)',
                fontSize: '14.5px',
                lineHeight: '20px',
                fontFamily: 'inherit',
                minHeight: '20px',
                maxHeight: '120px',
                overflowY: 'auto',
                padding: '2px 0',
                width: '100%',
                caretColor: 'var(--accent-color, #7C3AED)',
                wordBreak: 'break-word',
                whiteSpace: 'pre-wrap',
                userSelect: 'text',
                WebkitUserSelect: 'text',
                cursor: 'text',
                opacity: 1,
              }}
            />
          </div>

          <button
            type="button"
            tabIndex={-1}
            ref={emojiButtonRef}
            disabled={!isRatchetReady}
            onClick={onToggleEmoji}
            aria-label={t('chatWindow.emoji', 'Эмодзи')}
            onMouseEnter={() => {
              if (isRatchetReady) {
                setHoverEmoji(true);
                if (onEmojiMouseEnter) onEmojiMouseEnter();
              }
            }}
            onMouseLeave={() => {
              setHoverEmoji(false);
              if (onEmojiMouseLeave) onEmojiMouseLeave();
            }}
            className="tg-btn-icon"
            style={{
              backgroundColor: (hoverEmoji || isEmojiOpen) ? 'var(--surface-hover, rgba(255, 255, 255, 0.08))' : 'transparent',
              color: emojiColor,
              width: '38px',
              height: '38px',
              flexShrink: 0,
            }}
          >
            <EmojiIcon />
          </button>

          <button
            type="button"
            tabIndex={-1}
            disabled={!isRatchetReady}
            onMouseDown={
              !isRatchetReady || editingIndex !== null || isHasContent
                ? undefined
                : handleMicMouseDown
            }
            onContextMenu={
              !isRatchetReady || editingIndex !== null || isHasContent
                ? undefined
                : (e) => {
                    e.preventDefault();
                    setRecordMode((prev) => (prev === 'voice' ? 'video_note' : 'voice'));
                  }
            }
            onClick={
              !isRatchetReady
                ? undefined
                : (editingIndex !== null || isHasContent)
                  ? handleSend
                  : undefined
            }
            aria-label={
              editingIndex !== null
                ? t('chatWindow.confirm_edit', 'Сохранить')
                : isHasContent
                ? t('chatWindow.send', 'Отправить')
                : recordMode === 'video_note'
                ? t('chatWindow.video_note', 'Видеосообщение')
                : t('chatWindow.voice_message', 'Голосовое сообщение')
            }
            onMouseEnter={() => isRatchetReady && setHoverMic(true)}
            onMouseLeave={() => setHoverMic(false)}
            className="tg-btn-circle"
            style={{
              backgroundColor: hoverMic ? 'color-mix(in srgb, var(--accent-color, #7C3AED) 88%, #ffffff)' : 'var(--accent-color, #7C3AED)',
              border: 'none',
              outline: 'none',
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.25)',
              color: '#ffffff',
              cursor: !isRatchetReady ? 'not-allowed' : 'pointer',
              opacity: !isRatchetReady ? 0.35 : 1,
              width: '38px',
              height: '38px',
              minWidth: '38px',
              flexShrink: 0,
            }}
          >
            {editingIndex !== null ? (
              <ConfirmEditIcon />
            ) : isHasContent ? (
              <SendIcon />
            ) : recordMode === 'video_note' ? (
              <VideoCircleIcon />
            ) : (
              <MicIcon />
            )}
          </button>
        </div>
      )}

      <VideoCircleModal
        isOpen={isVideoCircleModalOpen}
        onClose={() => {
          setIsVideoCircleModalOpen(false);
          setRecordMode('voice');
        }}
        onSendConverted={(converted) => {
          if (onSendVideoCircle) {
            onSendVideoCircle(converted);
          }
          setRecordMode('voice');
        }}
      />

      <InputContextMenu
        x={contextMenuPos.x}
        y={contextMenuPos.y}
        isOpen={isContextMenuOpen}
        onClose={() => setIsContextMenuOpen(false)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onCut={handleContextCut}
        onCopy={handleContextCopy}
        onPaste={handleContextPaste}
        onDelete={handleContextDelete}
        onSelectAll={handleContextSelectAll}
        onFormat={applyFormatting}
        hasSelection={hasSelection}
        isEditorEmpty={isEditorEmpty}
        canUndo={historyMeta.canUndo}
        canRedo={historyMeta.canRedo}
      />

      {linkModalData.open && typeof document !== 'undefined' && createPortal(
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 999999,
            backgroundColor: 'rgba(0,0,0,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backdropFilter: 'none',
            WebkitBackdropFilter: 'none',
          }}
          onClick={() => setLinkModalData({ ...linkModalData, open: false })}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div
            style={{
              backgroundColor: 'var(--bg-secondary, #252836)',
              borderRadius: '18px',
              border: 'none',
              padding: '20px',
              width: '320px',
              boxShadow: '0 12px 36px rgba(0,0,0,0.45)',
              display: 'flex',
              flexDirection: 'column',
              gap: '18px',
              color: 'var(--text-main)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontWeight: 600, fontSize: '15px' }}>{t('inputContextMenu.add_link')}</div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={{ fontSize: '12px', color: 'var(--text-dim, rgba(255,255,255,0.45))' }}>{t('inputContextMenu.text')}</label>
              <input
                type="text"
                value={linkModalData.text}
                onChange={(e) => setLinkModalData({ ...linkModalData, text: e.target.value })}
                style={{
                  background: 'var(--surface-container, rgba(255,255,255,0.06))',
                  border: 'none',
                  borderRadius: '12px',
                  color: 'var(--text-main)',
                  padding: '10px 12px',
                  outline: 'none',
                  fontSize: '14px',
                }}
                autoFocus
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={{ fontSize: '12px', color: 'var(--text-dim, rgba(255,255,255,0.45))' }}>{t('inputContextMenu.url')}</label>
              <input
                type="text"
                value={linkModalData.url}
                onChange={(e) => setLinkModalData({ ...linkModalData, url: e.target.value })}
                style={{
                  background: 'var(--surface-container, rgba(255,255,255,0.06))',
                  border: 'none',
                  borderRadius: '12px',
                  color: 'var(--text-main)',
                  padding: '10px 12px',
                  outline: 'none',
                  fontSize: '14px',
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const confirmBtn = document.getElementById('add-link-confirm-btn');
                    if (confirmBtn) confirmBtn.click();
                  }
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
              <button
                onClick={() => setLinkModalData({ ...linkModalData, open: false })}
                style={{ color: 'var(--text-dim)', background: 'var(--surface-container, rgba(255,255,255,0.06))', border: 'none', borderRadius: '12px', fontSize: '14px', cursor: 'pointer', padding: '8px 14px' }}
                className="hover:opacity-80 transition-opacity"
              >
                {t('inputContextMenu.cancel')}
              </button>
              <button
                id="add-link-confirm-btn"
                onClick={() => {
                  setLinkModalData({ ...linkModalData, open: false });
                  if (linkModalData.url && linkModalData.range) {
                    const { text, url, range } = linkModalData;
                    pushHistorySnapshot(true);
                    const a = document.createElement('a');
                    a.href = url.startsWith('http') ? url : `https://${url}`;
                    a.textContent = text || url;
                    a.style.color = 'var(--accent-color, #7C3AED)';
                    a.style.textDecoration = 'none';
                    a.style.cursor = 'pointer';

                    const sel = window.getSelection();
                    if (sel) {
                      sel.removeAllRanges();
                      sel.addRange(range);
                    }
                    try {
                      range.deleteContents();
                      range.insertNode(a);
                      if (sel) {
                        const after = document.createRange();
                        after.setStartAfter(a);
                        after.collapse(true);
                        sel.removeAllRanges();
                        sel.addRange(after);
                      }
                    } catch {
                      document.execCommand('insertHTML', false, a.outerHTML);
                    }
                    saveCurrentSelection();
                    syncEditorToState();
                    pushHistorySnapshot(true);
                    if (editorRef.current) {
                      editorRef.current.focus({ preventScroll: true });
                    }
                  }
                }}
                style={{ color: '#ffffff', background: 'var(--accent-color, #7C3AED)', border: 'none', borderRadius: '12px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', padding: '8px 16px' }}
                className="hover:opacity-90 transition-opacity"
              >
                {t('inputContextMenu.add')}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
        
        .rich-editor::-webkit-scrollbar { 
          display: none; 
        }
        
        .rich-editor, .rich-editor * {
          -webkit-app-region: no-drag;
          user-select: text !important;
          -webkit-user-select: text !important;
        }
        
        .rich-editor[data-empty="true"]::before {
          content: attr(data-placeholder);
          color: var(--text-dim, rgba(255, 255, 255, 0.45));
          pointer-events: none;
          position: absolute;
          top: 0;
          bottom: 0;
          height: 20px;
          line-height: 20px;
          margin: auto 0;
          left: 0;
          cursor: text;
        }

        .rich-editor code {
          font-family: monospace;
          background-color: rgba(255, 255, 255, 0.12);
          padding: 2px 5px;
          border-radius: 6px;
        }

        .rich-editor .spoiler {
          background-color: rgba(255, 255, 255, 0.18);
          filter: blur(3px);
          padding: 0 4px;
          border-radius: 6px;
        }

        button:focus, button:focus-visible {
          outline: none !important;
          box-shadow: none !important;
        }

        button, button * {
          user-select: none !important;
          -webkit-user-select: none !important;
        }

        button::selection, button *::selection {
          background: transparent !important;
          color: inherit !important;
        }
      `}</style>
    </div>
  );
});