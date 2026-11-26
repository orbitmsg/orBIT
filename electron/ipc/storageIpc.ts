import { app, ipcMain } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import * as crypto from 'crypto';
import * as sqlite3 from 'sqlite3';
import { getLocalKey, isPinLocked, isPinSet, unlockWithPin, setupPin, removePin } from '../localKey';

const APP_DB_NAME = 'orbita.db';
const KV_TABLE = 'kv_store';
const MSG_TABLE = 'messages';
let appDbInstance: sqlite3.Database | null = null;

export interface StorageIpcDeps {
  getNativeModule: () => any;
  getMasterKey?: () => Buffer | null;
  encryptData?: (data: Buffer) => Buffer;
  decryptData?: (data: Buffer) => Buffer | null;
}

let getNativeModuleRef: () => any = () => null;
let getMasterKeyOverride: (() => Buffer | null) | undefined;
let encryptDataOverride: ((data: Buffer) => Buffer) | undefined;
let decryptDataOverride: ((data: Buffer) => Buffer | null) | undefined;

export function configureStorageIpc(deps: StorageIpcDeps): void {
  getNativeModuleRef = deps.getNativeModule;
  getMasterKeyOverride = deps.getMasterKey;
  encryptDataOverride = deps.encryptData;
  decryptDataOverride = deps.decryptData;
}

function resolveMasterKey(): Buffer | null {
  return getMasterKeyOverride ? getMasterKeyOverride() : getLocalKey();
}

function resolveEncryptData(data: Buffer): Buffer {
  if (encryptDataOverride) {
    return encryptDataOverride(data);
  }
  const key = resolveMasterKey();
  if (!key) throw new Error('Storage is locked');
  const nativeModule = getNativeModuleRef();
  if (nativeModule && nativeModule.rustEncryptData) {
    try {
      return nativeModule.rustEncryptData(data, key.toString('hex'));
    } catch {}
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, ciphertext, authTag]);
}

function resolveDecryptData(data: Buffer): Buffer | null {
  if (decryptDataOverride) {
    return decryptDataOverride(data);
  }
  const key = resolveMasterKey();
  if (!key || data.length < 28) return null;
  const nativeModule = getNativeModuleRef();
  if (nativeModule && nativeModule.rustDecryptData) {
    try {
      const dec = nativeModule.rustDecryptData(data, key.toString('hex'));
      if (dec) return dec;
    } catch {}
  }
  const iv = data.subarray(0, 12);
  const authTag = data.subarray(data.length - 16);
  const ciphertext = data.subarray(12, data.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    return null;
  }
}

export function getAppDbPath(): string {
  return path.join(app.getPath('userData'), APP_DB_NAME);
}

export function initStorageDb(): Promise<void> {
  const nativeModule = getNativeModuleRef();
  if (nativeModule && nativeModule.rustStorageInitDb) {
    try {
      nativeModule.rustStorageInitDb(getAppDbPath());
    } catch (e) {
      console.error('[RustStorage] rustStorageInitDb error:', e);
    }
  }

  return new Promise((resolve, reject) => {
    const dbPath = getAppDbPath();
    appDbInstance = new sqlite3.Database(dbPath);
    appDbInstance.configure('busyTimeout', 5000);
    appDbInstance.serialize(() => {
      appDbInstance!.run('PRAGMA busy_timeout = 5000;');
      appDbInstance!.run('PRAGMA journal_mode = WAL;');
      appDbInstance!.run('PRAGMA synchronous = NORMAL;');
      appDbInstance!.run('PRAGMA wal_autocheckpoint = 2000;');
      appDbInstance!.run('PRAGMA cache_size = -8192;');
      appDbInstance!.run(
        `
        CREATE TABLE IF NOT EXISTS ${KV_TABLE} (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        )
      `
      );
      appDbInstance!.run(
        `
        CREATE TABLE IF NOT EXISTS ${MSG_TABLE} (
          id TEXT PRIMARY KEY,
          chat_id TEXT NOT NULL,
          message_data TEXT NOT NULL,
          created_at INTEGER NOT NULL
        )
      `
      );
      appDbInstance!.run(`
        CREATE INDEX IF NOT EXISTS idx_messages_chat_id ON ${MSG_TABLE}(chat_id)
      `);
      appDbInstance!.run(
        `
        CREATE INDEX IF NOT EXISTS idx_messages_created_at ON ${MSG_TABLE}(created_at)
      `,
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
    });
  });
}

export function closeStorageDb(): Promise<void> {
  flushKvWritesSync();
  const nativeModule = getNativeModuleRef();
  if (nativeModule && nativeModule.rustStorageCloseDb) {
    try {
      nativeModule.rustStorageCloseDb(getAppDbPath());
    } catch {}
  }
  return new Promise((resolve, reject) => {
    if (appDbInstance) {
      appDbInstance.run('PRAGMA wal_checkpoint(TRUNCATE);', () => {
        appDbInstance!.close((err) => {
          appDbInstance = null;
          if (err) reject(err);
          else resolve();
        });
      });
    } else {
      resolve();
    }
  });
}

function getDb(): sqlite3.Database {
  if (!appDbInstance) throw new Error('Storage not initialized');
  return appDbInstance;
}

export function getVaultDir(): string {
  const dir = path.join(app.getPath('userData'), 'vault');
  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {}
  }
  return dir;
}

