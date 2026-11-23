import Pusher from 'pusher-js';
import { gatewayManager } from '../services/gatewayManager';
import { useAuthStore } from '../store/useAuthStore';
import { useChatStore } from '../store/useChatStore';

export const CLIENT_SESSION_ID = Math.random().toString(36).substring(2, 10);

export interface PusherServerConfig {
  id: string;
  key: string;
  cluster: string;
}

export const PUSHER_SERVERS: PusherServerConfig[] = [
  {
    id: 'pusher-1',
    key: import.meta.env.VITE_PUSHER_KEY || 'e8f5cf13f6759775e44e',
    cluster: import.meta.env.VITE_PUSHER_CLUSTER || 'eu',
  },
  {
    id: 'pusher-2',
    key: 'a7856d37aeac4f908167',
    cluster: 'eu',
  },
  {
    id: 'pusher-3',
    key: '6425abc10a40f7853231',
    cluster: 'eu',
  },
];

let activeServerIndex = 0;
let pusherInstance: Pusher | null = null;

export const getPusher = (): Pusher => {
  if (!pusherInstance) {
    const currentServer = PUSHER_SERVERS[activeServerIndex] || PUSHER_SERVERS[0];
    pusherInstance = new Pusher(currentServer.key, {
      cluster: currentServer.cluster,
      activityTimeout: 12000,
      pongTimeout: 6000,
      authorizer: (channel) => ({
        authorize: async (socketId, callback) => {
          try {
            const currentUserId = useAuthStore.getState().userId || useChatStore.getState().myCode || undefined;
            const currentNickname = useAuthStore.getState().nickname || 'user';
            const currentAvatar = useAuthStore.getState().avatarUrl || undefined;

            const response = await gatewayManager.fetch('/pusher/auth', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                socket_id: socketId,
                channel_name: channel.name,
                pusher_key: currentServer.key,
                user_id: currentUserId,
                user_info: {
                  userId: currentUserId,
                  nickname: currentNickname,
                  avatarUrl: currentAvatar,
                },
              }),
            });

            if (!response.ok) {
              const errText = await response.text();
              throw new Error(`Pusher auth failed (${response.status}): ${errText}`);
            }

            const data = await response.json();
            callback(null, data);
          } catch (err: any) {
            console.error('[Pusher] Authorizer error:', err);
            callback(err, { auth: '' });
          }
        },
      }),
    });

    pusherInstance.connection.bind('unavailable', () => {
      switchToNextPusherServer();
    });

    pusherInstance.connection.bind('state_change', (states: { previous: string; current: string }) => {
      import('../store/useConnectionStore').then(({ useConnectionStore }) => {
        if (states.current === 'connected') {
          useConnectionStore.getState().setServerConnected(true);
        } else if (states.current === 'connecting') {
          useConnectionStore.getState().setNetworkStatus('connecting');
        } else if (states.current === 'disconnected' || states.current === 'unavailable' || states.current === 'failed') {
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            useConnectionStore.getState().setNetworkStatus('offline');
          } else {
            useConnectionStore.getState().setNetworkStatus('connecting');
          }
        }
      }).catch(() => {});
    });

    console.log(`[Pusher] Active server: ${currentServer.id} (key: ${currentServer.key}, cluster: ${currentServer.cluster})`);
    if (typeof window !== 'undefined') {
      (window as any).orbitaPusher = pusherInstance;
      (window as any).switchToNextPusherServer = switchToNextPusherServer;
      (window as any).getActivePusherServer = getActivePusherServer;
    }
  }
  return pusherInstance;
};

export const switchToNextPusherServer = (): Pusher => {
  if (pusherInstance) {
    try {
      pusherInstance.disconnect();
    } catch {}
    pusherInstance = null;
  }
  activeServerIndex = (activeServerIndex + 1) % PUSHER_SERVERS.length;
  const nextServer = PUSHER_SERVERS[activeServerIndex];
  console.log(`[Pusher] Failover: switched to ${nextServer.id} (key: ${nextServer.key}, cluster: ${nextServer.cluster})`);
  return getPusher();
};

export const isPusherConnected = (): boolean => {
  return Boolean(pusherInstance && pusherInstance.connection.state === 'connected');
};

export const getPusherState = (): string => {
  return pusherInstance?.connection?.state || 'disconnected';
};

export const reconnectPusher = (): void => {
  if (pusherInstance) {
    try {
      const state = pusherInstance.connection.state;
      if (state === 'connected') {
        pusherInstance.connection.disconnect();
      }
      pusherInstance.connection.connect();
    } catch {}
  } else {
    getPusher();
  }
  if (groupPusherInstance) {
    try {
      const gState = groupPusherInstance.connection.state;
      if (gState === 'connected') {
        groupPusherInstance.connection.disconnect();
      }
      groupPusherInstance.connection.connect();
    } catch {}
  } else {
    getGroupPusher();
  }
};

export const getActivePusherServer = (): PusherServerConfig => PUSHER_SERVERS[activeServerIndex];

export const GROUP_PUSHER_SERVERS: PusherServerConfig[] = [
  PUSHER_SERVERS[1],
  PUSHER_SERVERS[2],
];

let activeGroupServerIndex = 0;
let groupPusherInstance: Pusher | null = null;

export const getGroupPusher = (): Pusher => {
  if (!groupPusherInstance) {
    const currentServer = GROUP_PUSHER_SERVERS[activeGroupServerIndex] || GROUP_PUSHER_SERVERS[0];
    groupPusherInstance = new Pusher(currentServer.key, {
      cluster: currentServer.cluster,
      activityTimeout: 12000,
      pongTimeout: 6000,
      authorizer: (channel) => ({
        authorize: async (socketId, callback) => {
          try {
            const currentUserId = useAuthStore.getState().userId || useChatStore.getState().myCode || undefined;
            const currentNickname = useAuthStore.getState().nickname || 'user';
            const currentAvatar = useAuthStore.getState().avatarUrl || undefined;

            const response = await gatewayManager.fetch('/pusher/auth', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                socket_id: socketId,
                channel_name: channel.name,
                pusher_key: currentServer.key,
                user_id: currentUserId,
                user_info: {
                  userId: currentUserId,
                  nickname: currentNickname,
                  avatarUrl: currentAvatar,
                },
              }),
            });

            if (!response.ok) {
              const errText = await response.text();
              throw new Error(`Group Pusher auth failed (${response.status}): ${errText}`);
            }

            const data = await response.json();
            callback(null, data);
          } catch (err: any) {
            callback(err, { auth: '' });
          }
        },
      }),
    });

    groupPusherInstance.connection.bind('unavailable', () => {
      switchToNextGroupPusherServer();
    });

    if (typeof window !== 'undefined') {
      (window as any).orbitaGroupPusher = groupPusherInstance;
      (window as any).switchToNextGroupPusherServer = switchToNextGroupPusherServer;
      (window as any).getActiveGroupPusherServer = getActiveGroupPusherServer;
    }
  }
  return groupPusherInstance;
};

export const switchToNextGroupPusherServer = (): Pusher => {
  if (groupPusherInstance) {
    try {
      groupPusherInstance.disconnect();
    } catch {}
    groupPusherInstance = null;
  }
  activeGroupServerIndex = (activeGroupServerIndex + 1) % GROUP_PUSHER_SERVERS.length;
  return getGroupPusher();
};

export const getActiveGroupPusherServer = (): PusherServerConfig => GROUP_PUSHER_SERVERS[activeGroupServerIndex];

