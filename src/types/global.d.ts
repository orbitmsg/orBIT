// src/types/global.d.ts

interface SyncServerResult {
  url: string;
  port: number;
}

interface OrbitaCustomNotificationPayload {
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
}

interface AudioMetadata {
  title: string;
  artist: string;
  duration: number;
  size: number;
  cover: string | null;
}

declare global {
  interface Window {
    jsmediatags: any;
    __ELECTRON_RENDERER__?: boolean;
    __orbitaPusher?: any;
    typingTimeout?: ReturnType<typeof setTimeout>;

    orbita: {
      pickFile: (extensions: string[]) => Promise<string | string[] | null>;
      uploadMedia: (filePath: string, publicId: string) => Promise<{
        success: boolean;
        secure_url: string;
        error?: string;
        bytes?: number;
      }>;
      readFileAsDataURL: (filePath: string) => Promise<string | null>;
      writeTempFile: (data: string | Uint8Array | ArrayBuffer, extension?: string) => Promise<string | null>;
      deleteTempFile: (filePath: string) => Promise<void>;
      readClipboardImage?: () => Promise<string | null>;
      readClipboardText?: () => Promise<string>;
      writeClipboardText?: (text: string) => Promise<boolean>;
      onUploadProgress: (
        callback: (data: { publicId: string; uploadedBytes: number; totalBytes: number }) => void
      ) => () => void;
      cancelUpload?: (publicId?: string) => Promise<{ success: boolean }>;
      getFileSize: (filePath: string) => Promise<number>;
      getAudioMetadata: (filePath: string) => Promise<AudioMetadata>;
      getVideoMetadata?: (filePath: string) => Promise<{
        width?: number;
        height?: number;
        duration?: number;
        codec?: string;
        preview?: string;
        blurPreview?: string;
      }>;
      prepareVideoForUpload?: (filePath: string, qualityMode?: 'sd' | 'hd') => Promise<{
        preparedPath: string;
        transcoded: boolean;
        mime: string;
      }>;
      getPathForFile?: (file: any) => string;
      showCustomNotification: (payload: OrbitaCustomNotificationPayload) => void;
      clearNotifications: () => void;
      onSystemResume?: (callback: () => void) => () => void;
      onNetworkChange?: (callback: () => void) => () => void;
      onOpenChat: (callback: (chatId: string) => void) => () => void;
      onDeepLink?: (callback: (url: string) => void) => () => void;
      setThemeForElectron: (themeId: string, themeVars: Record<string, string>) => void;
      getCurrentTheme: () => Promise<{ themeId: string; themeVars: Record<string, string> }>;
      isWindowVisible: () => Promise<boolean>;
      showWindow: () => Promise<void>;
      hideWindow: () => Promise<void>;
      setShowInSystemTray: (enabled: boolean) => Promise<boolean>;
      getShowInSystemTray: () => Promise<boolean>;
      setAutoLaunch: (enabled: boolean) => Promise<boolean>;
      getAutoLaunchState: () => Promise<boolean>;
      setScreenProtection: (enabled: boolean) => Promise<boolean>;
      getScreenProtection: () => Promise<boolean>;
      onScreenProtectionChanged?: (callback: (enabled: boolean) => void) => () => void;
      setGhostMode?: (enabled: boolean) => Promise<boolean>;
      getGhostMode?: () => Promise<boolean>;
      onGhostModeChanged?: (callback: (enabled: boolean) => void) => () => void;
      setF11FullscreenEnabled?: (enabled: boolean) => Promise<boolean>;
      setMaskDataOnScreenshot?: (enabled: boolean) => Promise<boolean>;
      onScreenshotMask?: (callback: (masked: boolean) => void) => () => void;
      notifyScreenshotMaskReady?: () => void;
      onScreenshotCaptured?: (callback: (info: { masked: boolean }) => void) => () => void;
      setHideMenuBar: (hide: boolean) => Promise<boolean>;
      getHideMenuBar: () => Promise<boolean>;
      openOrbitaFromTray: () => void;
      closeOrbitaFromTray: () => void;
      minimizeWindow: () => Promise<void>;
      maximizeWindow: () => Promise<void>;
      closeWindow: () => Promise<void>;
      isWindowMaximized: () => Promise<boolean>;
      toggleFullScreen: () => Promise<void>;
      onWindowStateChange: (callback: (isMaximized: boolean) => void) => () => void;
      onAppVisibilityChanged?: (callback: (visible: boolean) => void) => () => void;
      onAppFocusChanged?: (callback: (focused: boolean) => void) => () => void;
      doubleClickTitleBar: () => void;
      setWindowTitle?: (title: string) => void;
      notificationsEnabled: () => Promise<boolean>;
      onNotificationsChanged: (callback: (enabled: boolean) => void) => () => void;
      startSyncServer: () => Promise<SyncServerResult>;
      stopSyncServer: () => Promise<{ success: boolean }>;
      getSyncServerUrl: () => Promise<string>;
      getLocalIp: () => Promise<string>;
      openExternal: (url: string) => Promise<void>;
      setAppIcon: (iconName: string) => void;
      setNotificationIcon: (iconName: string) => void;
      downloadsSave: (dataBase64: string, fileName: string) => Promise<{ path: string }>;
      saveFileAs: (data: string | Uint8Array | ArrayBuffer, fileName: string, filters?: Array<{ name: string; extensions: string[] }>) => Promise<{ success?: boolean; canceled?: boolean; path?: string; error?: string }>;
      copyImage: (dataBase64: string) => Promise<{ success: boolean; error?: string }>;
      openFile: (data: string | Uint8Array | ArrayBuffer, fileName: string) => Promise<{ success: boolean; path?: string; error?: string }>;
      mediaGet: (originalUrl: string) => Promise<{ data: string | Uint8Array | ArrayBuffer; mime: string } | null>;
      mediaSave: (originalUrl: string, data: string | Uint8Array | ArrayBuffer, mimeType: string, chatId?: string, messageId?: string) => Promise<void>;
      mediaClear: (categories?: string[]) => Promise<{ deleted: number }>;
      mediaStats: () => Promise<{ count: number; totalSize: number }>;
      mediaDetailedStats: () => Promise<{
        totalCount: number;
        totalSize: number;
        byType: Record<string, { count: number; size: number }>;
      }>;
      mediaChatStats: () => Promise<Array<{ chat_id: string; count: number; size: number }>>;
      getDiskSpace: () => Promise<{ total: number; free: number; used: number }>;
      mediaEvictByAge: (ageMs: number) => Promise<{ deleted: number }>;
      mediaEvictBySize: (targetSize: number) => Promise<{ deleted: number }>;
      mediaSetLimit: (type: 'total' | 'media', size: number) => Promise<{ deleted: number }>;
      mediaGetBatch: (requests: Array<{ url: string; sharedSecret: string; fileName?: string }>) => Promise<Array<{ url: string; data: string | null; mime: string | null }>>;
      mediaDeleteByChatId?: (chatId: string) => Promise<{ deleted: number }>;
      mediaGetFolderInfo?: () => Promise<{ path: string; isDefault: boolean; exists: boolean }>;
      mediaPickFolder?: () => Promise<{ success: boolean; path: string }>;
      mediaResetFolder?: () => Promise<{ success: boolean; path: string }>;
      mediaOpenFolder?: () => Promise<boolean>;
      optimizeMemory?: () => Promise<{ success: boolean; trimmed: boolean; memory?: { workingSetBytes: number; pagefileBytes: number } }>;
      getMemoryInfo?: () => Promise<{ workingSetBytes: number; peakWorkingSetBytes: number; pagefileBytes: number }>;
      destroyMedia?: (urlOrFileId: string) => Promise<{ success: boolean }>;
      setProxy?: (config: {
        host: string;
        port: number;
        type?: string;
        username?: string;
        password?: string;
        method?: string;
        sni?: string;
        allowInsecure?: boolean;
        proxyCalls?: boolean;
      }) => Promise<{ success: boolean; localPort?: number; error?: string }>;
      clearProxy?: () => Promise<{ success: boolean; error?: string }>;
      setKillSwitchIsolation?: (isolate: boolean) => Promise<{ success: boolean; error?: string }>;
      checkProxyPing?: (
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
      ) => Promise<{ success: boolean; ping?: number; error?: string }>;
      verifyProxyConnection?: (config?: {
        host: string;
        port: number;
        type?: string;
        username?: string;
        password?: string;
        method?: string;
        sni?: string;
        allowInsecure?: boolean;
        proxyCalls?: boolean;
      }) => Promise<{ success: boolean; exitIp?: string; ping?: number; error?: string }>;

      // Native Rust Hardware-Accelerated Cryptography
      rustEncryptFile?: (data: Uint8Array | ArrayBuffer, sharedSecretHex: string) => Promise<Uint8Array | null>;
      rustDecryptFile?: (data: Uint8Array | ArrayBuffer, sharedSecretHex: string) => Promise<Uint8Array | null>;
      rustDeriveSharedSecret?: (myPrivateKeyHex: string, otherPublicKeyHex: string) => Promise<string | null>;
      rustDeriveRootKey?: (sharedSecretHex: string) => Promise<string | null>;
      rustGetDirectChatId?: (userAUuid: string, userBUuid: string) => Promise<string | null>;
      rustDeriveTicketKey?: (ticketNumber: string) => Promise<string | null>;
      rustGenerateKeyPair?: () => Promise<{ public_key: string; private_key: string } | null>;
      rustDerivePublicKey?: (privateKeyHex: string) => Promise<string | null>;
      rustEncryptMessage?: (key: Uint8Array, plaintext: Uint8Array, nonce?: Uint8Array, associatedData?: Uint8Array) => Promise<{ ciphertext: Uint8Array; nonce: Uint8Array; tag: Uint8Array } | null>;
      rustDecryptMessage?: (key: Uint8Array, ciphertext: Uint8Array, nonce: Uint8Array, tag: Uint8Array, associatedData?: Uint8Array) => Promise<Uint8Array | null>;
      rustRatchetInitSymmetric?: (rootKeyHex: string, ourDHPrivateHex: string, ourDHPublicHex: string, theirDHPublicHex: string) => Promise<string | null>;
      rustRatchetEncrypt?: (stateJson: string, plaintext: string, associatedData?: Uint8Array) => Promise<{ ciphertext: string; index: number; dhPublicKey: string; prevChainCount: number; stateJson: string } | null>;
      rustRatchetDecryptBatch?: (
        stateJson: string,
        items: Array<{ ciphertext: string; index: number; dhPublicKey: string; prevChainCount?: number; associatedData?: Uint8Array }>
      ) => Promise<{ plaintexts: Array<string | null>; stateJson: string } | null>;
      rustX3dhInitiatorSecret?: (
        ourIdentityPrivHex: string,
        ourEphemeralPrivHex: string,
        theirIdentityPubHex: string,
        theirSignedPrekeyPubHex: string,
        theirOneTimePrekeyPubHex?: string
      ) => Promise<string | null>;
      rustX3dhResponderSecret?: (
        ourIdentityPrivHex: string,
        ourSignedPrekeyPrivHex: string,
        theirIdentityPubHex: string,
        theirEphemeralPubHex: string,
        ourOneTimePrekeyPrivHex?: string
      ) => Promise<string | null>;
      rustStripExif?: (data: Uint8Array | ArrayBuffer, mime?: string) => Promise<Uint8Array | null>;
      rustPrepareImageFile?: (params: {
        sourcePath: string;
        destPath?: string;
        maxWidth?: number;
        maxHeight?: number;
        quality?: number;
        format?: string;
        encryptionKeyHex?: string;
        includeBlur?: boolean;
      }) => Promise<{ outputPath: string; width: number; height: number; mime: string; size: number; blurPreview?: string; encrypted: boolean } | null>;
      rustDownloadAndDecryptMedia?: (params: {
        url: string;
        decryptionKeyHex?: string;
        cacheKey?: string;
        mimeType?: string;
        chatId?: string;
        messageId?: string;
        destPath?: string;
        timeoutMs?: number;
      }) => Promise<{ localPath: string; fileSize: number; mimeType: string; cached: boolean } | null>;
      rustDenoiseAudioFrame?: (samples: Float32Array, sessionId?: string, strength?: number) => Promise<Float32Array | null>;
      rustDenoisePcm16?: (pcmData: Uint8Array | ArrayBuffer, strength?: number) => Promise<Uint8Array | null>;
      rustResetAudioDenoiser?: (sessionId?: string) => Promise<boolean>;
      rustProbeGateways?: (urls: string[], timeoutMs?: number) => Promise<Array<{ url: string; ok: boolean; status: number; latencyMs: number }> | null>;
      rustDownloadFileResumable?: (url: string, destPath: string, timeoutMs?: number, maxRetries?: number) => Promise<{ path: string; bytes: number; status: number; resumed: boolean } | null>;
      rustUploadMultipartFile?: (url: string, filePath: string, fieldsJson: string, fileFieldName?: string, timeoutMs?: number) => Promise<{ status: number; body: string } | null>;
      rustProcessAudioWaveform?: (data: Uint8Array | ArrayBuffer, numBars: number) => Promise<number[] | null>;
      rustResizeImage?: (data: Uint8Array | ArrayBuffer, maxWidth: number, maxHeight: number, quality?: number) => Promise<Uint8Array | null>;
      rustFastTextSearch?: (haystack: string[], query: string) => Promise<number[] | null>;
      rustReadFileFast?: (filePath: string) => Promise<Uint8Array | null>;
      storageSearchMessages?: (query: string, limit?: number) => Promise<Array<{ id: string; message_id: string; chat_id: string; snippet?: string }>>;
      storageSearchMessagesInChat?: (chatId: string, query: string, limit?: number) => Promise<Array<{ id: string; message_id: string; chat_id: string; snippet?: string }>>;
      storageSyncFts?: () => Promise<number>;
      rustSearchBm25InMemory?: (docsJson: string, query: string, limit?: number) => Promise<Array<{ id: string; message_id: string; chat_id: string; snippet?: string }>>;
      compressImageNative?: (data: Uint8Array | ArrayBuffer, maxWidth: number, maxHeight: number, quality?: number, format?: string) => Promise<{ data: Uint8Array; width: number; height: number; mime: string; size: number } | null>;
      compressAvatarNative?: (data: Uint8Array | ArrayBuffer, maxSize?: number, quality?: number) => Promise<{ data: Uint8Array; width: number; height: number; mime: string; size: number } | null>;
      generateBlurPreview?: (data: Uint8Array | ArrayBuffer, thumbSize?: number) => Promise<string | null>;
      encryptFileStream?: (sourcePath: string, targetPath: string, keyHex: string) => Promise<boolean>;
      decryptFileStream?: (sourcePath: string, targetPath: string, keyHex: string) => Promise<boolean>;
      checkForUpdates?: () => Promise<any>;
      downloadUpdate?: () => Promise<any>;
      quitAndInstallUpdate?: () => Promise<void>;
      getDownloadedUpdate?: () => Promise<{ downloaded: boolean; version: string | null }>;
      getAppVersion?: () => Promise<string>;
      setAutoDownloadUpdates?: (autoDownload: boolean) => Promise<boolean>;
      onUpdateStatus?: (callback: (data: {
        status: 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error' | 'dev-mode';
        version?: string;
        percent?: number;
        transferred?: number;
        total?: number;
        bytesPerSecond?: number;
        error?: string;
        releaseNotes?: string;
      }) => void) => () => void;
      openMediaWindow?: (payload?: any) => Promise<{ success: boolean }>;
      closeMediaWindow?: () => Promise<{ success: boolean }>;
      repairVideoMedia?: (url: string) => Promise<{ success: boolean; data?: Uint8Array; mime?: string }>;
      getMediaPayload?: () => Promise<any>;
      onMediaPayload?: (callback: (payload: any) => void) => () => void;
      sendMediaAction?: (action: any) => void;
      onMediaAction?: (callback: (action: any) => void) => () => void;
      setSplashStatus?: (text: string) => Promise<boolean>;
      notifyAppReady?: () => void;
      relaunchApp?: () => Promise<{ success: boolean; error?: string }>;
      getCurrentLanguage?: () => Promise<string>;
      setCurrentLanguage?: (lang: string) => void;
      onLanguageChanged?: (callback: (lang: string) => void) => () => void;
      checkWindowsHello?: () => Promise<{ available: boolean; status?: string; reason?: string }>;
      verifyWindowsHello?: (message?: string) => Promise<{ verified: boolean; status?: string }>;
      getHardwareScore?: () => Promise<{ score: 'weak' | 'medium' | 'strong'; cores: number; ramGB: number; gpuVendor: string }>;
      getSystemFonts?: () => Promise<string[]>;
    };
  }

  interface MediaMetadataInit {
    title?: string;
    artist?: string;
    album?: string;
    artwork?: MediaImage[];
  }
  interface MediaImage {
    src: string;
    sizes?: string;
    type?: string;
  }
  interface MediaPositionState {
    duration?: number;
    playbackRate?: number;
    position?: number;
  }
  interface MediaSession {
    metadata: MediaMetadata | null;
    playbackState: 'none' | 'paused' | 'playing';
    setActionHandler(
      action: 'play' | 'pause' | 'previoustrack' | 'nexttrack' | 'seekto' | 'stop' | 'seekbackward' | 'seekforward',
      handler: ((details: { seekTime?: number; seekOffset?: number; fastSeek?: boolean }) => void) | null
    ): void;
    setPositionState(state?: MediaPositionState): void;
  }
  class MediaMetadata {
    constructor(init?: MediaMetadataInit);
    title: string;
    artist: string;
    album: string;
    artwork: MediaImage[];
  }
  interface Navigator {
    mediaSession: MediaSession;
  }
}

export {};