function writeVaultShadow(key: string, value: string) {
  try {
    const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filePath = path.join(getVaultDir(), `${safeKey}.enc`);
    const enc = resolveEncryptData(Buffer.from(value, 'utf8'));
    fs.writeFileSync(filePath, enc);
  } catch (err) {
    console.error(`[Storage] Failed to write vault shadow for "${key}":`, err);
  }
}

function readVaultShadow(key: string): string | null {
  try {
    const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filePath = path.join(getVaultDir(), `${safeKey}.enc`);
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath);
      const dec = resolveDecryptData(raw);
      if (dec) return dec.toString('utf8');
    }
  } catch (err) {
    console.error(`[Storage] Failed to read vault shadow for "${key}":`, err);
  }
  return null;
}

function deleteVaultShadow(key: string) {
  try {
    const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filePath = path.join(getVaultDir(), `${safeKey}.enc`);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {}
}

type KvWaiter = { resolve: () => void; reject: (err: unknown) => void };
const kvWriteQueue = new Map<string, { value: string; timer?: NodeJS.Timeout; waiters: KvWaiter[] }>();

export function flushKvWritesSync() {
  if (kvWriteQueue.size === 0) return;

  let masterKey: Buffer | null = null;
  try {
    masterKey = resolveMasterKey();
  } catch (err) {
    console.error('[Storage] Cannot flush KV writes, local key unavailable:', err);
    return;
  }

  if (!masterKey) {
    console.error('[Storage] Cannot flush KV writes while storage is locked');
    return;
  }

  const nativeModule = getNativeModuleRef();

  for (const [key, item] of Array.from(kvWriteQueue.entries())) {
    if (item.timer) {
      clearTimeout(item.timer);
      item.timer = undefined;
    }
    try {
      let wroteViaRust = false;
      if (nativeModule && nativeModule.rustStorageKvSet) {
        try {
          nativeModule.rustStorageKvSet(getAppDbPath(), key, item.value, masterKey.toString('hex'), getVaultDir());
          wroteViaRust = true;
        } catch (rustErr) {
          console.error(`[Storage] rustStorageKvSet failed during flush for "${key}":`, rustErr);
        }
      }
      if (!wroteViaRust) {
        const encrypted = resolveEncryptData(Buffer.from(item.value, 'utf8')).toString('base64');
        getDb().run(`INSERT OR REPLACE INTO ${KV_TABLE} (key, value) VALUES (?, ?)`, [key, encrypted], (dbErr) => {
          if (dbErr) {
            console.error(`[Storage] Failed to flush KV key "${key}" to SQLite:`, dbErr);
            if (!kvWriteQueue.has(key)) {
              kvWriteQueue.set(key, { value: item.value, waiters: [] });
            }
          }
        });
      }
      kvWriteQueue.delete(key);
      for (const w of item.waiters) w.resolve();
    } catch (err) {
      console.error(`[Storage] Failed to flush KV key "${key}", preserving in queue:`, err);
    }
  }

  if (nativeModule && nativeModule.rustStorageKvFlush) {
    try {
      nativeModule.rustStorageKvFlush(getAppDbPath());
    } catch (err) {
      console.error('[Storage] rustStorageKvFlush failed:', err);
    }
  }
}

export function getKvValue(key: string): Promise<string | null> {
  const pending = kvWriteQueue.get(key);
  if (pending) {
    return Promise.resolve(pending.value);
  }

  let masterKey: Buffer | null = null;
  try {
    masterKey = resolveMasterKey();
  } catch (err) {
    return Promise.reject(err);
  }

  if (!masterKey) {
    return Promise.resolve(null);
  }

  const nativeModule = getNativeModuleRef();
  if (nativeModule && nativeModule.rustStorageKvGet) {
    try {
      const res = nativeModule.rustStorageKvGet(getAppDbPath(), key, masterKey.toString('hex'), getVaultDir());
      if (res !== undefined && res !== null) {
        return Promise.resolve(res);
      }
    } catch (err) {
      console.error(`[Storage] rustStorageKvGet failed for "${key}":`, err);
    }
  }

  return new Promise((resolve, reject) => {
    getDb().get(`SELECT value FROM ${KV_TABLE} WHERE key = ?`, [key], (err, row: any) => {
      if (err) {
        console.error(`[Storage] SQLite read failed for KV key "${key}":`, err);
      }
      if (!err && row) {
        const raw = Buffer.from(row.value, 'base64');
        const decrypted = resolveDecryptData(raw);
        if (decrypted) {
          return resolve(decrypted.toString('utf8'));
        }
        console.error(`[Storage] Failed to decrypt KV key "${key}" from SQLite`);
      }
      const shadow = readVaultShadow(key);
      if (shadow !== null) {
        try {
          const encrypted = resolveEncryptData(Buffer.from(shadow, 'utf8')).toString('base64');
          getDb().run(`INSERT OR REPLACE INTO ${KV_TABLE} (key, value) VALUES (?, ?)`, [key, encrypted]);
        } catch {}
        return resolve(shadow);
      }
      if (err) {
        return reject(err);
      }
      if (row) {
        return reject(new Error(`Failed to decrypt KV key "${key}"`));
      }
      resolve(null);
    });
  });
}

export function setKvValue(key: string, value: string): Promise<void> {
  let masterKey: Buffer | null = null;
  try {
    masterKey = resolveMasterKey();
  } catch (err) {
    return Promise.reject(err);
  }

  if (!masterKey) {
    return Promise.reject(new Error('Storage is locked'));
  }

  const nativeModule = getNativeModuleRef();
  const isCritical = key.includes('auth') || key.includes('chat') || key.includes('registry') || key.includes('account');

  if (isCritical) {
    const existing = kvWriteQueue.get(key);
    const pendingWaiters = existing ? existing.waiters : [];
    if (existing && existing.timer) {
      clearTimeout(existing.timer);
    }
    kvWriteQueue.delete(key);

    if (nativeModule && nativeModule.rustStorageKvSet) {
      try {
        nativeModule.rustStorageKvSet(getAppDbPath(), key, value, masterKey.toString('hex'), getVaultDir());
        for (const w of pendingWaiters) w.resolve();
        return Promise.resolve();
      } catch (rustErr) {
        console.error(`[Storage] rustStorageKvSet failed for critical key "${key}", falling back to Node sqlite3:`, rustErr);
      }
    }

    writeVaultShadow(key, value);
    return new Promise((resolve, reject) => {
      try {
        const encrypted = resolveEncryptData(Buffer.from(value, 'utf8')).toString('base64');
        getDb().run(`INSERT OR REPLACE INTO ${KV_TABLE} (key, value) VALUES (?, ?)`, [key, encrypted], (err) => {
          if (err) {
            for (const w of pendingWaiters) w.reject(err);
            reject(err);
          } else {
            for (const w of pendingWaiters) w.resolve();
            resolve();
          }
        });
      } catch (e) {
        for (const w of pendingWaiters) w.reject(e);
        reject(e);
      }
    });
  }

  return new Promise((resolve, reject) => {
    const existing = kvWriteQueue.get(key);
    const waiters: KvWaiter[] = existing ? existing.waiters : [];
    waiters.push({ resolve, reject });
    if (existing && existing.timer) {
      clearTimeout(existing.timer);
    }

    const entry = { value, timer: undefined as NodeJS.Timeout | undefined, waiters };
    entry.timer = setTimeout(() => {
      if (kvWriteQueue.get(key) === entry) {
        kvWriteQueue.delete(key);
      }
      const finishResolve = () => {
        for (const w of entry.waiters) w.resolve();
      };
      const finishReject = (err: unknown) => {
        for (const w of entry.waiters) w.reject(err);
      };

      try {
        const currentKey = resolveMasterKey();
        if (!currentKey) {
          finishReject(new Error('Storage is locked'));
          return;
        }
        const currentNativeModule = getNativeModuleRef();
        if (currentNativeModule && currentNativeModule.rustStorageKvSet) {
          try {
            currentNativeModule.rustStorageKvSet(getAppDbPath(), key, entry.value, currentKey.toString('hex'), getVaultDir());
            finishResolve();
            return;
          } catch (rustErr) {
            console.error(`[Storage] rustStorageKvSet failed for "${key}", falling back to Node sqlite3:`, rustErr);
          }
        }
        const encrypted = resolveEncryptData(Buffer.from(entry.value, 'utf8')).toString('base64');
        getDb().run(`INSERT OR REPLACE INTO ${KV_TABLE} (key, value) VALUES (?, ?)`, [key, encrypted], (err) => {
          if (err) finishReject(err);
          else finishResolve();
        });
      } catch (e) {
        finishReject(e);
      }
    }, 150);

    kvWriteQueue.set(key, entry);
  });
}

export function deleteKvValue(key: string): Promise<void> {
  const existing = kvWriteQueue.get(key);
  if (existing && existing.timer) {
    clearTimeout(existing.timer);
  }
  kvWriteQueue.delete(key);

  const nativeModule = getNativeModuleRef();
  if (nativeModule && nativeModule.rustStorageKvRemove) {
    try {
      nativeModule.rustStorageKvRemove(getAppDbPath(), key, getVaultDir());
      return Promise.resolve();
    } catch {}
  }

  deleteVaultShadow(key);
  return new Promise((resolve, reject) => {
    getDb().run(`DELETE FROM ${KV_TABLE} WHERE key = ?`, [key], (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

export function getMessages(chatId: string, limit?: number, offset?: number): Promise<any[]> {
  let masterKey: Buffer | null = null;
  try {
    masterKey = resolveMasterKey();
  } catch (err) {
    return Promise.reject(err);
  }
  if (!masterKey) {
    return Promise.resolve([]);
  }
  const nativeModule = getNativeModuleRef();
  if (nativeModule && nativeModule.rustStorageGetMessagesObjects) {
    try {
      const items: any[] = nativeModule.rustStorageGetMessagesObjects(
        getAppDbPath(),
        chatId,
        masterKey.toString('hex'),
        limit !== undefined ? limit : null,
        offset !== undefined ? offset : null
      );
      if (Array.isArray(items)) {
        return Promise.resolve(items);
      }
    } catch {}
  }
  if (nativeModule && nativeModule.rustStorageGetMessages) {
    try {
      const jsonList: string[] = nativeModule.rustStorageGetMessages(
        getAppDbPath(),
        chatId,
        masterKey.toString('hex'),
        limit !== undefined ? limit : null,
        offset !== undefined ? offset : null
      );
      if (Array.isArray(jsonList)) {
        const items: any[] = [];
        for (const s of jsonList) {
          try {
            items.push(JSON.parse(s));
          } catch {}
        }
        return Promise.resolve(items);
      }
    } catch {}
  }

  return new Promise((resolve, reject) => {
    let sql: string;
    let params: any[];

    if (chatId.startsWith('account_2:::')) {
      sql = `SELECT id, message_data FROM ${MSG_TABLE} WHERE chat_id = ? ORDER BY created_at ASC`;
      params = [chatId];
    } else if (chatId.startsWith('account_1:::')) {
      const rawId = chatId.replace('account_1:::', '');
      sql = `SELECT id, message_data FROM ${MSG_TABLE} WHERE chat_id IN (?, ?) ORDER BY created_at ASC`;
      params = [chatId, rawId];
    } else {
      sql = `SELECT id, message_data FROM ${MSG_TABLE} WHERE chat_id IN (?, ?) ORDER BY created_at ASC`;
      params = [chatId, `account_1:::${chatId}`];
    }

    if (limit !== undefined) {
      sql += ' LIMIT ?';
      params.push(limit);
    }
    if (offset !== undefined) {
      sql += ' OFFSET ?';
      params.push(offset);
    }
    getDb().all(sql, params, (err, rows: any[]) => {
      if (err) return reject(err);
      const seenIds = new Set<string>();
      const items: any[] = [];
      for (const r of rows) {
        if (seenIds.has(r.id)) continue;
        seenIds.add(r.id);
        const dec = resolveDecryptData(Buffer.from(r.message_data, 'base64'));
        if (!dec) continue;
        try {
          items.push(JSON.parse(dec.toString('utf8')));
        } catch {}
      }
      resolve(items);
    });
  });
}

export function addMessage(chatId: string, messageId: string, messageData: any): Promise<void> {
  let masterKey: Buffer | null = null;
  try {
    masterKey = resolveMasterKey();
  } catch (err) {
    return Promise.reject(err);
  }
  if (!masterKey) {
    return Promise.reject(new Error('Storage is locked'));
  }
  const nativeModule = getNativeModuleRef();
  if (nativeModule && nativeModule.rustStorageAddMessage) {
    try {
      const json = JSON.stringify(messageData);
      const createdAt = messageData?.time || Date.now();
      nativeModule.rustStorageAddMessage(
        getAppDbPath(),
        chatId,
        messageId,
        json,
        masterKey.toString('hex'),
        createdAt
      );
      return Promise.resolve();
    } catch {}
  }

  return new Promise((resolve, reject) => {
    const json = JSON.stringify(messageData);
    const enc = resolveEncryptData(Buffer.from(json, 'utf8')).toString('base64');
    const createdAt = Date.now();
    getDb().run(
      `INSERT OR REPLACE INTO ${MSG_TABLE} (id, chat_id, message_data, created_at) VALUES (?, ?, ?, ?)`,
      [messageId, chatId, enc, createdAt],
      (err) => {
        if (err) reject(err);
        else resolve();
      }
    );
  });
}

export function addMessagesBatch(chatId: string, messages: Array<{ id: string; messageData: any }>): Promise<void> {
  if (!messages || messages.length === 0) return Promise.resolve();
  let masterKey: Buffer | null = null;
  try {
    masterKey = resolveMasterKey();
  } catch (err) {
    return Promise.reject(err);
  }
  if (!masterKey) {
    return Promise.reject(new Error('Storage is locked'));
  }
  const nativeModule = getNativeModuleRef();
  if (nativeModule && nativeModule.rustStorageAddMessagesBatch) {
    try {
      const json = JSON.stringify(messages);
      nativeModule.rustStorageAddMessagesBatch(
        getAppDbPath(),
        chatId,
        json,
        masterKey.toString('hex')
      );
      return Promise.resolve();
    } catch {}
  }

  return new Promise((resolve, reject) => {
    const db = getDb();
    db.serialize(() => {
      db.run('BEGIN TRANSACTION;');
      const stmt = db.prepare(`INSERT OR REPLACE INTO ${MSG_TABLE} (id, chat_id, message_data, created_at) VALUES (?, ?, ?, ?)`);
      for (const m of messages) {
        try {
          const json = JSON.stringify(m.messageData);
          const enc = resolveEncryptData(Buffer.from(json, 'utf8')).toString('base64');
          const createdAt = m.messageData?.time || Date.now();
          stmt.run([m.id, chatId, enc, createdAt]);
        } catch {}
      }
      stmt.finalize();
      db.run('COMMIT;', (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  });
}

export function getAllRecentMessages(scopePrefix?: string, limitPerChat: number = 30): Promise<Record<string, any[]>> {
  let masterKey: Buffer | null = null;
  try {
    masterKey = resolveMasterKey();
  } catch (err) {
    return Promise.reject(err);
  }
  if (!masterKey) {
    return Promise.resolve({});
  }
  const nativeModule = getNativeModuleRef();
  if (nativeModule && nativeModule.rustStorageGetAllRecentMessagesObjects) {
    try {
      const result = nativeModule.rustStorageGetAllRecentMessagesObjects(
        getAppDbPath(),
        scopePrefix || null,
        limitPerChat,
        masterKey.toString('hex')
      );
      if (result && typeof result === 'object') {
        return Promise.resolve(result);
      }
    } catch {}
  }
  if (nativeModule && nativeModule.rustStorageGetAllRecentMessages) {
    try {
      const jsonStr: string = nativeModule.rustStorageGetAllRecentMessages(
        getAppDbPath(),
        scopePrefix || null,
        limitPerChat,
        masterKey.toString('hex')
      );
      if (jsonStr) {
        return Promise.resolve(JSON.parse(jsonStr));
      }
    } catch {}
  }

  return new Promise((resolve) => {
    const isAccount2 = scopePrefix === 'account_2';
    const sql = isAccount2
      ? `SELECT id, chat_id, message_data, created_at FROM ${MSG_TABLE} WHERE chat_id LIKE 'account_2:::%' ORDER BY created_at ASC`
      : `SELECT id, chat_id, message_data, created_at FROM ${MSG_TABLE} WHERE chat_id LIKE 'account_1:::%' OR chat_id NOT LIKE 'account_%:::%' ORDER BY created_at ASC`;

    getDb().all(sql, [], (err, rows: any[]) => {
      if (err || !rows) {
        resolve({});
        return;
      }
      const result: Record<string, any[]> = {};
      const seenIds = new Set<string>();
      for (const r of rows) {
        if (seenIds.has(r.id)) continue;
        seenIds.add(r.id);
        const dec = resolveDecryptData(Buffer.from(r.message_data, 'base64'));
        if (!dec) continue;
        try {
          const parsed = JSON.parse(dec.toString('utf8'));
          let rawChatId = r.chat_id;
          if (rawChatId.startsWith('account_1:::') || rawChatId.startsWith('account_2:::')) {
            rawChatId = rawChatId.replace(/^account_\d+:::/, '');
          }
          if (!result[rawChatId]) result[rawChatId] = [];
          result[rawChatId].push(parsed);
        } catch {}
      }
      for (const chatId of Object.keys(result)) {
        if (result[chatId].length > limitPerChat) {
          result[chatId] = result[chatId].slice(-limitPerChat);
        }
      }
      resolve(result);
    });
  });
}

export function deleteMessagesByChat(chatId: string): Promise<void> {
  const nativeModule = getNativeModuleRef();
  if (nativeModule && nativeModule.rustStorageDeleteMessages) {
    try {
      nativeModule.rustStorageDeleteMessages(getAppDbPath(), chatId);
      return Promise.resolve();
    } catch {}
  }

  return new Promise((resolve, reject) => {
    let sql: string;
    let params: any[];

    if (chatId.startsWith('account_2:::')) {
      sql = `DELETE FROM ${MSG_TABLE} WHERE chat_id = ?`;
      params = [chatId];
    } else if (chatId.startsWith('account_1:::')) {
      const rawId = chatId.replace('account_1:::', '');
      sql = `DELETE FROM ${MSG_TABLE} WHERE chat_id IN (?, ?)`;
      params = [chatId, rawId];
    } else {
      sql = `DELETE FROM ${MSG_TABLE} WHERE chat_id IN (?, ?)`;
      params = [chatId, `account_1:::${chatId}`];
    }

    getDb().run(sql, params, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

export function deleteMessageById(id: string): Promise<void> {
  const nativeModule = getNativeModuleRef();
  if (nativeModule && nativeModule.rustStorageDeleteMessage) {
    try {
      nativeModule.rustStorageDeleteMessage(getAppDbPath(), id);
      return Promise.resolve();
    } catch {}
  }

  return new Promise((resolve, reject) => {
    let sql: string;
    let params: any[];

    if (id.startsWith('account_2:::')) {
      sql = `DELETE FROM ${MSG_TABLE} WHERE id = ?`;
      params = [id];
    } else if (id.startsWith('account_1:::')) {
      const rawId = id.replace('account_1:::', '');
      sql = `DELETE FROM ${MSG_TABLE} WHERE id IN (?, ?)`;
      params = [id, rawId];
    } else {
      sql = `DELETE FROM ${MSG_TABLE} WHERE id IN (?, ?)`;
      params = [id, `account_1:::${id}`];
    }

    getDb().run(sql, params, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

export function deleteMessagesByIds(ids: string[]): Promise<void> {
  const cleanIds = Array.isArray(ids) ? Array.from(new Set(ids.filter((x) => typeof x === 'string' && x.length > 0))) : [];
  if (cleanIds.length === 0) return Promise.resolve();

  const expandedIds: string[] = [];
  for (const id of cleanIds) {
    expandedIds.push(id);
    if (id.startsWith('account_1:::')) {
      expandedIds.push(id.replace('account_1:::', ''));
    } else if (!id.startsWith('account_2:::')) {
      expandedIds.push(`account_1:::${id}`);
    }
  }
  const uniqueExpanded = Array.from(new Set(expandedIds));

  const nativeModule = getNativeModuleRef();
  if (nativeModule && nativeModule.rustStorageDeleteMessage) {
    let allNativeOk = true;
    for (const id of cleanIds) {
      try {
        nativeModule.rustStorageDeleteMessage(getAppDbPath(), id);
      } catch {
        allNativeOk = false;
        break;
      }
    }
    if (allNativeOk) return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const db = getDb();
    const CHUNK = 400;
    db.serialize(() => {
      db.run('BEGIN TRANSACTION');
      for (let i = 0; i < uniqueExpanded.length; i += CHUNK) {
        const chunk = uniqueExpanded.slice(i, i + CHUNK);
        const placeholders = chunk.map(() => '?').join(',');
        db.run(`DELETE FROM ${MSG_TABLE} WHERE id IN (${placeholders})`, chunk);
      }
      db.run('COMMIT', (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  });
}

async function migrateFromLocalStorage(): Promise<void> {
}

function safeLogSlice(value: string, maxLength: number): string {
  if (!value || value.length <= maxLength) return value;
  let end = maxLength;
  const lastCode = value.charCodeAt(end - 1);
  if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
    end -= 1;
  }
  return value.slice(0, end);
}

export async function migrateChatMessages(fromChatId: string, toChatId: string): Promise<void> {
  if (!fromChatId || !toChatId || fromChatId === toChatId) return;
  const normalizeAccount1 = (id: string) =>
    id.startsWith('account_1:::') ? id.slice('account_1:::'.length) : id;
  if (normalizeAccount1(fromChatId) === normalizeAccount1(toChatId)) return;
  let masterKey: Buffer | null = null;
  try {
    masterKey = resolveMasterKey();
  } catch {
    return;
  }
  if (!masterKey) return;

  const fromMsgs = await getMessages(fromChatId);
  if (fromMsgs.length > 0) {
    const toMsgs = await getMessages(toChatId);
    const existingIds = new Set(toMsgs.map((m) => m?.id).filter(Boolean));
    const scopeMatch = toChatId.match(/^(account_\d+:::)/);
    const scopePrefix = scopeMatch ? scopeMatch[1] : '';
    const batch: Array<{ id: string; messageData: any }> = [];

    for (const msg of fromMsgs) {
      const msgId = msg?.id;
      if (!msgId || existingIds.has(msgId)) continue;
      existingIds.add(msgId);
      const idStr = String(msgId);
      const scopedId =
        idStr.startsWith('account_1:::') || idStr.startsWith('account_2:::')
          ? idStr
          : `${scopePrefix}${idStr}`;
      batch.push({ id: scopedId, messageData: msg });
    }

    if (batch.length > 0) {
      await addMessagesBatch(toChatId, batch);
    }
  }

  await deleteMessagesByChat(fromChatId);
}

export function appendDebugLog(msg: string) {
  try {
    const logPath = path.join(app.getPath('userData'), 'orbita_debug.log');
    fs.appendFileSync(logPath, `[${new Date().toISOString()}] ${msg}\n`);
  } catch {}
  console.log(msg);
}

function autoSanitizeKvPayload(key: string, val: string | null): string | null {
  if (!val || val.length < 1024 * 1024 || !key.includes('orbita-chat-storage')) {
    return val;
  }
  try {
    const data = JSON.parse(val);
    const target = data.state || data;
    if (target && target.messagesByChatId) {
      let modified = false;
      for (const cId of Object.keys(target.messagesByChatId)) {
        const msgs = target.messagesByChatId[cId];
        if (Array.isArray(msgs)) {
          for (const m of msgs) {
            if (m.preview && m.preview.startsWith('data:') && m.preview.length > 2048) {
              m.preview = m.blurPreview || null;
              modified = true;
            }
            if (m.thumbnail && m.thumbnail.startsWith('data:') && m.thumbnail.length > 2048) {
              m.thumbnail = m.blurPreview || undefined;
              modified = true;
            }
            if (m.mediaUrl && m.mediaUrl.startsWith('data:') && m.mediaUrl.length > 2048) {
              m.mediaUrl = '';
              modified = true;
            }
          }
        }
      }
      if (modified) {
        const cleaned = JSON.stringify(data);
        appendDebugLog(`[Storage AutoSanitize] Cleaned key "${key}" from ${val.length} to ${cleaned.length}`);
        setKvValue(key, cleaned).catch(() => {});
        return cleaned;
      }
    }
  } catch {}
  return val;
}

export function registerStorageIpcHandlers(deps?: StorageIpcDeps): void {
  if (deps) {
    configureStorageIpc(deps);
  }
  ipcMain.handle('storage:is-locked', async () => isPinLocked());
  ipcMain.handle('storage:is-pin-set', async () => isPinSet());
  ipcMain.handle('storage:unlock', async (_event, pin: string) => unlockWithPin(pin));
  ipcMain.handle('storage:set-pin', async (_event, pin: string) => setupPin(pin));
  ipcMain.handle('storage:remove-pin', async () => removePin());
  ipcMain.handle('storage:get', async (_event, key: string) => {
    try {
      let val = await getKvValue(key);
      val = autoSanitizeKvPayload(key, val);
      appendDebugLog(`[Storage IPC] GET "${key}" -> ${val ? `len ${val.length}` : 'null'}`);
      return val;
    } catch (err: any) {
      appendDebugLog(`[Storage IPC] GET "${key}" ERROR: ${err?.message || String(err)}`);
      throw err;
    }
  });
  ipcMain.handle('storage:set', async (_event, key: string, value: string) => {
    const safeValue = autoSanitizeKvPayload(key, value) || value;
    appendDebugLog(`[Storage IPC] SET "${key}" -> len ${safeValue ? safeValue.length : 0} preview: ${safeValue ? safeLogSlice(safeValue, 120) : ''}`);
    await setKvValue(key, safeValue);
    return { ok: true };
  });
  ipcMain.handle('storage:remove', async (_event, key: string) => {
    appendDebugLog(`[Storage IPC] REMOVE "${key}"`);
    await deleteKvValue(key);
  });
  ipcMain.handle('storage:migrate', async () => {
    await migrateFromLocalStorage();
    return { success: true };
  });
  ipcMain.handle('storage:get-messages', async (_event, chatId: string, limit?: number, offset?: number) =>
    await getMessages(chatId, limit, offset)
  );
  ipcMain.handle('storage:get-all-recent-messages', async (_event, scopePrefix?: string, limitPerChat?: number) =>
    await getAllRecentMessages(scopePrefix, limitPerChat)
  );
  ipcMain.handle('storage:add-message', async (_event, chatId: string, messageId: string, messageData: any) => {
    await addMessage(chatId, messageId, messageData);
  });
  ipcMain.handle('storage:add-messages-batch', async (_event, chatId: string, messages: Array<{ id: string; messageData: any }>) => {
    await addMessagesBatch(chatId, messages);
  });
  ipcMain.handle('storage:delete-messages', async (_event, chatId: string) => {
    await deleteMessagesByChat(chatId);
  });
  ipcMain.handle('storage:delete-message', async (_event, messageId: string) => {
    await deleteMessageById(messageId);
  });
  ipcMain.handle('storage:delete-messages-by-ids', async (_event, messageIds: string[]) => {
    await deleteMessagesByIds(messageIds);
  });
  ipcMain.handle('storage:migrate-chat', async (_event, fromChatId: string, toChatId: string) => {
    await migrateChatMessages(fromChatId, toChatId);
  });
  ipcMain.handle('storage:search-messages', async (_event, query: string, limit?: number) => {
    const nativeModule = getNativeModuleRef();
    if (nativeModule && typeof nativeModule.rustSearchMessages === 'function') {
      try {
        const res = nativeModule.rustSearchMessages(getAppDbPath(), query, limit);
        return JSON.parse(res);
      } catch (e) {
        return [];
      }
    }
    return [];
  });
  ipcMain.handle('storage:search-messages-in-chat', async (_event, chatId: string, query: string, limit?: number) => {
    const nativeModule = getNativeModuleRef();
    if (nativeModule && typeof nativeModule.rustSearchMessagesInChat === 'function') {
      try {
        const res = nativeModule.rustSearchMessagesInChat(getAppDbPath(), chatId, query, limit);
        return JSON.parse(res);
      } catch (e) {
        return [];
      }
    }
    return [];
  });
  ipcMain.handle('storage:sync-fts', async () => {
    try {
      const masterKey = resolveMasterKey();
      const nativeModule = getNativeModuleRef();
      if (!masterKey || !nativeModule || typeof nativeModule.rustSearchSyncFts !== 'function') return 0;
      return nativeModule.rustSearchSyncFts(getAppDbPath(), masterKey.toString('hex'));
    } catch (e) {
      return 0;
    }
  });
  ipcMain.handle('storage:search-bm25-in-memory', async (_event, docsJson: string, query: string, limit?: number) => {
    const nativeModule = getNativeModuleRef();
    if (nativeModule && typeof nativeModule.rustSearchBm25InMemory === 'function') {
      try {
        const res = nativeModule.rustSearchBm25InMemory(docsJson, query, limit);
        return JSON.parse(res);
      } catch (e) {
        return [];
      }
    }
    return [];
  });
}
