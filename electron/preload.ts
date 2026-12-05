console.log('[Preload] Script started');

const { contextBridge, ipcRenderer, webUtils } = require('electron');

let currentActiveAccountId = 'account_1';

const getScopedChatId = (chatId: string) => {
  if (!chatId) return chatId;
  if (chatId.startsWith('account_1:::') || chatId.startsWith('account_2:::')) return chatId;
  return `${currentActiveAccountId}:::${chatId}`;
};

const getScopedMsgId = (messageId: string) => {
  if (!messageId) return messageId;
  if (messageId.startsWith('account_1:::') || messageId.startsWith('account_2:::')) return messageId;
  return `${currentActiveAccountId}:::${messageId}`;
};

contextBridge.exposeInMainWorld('orbita', {
  getPathForFile: (file: any) => {
    try {
      return webUtils?.getPathForFile?.(file) || file?.path || '';
    } catch {
      return file?.path || '';
    }
  },
  pickFile: (extensions: string[]) =>
    ipcRenderer.invoke('orbita:pickFile', extensions),

  loadTgs: (filePath: string) =>
    ipcRenderer.invoke('orbita:loadTgs', filePath),

  loadWasm: () =>
    ipcRenderer.invoke('orbita:loadWasm'),

  batchLoadTgs: (filePaths: string[]) =>
    ipcRenderer.invoke('orbita:batchLoadTgs', filePaths),

  uploadMedia: (filePath: string, publicId: string) =>
    ipcRenderer.invoke('orbita:upload', { filePath, publicId }),

  cancelUpload: (publicId?: string) =>
    ipcRenderer.invoke('orbita:cancel-upload', publicId),

  destroyMedia: (urlOrFileId: string) =>
    ipcRenderer.invoke('orbita:destroyMedia', urlOrFileId),

  readFileAsDataURL: (filePath: string) =>
    ipcRenderer.invoke('orbita:readFileAsDataURL', filePath),

  writeTempFile: (data: string | Uint8Array | ArrayBuffer, extension?: string) =>
    ipcRenderer.invoke('orbita:writeTempFile', data, extension),

  deleteTempFile: (filePath: string) =>
    ipcRenderer.invoke('orbita:deleteTempFile', filePath),

  readClipboardImage: () =>
    ipcRenderer.invoke('orbita:readClipboardImage'),

  readClipboardText: () =>
    ipcRenderer.invoke('orbita:readClipboardText'),

  writeClipboardText: (text: string) =>
    ipcRenderer.invoke('orbita:writeClipboardText', text),

  getFileSize: (filePath: string) =>
    ipcRenderer.invoke('orbita:getFileSize', filePath),

  getAudioMetadata: (filePath: string) =>
    ipcRenderer.invoke('orbita:getAudioMetadata', filePath),

  getVideoMetadata: (filePath: string) =>
    ipcRenderer.invoke('orbita:getVideoMetadata', filePath),

  prepareVideoForUpload: (filePath: string, qualityMode?: 'sd' | 'hd') =>
    ipcRenderer.invoke('orbita:prepareVideoForUpload', filePath, qualityMode),

  convertAnimatedAvatar: (params: {
    dataUrl?: string;
    filePath?: string;
    crop?: { xRatio?: number; yRatio?: number; wRatio?: number; hRatio?: number; rotation?: number; flipX?: boolean };
  }) => ipcRenderer.invoke('orbita:convertAnimatedAvatar', params),

  watermarkVideoNote: (params: {
    videoData: Uint8Array;
    overlayPng: Uint8Array;
    logoFrames?: Uint8Array[];
    alphaMaskPng?: Uint8Array;
    defaultName?: string;
    filters?: Electron.FileFilter[];
  }) => ipcRenderer.invoke('orbita:watermarkVideoNote', params),

  convertVideoToCircle: (params: {
    filePath?: string;
    dataBase64?: string;
    extension?: string;
    startSec?: number;
    maxDurationSec?: number;
  }) => ipcRenderer.invoke('orbita:convertVideoToCircle', params),

  fetchUrl: (url: string) =>
    ipcRenderer.invoke('orbita:fetchUrl', url),

  fetchLinkPreview: (url: string) =>
    ipcRenderer.invoke('orbita:fetchLinkPreview', url),

  onUploadProgress: (
    callback: (data: { publicId: string; uploadedBytes: number; totalBytes: number }) => void
  ) => {
    const handler = (_event: unknown, data: { publicId: string; uploadedBytes: number; totalBytes: number }) => {
      callback(data);
    };
    ipcRenderer.on('orbita:uploadProgress', handler);
    return () => ipcRenderer.removeListener('orbita:uploadProgress', handler);
  },

  showCustomNotification: (payload: {
    title: string;
    body: string;
    chatId?: string;
    position: 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-right';
    theme: 'dark' | 'light';
    hideContent: boolean;
    maxCount: number;
    soundEnabled?: boolean;
    volume?: number;
    flashTaskbar?: boolean;
    fontFamily?: string;
    avatarUrl?: string;
    colors?: {
      accent?: string;
      accentLight?: string;
      bg?: string;
      text?: string;
      textDim?: string;
    };
    hideAllText?: string;
    hideAvatar?: boolean;
    appIcon?: string;
  }) => {
    ipcRenderer.send('orbita:show-custom-notification', payload);
  },

  onSystemResume: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on('orbita:system-resume', handler);
    return () => ipcRenderer.removeListener('orbita:system-resume', handler);
  },
  onNetworkChange: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on('orbita:network-change', handler);
    return () => ipcRenderer.removeListener('orbita:network-change', handler);
  },
  clearNotifications: () => {
    ipcRenderer.send('orbita:clear-notifications');
  },

  onOpenChat: (callback: (chatId: string) => void) => {
    const handler = (_event: unknown, chatId: string) => callback(chatId);
    ipcRenderer.on('notification:open-chat', handler);
    return () => ipcRenderer.removeListener('notification:open-chat', handler);
  },

  onDeepLink: (callback: (url: string) => void) => {
    const handler = (_event: unknown, url: string) => callback(url);
    ipcRenderer.on('deep-link', handler);
    return () => ipcRenderer.removeListener('deep-link', handler);
  },

  setThemeForElectron: (themeId: string, themeVars: Record<string, string>) => {
    ipcRenderer.send('orbita:set-current-theme', { themeId, themeVars });
  },

  setFontForElectron: (fontFamily: string) => {
    ipcRenderer.send('orbita:set-current-font', fontFamily);
  },

  getCurrentFont: () => {
    return ipcRenderer.invoke('orbita:get-current-font');
  },

  onFontChanged: (callback: (fontFamily: string) => void) => {
    const handler = (_event: unknown, fontFamily: string) => callback(fontFamily);
    ipcRenderer.on('orbita:font-changed', handler);
    return () => ipcRenderer.removeListener('orbita:font-changed', handler);
  },

  getCurrentTheme: () => {
    return ipcRenderer.invoke('orbita:get-current-theme');
  },

  onThemeChanged: (callback: (data: any) => void) => {
    const handler = (_event: unknown, data: any) => callback(data);
    ipcRenderer.on('orbita:theme-changed', handler);
    return () => ipcRenderer.removeListener('orbita:theme-changed', handler);
  },

  openCallWindow: (payload?: any) => ipcRenderer.invoke('orbita:open-call-window', payload),
  closeCallWindow: () => ipcRenderer.invoke('orbita:close-call-window'),
  sendCallState: (state: any) => ipcRenderer.send('orbita:send-call-state', state),
  getCallState: () => ipcRenderer.invoke('orbita:get-call-state'),
  onCallState: (callback: (state: any) => void) => {
    const handler = (_event: unknown, state: any) => callback(state);
    ipcRenderer.on('orbita:call-state', handler);
    return () => ipcRenderer.removeListener('orbita:call-state', handler);
  },
  sendCallAction: (action: any) => ipcRenderer.send('orbita:send-call-action', action),
  onCallAction: (callback: (action: any) => void) => {
    const handler = (_event: unknown, action: any) => callback(action);
    ipcRenderer.on('orbita:call-action', handler);
    return () => ipcRenderer.removeListener('orbita:call-action', handler);
  },
  onCallVisibilityChanged: (callback: (visible: boolean) => void) => {
    const handler = (_event: unknown, visible: boolean) => callback(visible);
    ipcRenderer.on('orbita:call-visibility-changed', handler);
    return () => ipcRenderer.removeListener('orbita:call-visibility-changed', handler);
  },
  onAppVisibilityChanged: (callback: (visible: boolean) => void) => {
    const handler = (_event: unknown, visible: boolean) => callback(visible);
    ipcRenderer.on('orbita:app-visibility-changed', handler);
    return () => ipcRenderer.removeListener('orbita:app-visibility-changed', handler);
  },
  onAppFocusChanged: (callback: (focused: boolean) => void) => {
    const handler = (_event: unknown, focused: boolean) => callback(focused);
    ipcRenderer.on('orbita:app-focus-changed', handler);
    return () => ipcRenderer.removeListener('orbita:app-focus-changed', handler);
  },

  openMediaWindow: (payload?: any) => ipcRenderer.invoke('orbita:open-media-window', payload),
  closeMediaWindow: () => ipcRenderer.invoke('orbita:close-media-window'),
  mediaWindowReady: () => ipcRenderer.invoke('orbita:media-window-ready'),
  repairVideoMedia: (url: string) => ipcRenderer.invoke('orbita:repair-video-media', url),
  getMediaPayload: () => ipcRenderer.invoke('orbita:get-media-payload'),
  onMediaPayload: (callback: (payload: any) => void) => {
    const handler = (_event: unknown, payload: any) => callback(payload);
    ipcRenderer.on('orbita:media-payload', handler);
    return () => ipcRenderer.removeListener('orbita:media-payload', handler);
  },
  sendMediaAction: (action: any) => ipcRenderer.send('orbita:send-media-action', action),
  onMediaAction: (callback: (action: any) => void) => {
    const handler = (_event: unknown, action: any) => callback(action);
    ipcRenderer.on('orbita:media-action', handler);
    return () => ipcRenderer.removeListener('orbita:media-action', handler);
  },

  isWindowVisible: () => {
    return ipcRenderer.invoke('orbita:is-window-visible');
  },

  showWindow: () => {
    return ipcRenderer.invoke('orbita:show-window');
  },

  hideWindow: () => {
    return ipcRenderer.invoke('orbita:hide-window');
  },

  setShowInSystemTray: (enabled: boolean) => {
    return ipcRenderer.invoke('orbita:set-show-in-system-tray', enabled);
  },

  getShowInSystemTray: () => {
    return ipcRenderer.invoke('orbita:get-show-in-system-tray');
  },

  setAutoLaunch: (enabled: boolean) => {
    return ipcRenderer.invoke('orbita:set-auto-launch', enabled);
  },

  getAutoLaunchState: () => {
    return ipcRenderer.invoke('orbita:get-auto-launch-state');
  },

  setScreenProtection: (enabled: boolean) => {
    return ipcRenderer.invoke('orbita:set-screen-protection', enabled);
  },

  getScreenProtection: () => {
    return ipcRenderer.invoke('orbita:get-screen-protection');
  },

  onScreenProtectionChanged: (callback: (enabled: boolean) => void) => {
    const handler = (_event: unknown, enabled: boolean) => callback(enabled);
    ipcRenderer.on('orbita:screen-protection-changed', handler);
    return () => ipcRenderer.removeListener('orbita:screen-protection-changed', handler);
  },

  setGhostMode: (enabled: boolean) => {
    return ipcRenderer.invoke('orbita:set-ghost-mode', enabled);
  },

  setF11FullscreenEnabled: (enabled: boolean) => {
    return ipcRenderer.invoke('orbita:set-f11-fullscreen-enabled', enabled);
  },

  setMaskDataOnScreenshot: (enabled: boolean) => {
    return ipcRenderer.invoke('orbita:set-mask-data-on-screenshot', enabled);
  },

  onScreenshotMask: (callback: (masked: boolean) => void) => {
    const handler = (_event: unknown, masked: boolean) => callback(masked);
    ipcRenderer.on('orbita:screenshot-mask', handler);
    return () => ipcRenderer.removeListener('orbita:screenshot-mask', handler);
  },

  notifyScreenshotMaskReady: () => {
    ipcRenderer.send('orbita:screenshot-mask-ready');
  },

  onScreenshotCaptured: (callback: (info: { masked: boolean }) => void) => {
    const handler = (_event: unknown, info: { masked: boolean }) => callback(info);
    ipcRenderer.on('orbita:screenshot-captured', handler);
    return () => ipcRenderer.removeListener('orbita:screenshot-captured', handler);
  },

  getGhostMode: () => {
    return ipcRenderer.invoke('orbita:get-ghost-mode');
  },

  onGhostModeChanged: (callback: (enabled: boolean) => void) => {
    const handler = (_event: unknown, enabled: boolean) => callback(enabled);
    ipcRenderer.on('orbita:ghost-mode-changed', handler);
    return () => ipcRenderer.removeListener('orbita:ghost-mode-changed', handler);
  },

  setHideMenuBar: (hide: boolean) => {
    return ipcRenderer.invoke('orbita:set-hide-menu-bar', hide);
  },

  getHideMenuBar: () => {
    return ipcRenderer.invoke('orbita:get-hide-menu-bar');
  },

  openOrbitaFromTray: () => {
    ipcRenderer.send('orbita:tray-menu-action', 'open');
  },

  closeOrbitaFromTray: () => {
    ipcRenderer.send('orbita:tray-menu-action', 'quit');
  },

  relaunchApp: () => {
    return ipcRenderer.invoke('app:relaunch');
  },

  getCurrentLanguage: () => {
    return ipcRenderer.invoke('orbita:get-current-language');
  },

  setCurrentLanguage: (lang: string) => {
    ipcRenderer.send('orbita:set-current-language', lang);
  },

  onLanguageChanged: (callback: (lang: string) => void) => {
    const handler = (_event: unknown, lang: string) => callback(lang);
    ipcRenderer.on('orbita:language-changed', handler);
    return () => ipcRenderer.removeListener('orbita:language-changed', handler);
  },

  notificationsEnabled: () => {
    return ipcRenderer.invoke('orbita:notifications-enabled');
  },

  onNotificationsChanged: (callback: (enabled: boolean) => void) => {
    const handler = (_event: unknown, enabled: boolean) => callback(enabled);
    ipcRenderer.on('orbita:notifications-changed', handler);
    return () => ipcRenderer.removeListener('orbita:notifications-changed', handler);
  },

  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  maximizeWindow: () => ipcRenderer.invoke('window:maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  isWindowMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  isFullScreen: () => ipcRenderer.invoke('window:isFullScreen'),
  setFullScreen: (flag?: boolean) => ipcRenderer.invoke('window:setFullScreen', flag),
  toggleFullScreen: () => ipcRenderer.invoke('window:setFullScreen'),

  onWindowStateChange: (callback: (isMaximized: boolean) => void) => {
    const handler = (_event: unknown, isMaximized: boolean) => callback(isMaximized);
    ipcRenderer.on('window:state-changed', handler);
    return () => ipcRenderer.removeListener('window:state-changed', handler);
  },

  doubleClickTitleBar: () => ipcRenderer.send('window:double-click'),
  setWindowTitle: (title: string) => ipcRenderer.send('window:set-title', title),

  startSyncServer: () => ipcRenderer.invoke('sync:start-server'),
  
  stopSyncServer: () => ipcRenderer.invoke('sync:stop-server'),
  
  getSyncServerUrl: () => ipcRenderer.invoke('sync:get-url'),
  
  getLocalIp: () => ipcRenderer.invoke('sync:get-local-ip'),

  openExternal: (url: string) => ipcRenderer.invoke('orbita:openExternal', url),

  setAppIcon: (iconName: string) => {
    console.log('[Preload] Setting app icon:', iconName);
    ipcRenderer.send('orbita:set-app-icon', iconName);
  },

  setNotificationIcon: (iconName: string) => {
    console.log('[Preload] Setting notification icon:', iconName);
    ipcRenderer.send('orbita:set-notification-icon', iconName);
  },

  getCurrentIcons: () => {
    return ipcRenderer.invoke('orbita:get-current-icons');
  },

  getPlatform: () => ipcRenderer.invoke('orbita:get-platform'),
  getAppVersion: () => ipcRenderer.invoke('orbita:get-app-version'),
  getOsInfo: () => ipcRenderer.invoke('orbita:get-os-info'),

  downloadsSave: (dataBase64: string, fileName: string) =>
    ipcRenderer.invoke('downloads:save', dataBase64, fileName),

  saveFileAs: (data: string | Uint8Array | ArrayBuffer, fileName: string, filters?: Array<{ name: string; extensions: string[] }>) =>
    ipcRenderer.invoke('downloads:save-as', data, fileName, filters),

  exportSeedPdf: (payload: { words: string[]; masterSeed?: string; nickname?: string; publicId?: string; title?: string; subtitle?: string; warning?: string }) =>
    ipcRenderer.invoke('orbita:export-seed-pdf', payload),

  selectDirectory: () => ipcRenderer.invoke('orbita:selectDirectory'),
  openFolder: (folderPath: string) => ipcRenderer.invoke('orbita:openFolder', folderPath),
  saveBackupFile: (folderPath: string, fileName: string, data: Uint8Array | ArrayBuffer) =>
    ipcRenderer.invoke('orbita:saveBackupFile', folderPath, fileName, data),

  trimMemory: () =>
    ipcRenderer.invoke('app:trim-memory'),

  copyImage: (dataBase64: string) =>
    ipcRenderer.invoke('orbita:copy-image', dataBase64),

  openFile: (data: string | Uint8Array | ArrayBuffer, fileName: string) =>
    ipcRenderer.invoke('orbita:open-file', data, fileName),

  mediaGet: (originalUrl: string) =>
    ipcRenderer.invoke('media:get', originalUrl),

  mediaGetBatch: (requests: Array<{ url: string; sharedSecret: string; fileName?: string }>) =>
    ipcRenderer.invoke('media:get-batch', requests),

  mediaSave: (originalUrl: string, data: any, mimeType: string, chatId?: string, messageId?: string) =>
    ipcRenderer.invoke('media:save', originalUrl, data, mimeType, chatId, messageId),

  mediaClear: (categories?: string[]) =>
    ipcRenderer.invoke('media:clear', categories),

  mediaStats: () =>
    ipcRenderer.invoke('media:stats'),

  mediaDetailedStats: () =>
    ipcRenderer.invoke('media:detailed-stats'),

  mediaChatStats: () =>
    ipcRenderer.invoke('media:chat-stats'),

  mediaDeleteByChatId: (chatId: string) =>
    ipcRenderer.invoke('media:delete-by-chat', chatId),

  mediaGetFolderInfo: () => ipcRenderer.invoke('media:get-folder-info'),
  mediaPickFolder: () => ipcRenderer.invoke('media:pick-folder'),
  mediaResetFolder: () => ipcRenderer.invoke('media:reset-folder'),
  mediaOpenFolder: () => ipcRenderer.invoke('media:open-folder'),
  optimizeMemory: () => ipcRenderer.invoke('system:optimize-memory'),
  getMemoryInfo: () => ipcRenderer.invoke('system:get-memory'),

  getDiskSpace: () =>
    ipcRenderer.invoke('system:disk-space'),

  mediaEvictByAge: (ageMs: number) =>
    ipcRenderer.invoke('media:evict-by-age', ageMs),

  mediaEvictBySize: (targetSize: number) =>
    ipcRenderer.invoke('media:evict-by-size', targetSize),

  mediaSetLimit: (type: 'total' | 'media', size: number) =>
    ipcRenderer.invoke('media:set-limit', { type, size }),

  isStorageLocked: () => ipcRenderer.invoke('storage:is-locked'),
  isPinSet: () => ipcRenderer.invoke('storage:is-pin-set'),
  unlockStorage: (pin: string) => ipcRenderer.invoke('storage:unlock', pin),
  setStoragePin: (pin: string) => ipcRenderer.invoke('storage:set-pin', pin),
  removeStoragePin: () => ipcRenderer.invoke('storage:remove-pin'),
  storageGet: (key: string) => ipcRenderer.invoke('storage:get', key),
  storageSet: (key: string, value: string) => ipcRenderer.invoke('storage:set', key, value),
  storageRemove: (key: string) => ipcRenderer.invoke('storage:remove', key),
  storageMigrate: () => ipcRenderer.invoke('storage:migrate'),
  setActiveAccountScope: (accountId: string) => {
    currentActiveAccountId = accountId || 'account_1';
  },
  storageGetMessages: (chatId: string, limit?: number, offset?: number) =>
    ipcRenderer.invoke('storage:get-messages', getScopedChatId(chatId), limit, offset),
  storageGetAllRecentMessages: (limitPerChat?: number) =>
    ipcRenderer.invoke('storage:get-all-recent-messages', currentActiveAccountId, limitPerChat),
  storageAddMessage: (chatId: string, messageId: string, messageData: any) =>
    ipcRenderer.invoke('storage:add-message', getScopedChatId(chatId), getScopedMsgId(messageId), messageData),
  storageAddMessagesBatch: (chatId: string, messages: Array<{ id: string; messageData: any }>) =>
    ipcRenderer.invoke('storage:add-messages-batch', getScopedChatId(chatId), messages),
  storageDeleteMessages: (chatId: string) =>
    ipcRenderer.invoke('storage:delete-messages', getScopedChatId(chatId)),
  storageDeleteMessage: (messageId: string) =>
    ipcRenderer.invoke('storage:delete-message', getScopedMsgId(messageId)),
  storageDeleteMessagesByIds: (messageIds: string[]) =>
    ipcRenderer.invoke('storage:delete-messages-by-ids', messageIds.map(getScopedMsgId)),
  storageMigrateChat: (fromChatId: string, toChatId: string) =>
    ipcRenderer.invoke('storage:migrate-chat', getScopedChatId(fromChatId), getScopedChatId(toChatId)),
  storageSearchMessages: (query: string, limit?: number) =>
    ipcRenderer.invoke('storage:search-messages', query, limit),
  storageSearchMessagesInChat: (chatId: string, query: string, limit?: number) =>
    ipcRenderer.invoke('storage:search-messages-in-chat', getScopedChatId(chatId), query, limit),
  storageSyncFts: () =>
    ipcRenderer.invoke('storage:sync-fts'),
  rustSearchBm25InMemory: (docsJson: string, query: string, limit?: number) =>
    ipcRenderer.invoke('storage:search-bm25-in-memory', docsJson, query, limit),
  compressImageNative: (data: Uint8Array | ArrayBuffer, maxWidth: number, maxHeight: number, quality?: number, format?: string) =>
    ipcRenderer.invoke('native:compress-image', data, maxWidth, maxHeight, quality, format),
  compressAvatarNative: (data: Uint8Array | ArrayBuffer, maxSize?: number, quality?: number) =>
    ipcRenderer.invoke('native:compress-avatar', data, maxSize, quality),
  generateBlurPreview: (data: Uint8Array | ArrayBuffer, thumbSize?: number) =>
    ipcRenderer.invoke('native:generate-blur-preview', data, thumbSize),
  encryptFileStream: (sourcePath: string, targetPath: string, keyHex: string) =>
    ipcRenderer.invoke('native:encrypt-file-stream', sourcePath, targetPath, keyHex),
  decryptFileStream: (sourcePath: string, targetPath: string, keyHex: string) =>
    ipcRenderer.invoke('native:decrypt-file-stream', sourcePath, targetPath, keyHex),

  setProxy: (config: {
    host: string;
    port: number;
    type?: string;
    username?: string;
    password?: string;
    method?: string;
    sni?: string;
    allowInsecure?: boolean;
    proxyCalls?: boolean;
  }) => ipcRenderer.invoke('orbita:setProxy', config),

  clearProxy: () => ipcRenderer.invoke('orbita:clearProxy'),
  setKillSwitchIsolation: (isolate: boolean) =>
    ipcRenderer.invoke('orbita:setKillSwitchIsolation', isolate),
  checkProxyPing: (
    configOrHost:
      | {
          host: string;
          port: number;
          type?: string;
          username?: string;
          password?: string;
          method?: string;
          sni?: string;
          allowInsecure?: boolean;
          proxyCalls?: boolean;
        }
      | string,
    portOrTimeout?: number,
    timeoutMs?: number
  ) => ipcRenderer.invoke('orbita:checkProxyPing', configOrHost, portOrTimeout, timeoutMs),
  verifyProxyConnection: (config?: {
    host: string;
    port: number;
    type?: string;
    username?: string;
    password?: string;
    method?: string;
    sni?: string;
    allowInsecure?: boolean;
    proxyCalls?: boolean;
  }) => ipcRenderer.invoke('orbita:verifyProxyConnection', config),


  rustEncryptFile: (data: Uint8Array | ArrayBuffer, sharedSecretHex: string) =>
    ipcRenderer.invoke('orbita:rustEncryptFile', data, sharedSecretHex),
  rustDecryptFile: (data: Uint8Array | ArrayBuffer, sharedSecretHex: string) =>
    ipcRenderer.invoke('orbita:rustDecryptFile', data, sharedSecretHex),
  rustDeriveSharedSecret: (myPrivateKeyHex: string, otherPublicKeyHex: string) =>
    ipcRenderer.invoke('orbita:rustDeriveSharedSecret', myPrivateKeyHex, otherPublicKeyHex),
  rustDeriveRootKey: (sharedSecretHex: string) =>
    ipcRenderer.invoke('orbita:rustDeriveRootKey', sharedSecretHex),
  rustGetDirectChatId: (userAUuid: string, userBUuid: string) =>
    ipcRenderer.invoke('orbita:rustGetDirectChatId', userAUuid, userBUuid),
  rustDeriveTicketKey: (ticketNumber: string) =>
    ipcRenderer.invoke('orbita:rustDeriveTicketKey', ticketNumber),
  rustGenerateKeyPair: () =>
    ipcRenderer.invoke('orbita:rustGenerateKeyPair'),
  rustDerivePublicKey: (privateKeyHex: string) =>
    ipcRenderer.invoke('orbita:rustDerivePublicKey', privateKeyHex),
  rustEncryptMessage: (key: Uint8Array, plaintext: Uint8Array, nonce?: Uint8Array, associatedData?: Uint8Array) =>
    ipcRenderer.invoke('orbita:rustEncryptMessage', key, plaintext, nonce, associatedData),
  rustDecryptMessage: (key: Uint8Array, ciphertext: Uint8Array, nonce: Uint8Array, tag: Uint8Array, associatedData?: Uint8Array) =>
    ipcRenderer.invoke('orbita:rustDecryptMessage', key, ciphertext, nonce, tag, associatedData),
  rustRatchetInitSymmetric: (rootKeyHex: string, ourDHPrivateHex: string, ourDHPublicHex: string, theirDHPublicHex: string) =>
    ipcRenderer.invoke('orbita:rustRatchetInitSymmetric', rootKeyHex, ourDHPrivateHex, ourDHPublicHex, theirDHPublicHex),
  rustRatchetEncrypt: (stateJson: string, plaintext: string, associatedData?: Uint8Array) =>
    ipcRenderer.invoke('orbita:rustRatchetEncrypt', stateJson, plaintext, associatedData),
  rustRatchetDecryptBatch: (
    stateJson: string,
    items: Array<{ ciphertext: string; index: number; dhPublicKey: string; prevChainCount?: number; associatedData?: Uint8Array }>
  ) => ipcRenderer.invoke('orbita:rustRatchetDecryptBatch', stateJson, items),
  rustX3dhInitiatorSecret: (
    ourIdentityPrivHex: string,
    ourEphemeralPrivHex: string,
    theirIdentityPubHex: string,
    theirSignedPrekeyPubHex: string,
    theirOneTimePrekeyPubHex?: string
  ) => ipcRenderer.invoke('orbita:rustX3dhInitiatorSecret', ourIdentityPrivHex, ourEphemeralPrivHex, theirIdentityPubHex, theirSignedPrekeyPubHex, theirOneTimePrekeyPubHex),
  rustX3dhResponderSecret: (
    ourIdentityPrivHex: string,
    ourSignedPrekeyPrivHex: string,
    theirIdentityPubHex: string,
    theirEphemeralPubHex: string,
    ourOneTimePrekeyPrivHex?: string
  ) => ipcRenderer.invoke('orbita:rustX3dhResponderSecret', ourIdentityPrivHex, ourSignedPrekeyPrivHex, theirIdentityPubHex, theirEphemeralPubHex, ourOneTimePrekeyPrivHex),
  rustStripExif: (data: Uint8Array | ArrayBuffer, mime?: string) =>
    ipcRenderer.invoke('native:strip-exif', data, mime),
  rustPrepareImageFile: (params: {
    sourcePath: string;
    destPath?: string;
    maxWidth?: number;
    maxHeight?: number;
    quality?: number;
    format?: string;
    encryptionKeyHex?: string;
    includeBlur?: boolean;
  }) => ipcRenderer.invoke('native:prepare-image-file', params),
  rustDownloadAndDecryptMedia: (params: {
    url: string;
    decryptionKeyHex?: string;
    cacheKey?: string;
    mimeType?: string;
    chatId?: string;
    messageId?: string;
    destPath?: string;
    timeoutMs?: number;
  }) => ipcRenderer.invoke('native:download-decrypt-media', params),
  rustDenoiseAudioFrame: (samples: Float32Array, sessionId?: string, strength?: number) =>
    ipcRenderer.invoke('orbita:rustDenoiseAudioFrame', samples, sessionId, strength),
  rustDenoisePcm16: (pcmData: Uint8Array | ArrayBuffer, strength?: number) =>
    ipcRenderer.invoke('orbita:rustDenoisePcm16', pcmData, strength),
  rustResetAudioDenoiser: (sessionId?: string) =>
    ipcRenderer.invoke('orbita:rustResetAudioDenoiser', sessionId),
  rustProbeGateways: (urls: string[], timeoutMs?: number) =>
    ipcRenderer.invoke('network:probe-gateways', urls, timeoutMs),
  rustDownloadFileResumable: (url: string, destPath: string, timeoutMs?: number, maxRetries?: number) =>
    ipcRenderer.invoke('network:download-file', url, destPath, timeoutMs, maxRetries),
  rustUploadMultipartFile: (url: string, filePath: string, fieldsJson: string, fileFieldName?: string, timeoutMs?: number) =>
    ipcRenderer.invoke('network:upload-multipart', url, filePath, fieldsJson, fileFieldName, timeoutMs),
  rustProcessAudioWaveform: (data: Uint8Array | ArrayBuffer, numBars: number) =>
    ipcRenderer.invoke('orbita:rustProcessAudioWaveform', data, numBars),
  rustResizeImage: (data: Uint8Array | ArrayBuffer, maxWidth: number, maxHeight: number, quality?: number) =>
    ipcRenderer.invoke('orbita:rustResizeImage', data, maxWidth, maxHeight, quality),
  rustFastTextSearch: (haystack: string[], query: string) =>
    ipcRenderer.invoke('orbita:rustFastTextSearch', haystack, query),
  rustReadFileFast: (filePath: string) =>
    ipcRenderer.invoke('orbita:rustReadFileFast', filePath),
  getDesktopSources: (opts?: { types?: Array<'screen' | 'window'>; thumbnailWidth?: number; thumbnailHeight?: number; fetchWindowIcons?: boolean }) =>
    ipcRenderer.invoke('orbita:get-desktop-sources', opts),
  checkForUpdates: () => ipcRenderer.invoke('orbita:checkForUpdates'),
  downloadUpdate: () => ipcRenderer.invoke('orbita:downloadUpdate'),
  quitAndInstallUpdate: () => ipcRenderer.invoke('orbita:quitAndInstallUpdate'),
  getDownloadedUpdate: () => ipcRenderer.invoke('orbita:getDownloadedUpdate'),
  setAutoDownloadUpdates: (autoDownload: boolean) =>
    ipcRenderer.invoke('orbita:setAutoDownloadUpdates', autoDownload),
  onUpdateStatus: (callback: (data: any) => void) => {
    const handler = (_event: unknown, data: any) => callback(data);
    ipcRenderer.on('orbita:updateStatus', handler);
    return () => ipcRenderer.removeListener('orbita:updateStatus', handler);
  },
  scanUsbKey: (preferredDrive?: string) => ipcRenderer.invoke('orbita:scanUsbKey', preferredDrive),
  getRemovableDrives: () => ipcRenderer.invoke('orbita:getRemovableDrives'),
  writeUsbKey: (targetDir: string, keyData: any) => ipcRenderer.invoke('orbita:writeUsbKey', targetDir, keyData),
  readKeyFile: (filePath: string) => ipcRenderer.invoke('orbita:readKeyFile', filePath),
  checkWindowsHello: () => ipcRenderer.invoke('orbita:check-windows-hello'),
  verifyWindowsHello: (message?: string) => ipcRenderer.invoke('orbita:verify-windows-hello', message),
  setSplashStatus: (text: string) => ipcRenderer.invoke('orbita:set-splash-status', text),
  notifyAppReady: () => ipcRenderer.send('orbita:app-ready'),
  getHardwareScore: () => ipcRenderer.invoke('orbita:get-hardware-score'),
  getSystemFonts: () => ipcRenderer.invoke('orbita:get-system-fonts'),
});

contextBridge.exposeInMainWorld('orbitaNotif', {
  onShow: (callback: (payload: any) => void) => {
    const handler = (_event: unknown, payload: any) => callback(payload);
    ipcRenderer.on('notif:show', handler);
    return () => ipcRenderer.removeListener('notif:show', handler);
  },
  onIconData: (callback: (data: string) => void) => {
    const handler = (_event: unknown, data: string) => callback(data);
    ipcRenderer.on('notif:icon-data', handler);
    return () => ipcRenderer.removeListener('notif:icon-data', handler);
  },
  onClearAll: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on('notif:clear-all', handler);
    return () => ipcRenderer.removeListener('notif:clear-all', handler);
  },
  clickNotification: (data: { chatId?: string }) => {
    ipcRenderer.send('notif-window:clicked', data);
  },
  allClosed: () => {
    ipcRenderer.send('notif-window:all-closed');
  },
});

Object.defineProperty(window, '__ELECTRON_RENDERER__', {
  value: true,
  configurable: false,
  writable: false,
});

console.log('[Preload] Script finished, __ELECTRON_RENDERER__ set');