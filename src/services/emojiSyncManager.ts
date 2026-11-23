type SyncSubscriber = {
  id: number;
  play: () => void;
  stop: () => void;
  replay: () => void;
  isReady: () => boolean;
};

class EmojiSyncManager {
  private groups = new Map<string, Map<number, SyncSubscriber>>();
  private readyTimers = new Map<string, ReturnType<typeof setTimeout>>();

  register(syncId: string, subscriber: SyncSubscriber): () => void {
    if (!this.groups.has(syncId)) {
      this.groups.set(syncId, new Map());
    }
    const group = this.groups.get(syncId)!;
    group.set(subscriber.id, subscriber);

    this.scheduleSyncCheck(syncId);

    return () => {
      const g = this.groups.get(syncId);
      if (g) {
        g.delete(subscriber.id);
        if (g.size === 0) {
          this.groups.delete(syncId);
          const t = this.readyTimers.get(syncId);
          if (t) {
            clearTimeout(t);
            this.readyTimers.delete(syncId);
          }
        }
      }
    };
  }

  notifyReady(syncId: string): void {
    this.scheduleSyncCheck(syncId);
  }

  private scheduleSyncCheck(syncId: string): void {
    if (this.readyTimers.has(syncId)) return;

    const timer = setTimeout(() => {
      this.readyTimers.delete(syncId);
      this.syncPlay(syncId);
    }, 25);
    this.readyTimers.set(syncId, timer);
  }

  syncPlay(syncId: string): void {
    const group = this.groups.get(syncId);
    if (!group || group.size === 0) return;

    requestAnimationFrame(() => {
      group.forEach((sub) => {
        if (sub.isReady()) {
          sub.replay();
        }
      });
    });
  }

  replayAll(syncId: string): void {
    const group = this.groups.get(syncId);
    if (!group || group.size === 0) return;

    requestAnimationFrame(() => {
      group.forEach((sub) => {
        sub.replay();
      });
    });
  }
}

export const emojiSyncManager = new EmojiSyncManager();
