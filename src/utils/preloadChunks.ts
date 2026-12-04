import React from 'react';

export interface PreloadableComponent<T extends React.ComponentType<any>>
  extends React.LazyExoticComponent<T> {
  preload: () => Promise<{ default: T }>;
}

const lazyRetry = <T,>(fn: () => Promise<T>, retries = 2, interval = 500): Promise<T> => {
  return fn().catch((err) => {
    if (retries <= 0) throw err;
    return new Promise((resolve) => setTimeout(resolve, interval)).then(() =>
      lazyRetry(fn, retries - 1, interval)
    );
  });
};

export function lazyWithPreload<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): PreloadableComponent<T> {
  let loadedPromise: Promise<{ default: T }> | null = null;
  const load = () => {
    if (!loadedPromise) {
      loadedPromise = lazyRetry(factory).catch((err) => {
        loadedPromise = null;
        throw err;
      });
    }
    return loadedPromise;
  };
  const Component = React.lazy(load) as PreloadableComponent<T>;
  Component.preload = load;
  return Component;
}

export const LazySettingsScreen = lazyWithPreload(() =>
  import('../components/chat/SettingsScreen').then((m) => ({ default: m.SettingsScreen }))
);

export const LazyProfileScreen = lazyWithPreload(() =>
  import('../components/chat/ProfileScreen').then((m) => ({ default: m.ProfileScreen }))
);

export const LazyMyProfileModal = lazyWithPreload(() =>
  import('../components/chat/MyProfileModal').then((m) => ({ default: m.MyProfileModal }))
);

export const LazyInChatSidebarSearch = lazyWithPreload(() =>
  import('../components/layout/InChatSidebarSearch').then((m) => ({ default: m.InChatSidebarSearch }))
);

export const LazyCreateGroupModal = lazyWithPreload(() =>
  import('../components/group/CreateGroupModal').then((m) => ({ default: m.CreateGroupModal }))
);

export const LazyConnectModal = lazyWithPreload(() =>
  import('../components/layout/ConnectModal').then((m) => ({ default: m.ConnectModal }))
);

export const LazyCallsModal = lazyWithPreload(() =>
  import('../components/call/CallsModal').then((m) => ({ default: m.CallsModal }))
);

export const LazyFriendRequestsModal = lazyWithPreload(() =>
  import('../components/layout/FriendRequestsModal').then((m) => ({ default: m.FriendRequestsModal }))
);

export const LazyDeleteAccountModal = lazyWithPreload(() =>
  import('../components/common/DeleteAccountModal').then((m) => ({ default: m.DeleteAccountModal }))
);

export const LazyIncomingCallModal = lazyWithPreload(() =>
  import('../components/call/IncomingCallModal').then((m) => ({ default: m.IncomingCallModal }))
);

export const LazyCallWindow = lazyWithPreload(() =>
  import('../components/call/CallWindow').then((m) => ({ default: m.CallWindow }))
);

export const LazyDevicePermissionModal = lazyWithPreload(() =>
  import('../components/common/DevicePermissionModal').then((m) => ({ default: m.DevicePermissionModal }))
);

export const LazyTelegramMediaViewer = lazyWithPreload(() =>
  import('../components/chat/TelegramMediaViewer').then((m) => ({ default: m.TelegramMediaViewer }))
);

export const LazyFileAttachmentModal = lazyWithPreload(() =>
  import('../components/chat/FileAttachmentModal').then((m) => ({ default: m.FileAttachmentModal }))
);

export const LazyForwardModal = lazyWithPreload(() =>
  import('../components/chat/ForwardModal').then((m) => ({ default: m.ForwardModal }))
);

export const LazyUnsafeLinkModal = lazyWithPreload(() =>
  import('../components/chat/UnsafeLinkModal').then((m) => ({ default: m.UnsafeLinkModal }))
);

export const LazyDiscordFileLimitModal = lazyWithPreload(() =>
  import('../components/chat/DiscordFileLimitModal').then((m) => ({ default: m.DiscordFileLimitModal }))
);

export const LazySendAsTxtModal = lazyWithPreload(() =>
  import('../components/chat/SendAsTxtModal').then((m) => ({ default: m.SendAsTxtModal }))
);

let preloadStarted = false;

const scheduleIdle = (cb: () => void, timeout: number) => {
  if (typeof window === 'undefined') return;
  const ric = (window as unknown as { requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
  if (typeof ric === 'function') {
    ric(cb, { timeout });
  } else {
    setTimeout(cb, Math.min(timeout, 250));
  }
};

export function startBackgroundPreload() {
  if (preloadStarted || typeof window === 'undefined') return;
  preloadStarted = true;

  const highPriority: Array<() => Promise<unknown>> = [
    () => LazyMyProfileModal.preload(),
    () => LazyProfileScreen.preload(),
    () => LazySettingsScreen.preload(),
    () => LazyInChatSidebarSearch.preload(),
    () => LazyCreateGroupModal.preload(),
  ];

  const mediumPriority: Array<() => Promise<unknown>> = [
    () => LazyTelegramMediaViewer.preload(),
    () => LazyFileAttachmentModal.preload(),
    () => LazyForwardModal.preload(),
    () => LazyConnectModal.preload(),
    () => LazyFriendRequestsModal.preload(),
    () => LazyCallsModal.preload(),
  ];

  const lowPriority: Array<() => Promise<unknown>> = [
    () => LazyIncomingCallModal.preload(),
    () => LazyCallWindow.preload(),
    () => LazyUnsafeLinkModal.preload(),
    () => LazyDiscordFileLimitModal.preload(),
    () => LazySendAsTxtModal.preload(),
    () => LazyDeleteAccountModal.preload(),
    () => LazyDevicePermissionModal.preload(),
  ];

  const runBatch = (tasks: Array<() => Promise<unknown>>, index: number, onDone?: () => void) => {
    if (index >= tasks.length) {
      onDone?.();
      return;
    }
    scheduleIdle(() => {
      tasks[index]().catch(() => {});
      setTimeout(() => runBatch(tasks, index + 1, onDone), 60);
    }, 1500);
  };

  setTimeout(() => {
    runBatch(highPriority, 0, () => {
      setTimeout(() => {
        runBatch(mediumPriority, 0, () => {
          setTimeout(() => {
            runBatch(lowPriority, 0);
          }, 400);
        });
      }, 300);
    });
  }, 500);
}
