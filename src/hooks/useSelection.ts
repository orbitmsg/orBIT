import { useState, useCallback, useEffect, useMemo, useRef } from 'react';

const MAX_SELECT_LIMIT = 200;

export interface ToggleSelectionOptions {
  withShift?: boolean;
  orderedIds?: string[];
}

export function useSelection() {
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const lastSelectedIdRef = useRef<string | null>(null);

  const enterSelectionMode = useCallback((messageId: string) => {
    setIsSelectionMode(true);
    setSelectedIds(new Set([messageId]));
    lastSelectedIdRef.current = messageId;
  }, []);

  const toggleSelection = useCallback((messageId: string, options?: ToggleSelectionOptions) => {
    const withShift = Boolean(options?.withShift);
    const orderedIds = options?.orderedIds;

    setSelectedIds((prev) => {
      if (withShift && orderedIds && orderedIds.length > 0) {
        const anchorId = lastSelectedIdRef.current;
        if (anchorId && anchorId !== messageId) {
          const anchorIdx = orderedIds.indexOf(anchorId);
          const currentIdx = orderedIds.indexOf(messageId);
          if (anchorIdx !== -1 && currentIdx !== -1) {
            const from = Math.min(anchorIdx, currentIdx);
            const to = Math.max(anchorIdx, currentIdx);
            const next = new Set(prev);
            for (let i = from; i <= to; i++) {
              if (next.size >= MAX_SELECT_LIMIT) break;
              next.add(orderedIds[i]);
            }
            lastSelectedIdRef.current = messageId;
            return next;
          }
        }
      }

      const newSet = new Set(prev);
      if (newSet.has(messageId)) {
        newSet.delete(messageId);
      } else {
        if (newSet.size >= MAX_SELECT_LIMIT) {
          return prev;
        }
        newSet.add(messageId);
        lastSelectedIdRef.current = messageId;
      }
      return newSet;
    });
  }, []);

  const selectRange = useCallback((ids: string[]) => {
    const limited = ids.slice(0, MAX_SELECT_LIMIT);
    if (limited.length > 0) {
      lastSelectedIdRef.current = limited[limited.length - 1];
    }
    setSelectedIds((prev) => {
      if (prev.size === limited.length) {
        let same = true;
        for (let i = 0; i < limited.length; i++) {
          if (!prev.has(limited[i])) {
            same = false;
            break;
          }
        }
        if (same) return prev;
      }
      return new Set(limited);
    });
    setIsSelectionMode((prev) => {
      const next = limited.length > 0;
      return prev === next ? prev : next;
    });
  }, []);

  const exitSelectionMode = useCallback(() => {
    setIsSelectionMode(false);
    lastSelectedIdRef.current = null;
    setSelectedIds((prev) => (prev.size === 0 ? prev : new Set()));
  }, []);

  const clearSelection = useCallback(() => {
    lastSelectedIdRef.current = null;
    setSelectedIds((prev) => (prev.size === 0 ? prev : new Set()));
  }, []);

  useEffect(() => {
    if (isSelectionMode && selectedIds.size === 0) {
      exitSelectionMode();
    }
  }, [isSelectionMode, selectedIds.size, exitSelectionMode]);

  return useMemo(
    () => ({
      isSelectionMode,
      selectedIds,
      enterSelectionMode,
      toggleSelection,
      selectRange,
      exitSelectionMode,
      clearSelection,
      maxLimit: MAX_SELECT_LIMIT,
    }),
    [isSelectionMode, selectedIds, enterSelectionMode, toggleSelection, selectRange, exitSelectionMode, clearSelection]
  );
}
