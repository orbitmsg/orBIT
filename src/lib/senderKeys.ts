import { HMAC } from '@stablelib/hmac';
import { SHA256 } from '@stablelib/sha256';
import { randomBytes } from '@stablelib/random';
import { generateKeyPair as x25519GenKeyPair, sharedKey as x25519SharedKey } from '@stablelib/x25519';
import { ed25519 } from '@noble/curves/ed25519.js';
import {
  aesGcmEncrypt,
  aesGcmDecrypt,
  hkdfSha256,
} from './crypto';
import { sqliteStorage } from '../services/sqliteStorage';

function hexEncode(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexDecode(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export interface SenderKeyState {
  keyId: number;
  iteration: number;
  chainKey: string;
  sigPub: string;
  sigPriv?: string;
  messageKeys: Record<string, string>;
}

export interface SenderKeyRecord {
  groupId: string;
  senderId: string;
  currentKeyId: number;
  states: SenderKeyState[];
}

export interface SenderKeyDistributionPayload {
  v: 'skd1';
  groupId: string;
  senderId: string;
  keyId: number;
  iteration: number;
  chainKey: string;
  sigPub: string;
}

export interface SenderKeyPacket {
  v: 'sk1';
  keyId: number;
  iter: number;
  nonce: string;
  ct: string;
  tag: string;
  sig: string;
  sigPub: string;
}

export interface SealedDistributionEnvelope {
  v: 'sk_seal_v1';
  groupId: string;
  senderId: string;
  keyId: number;
  ephemPub: string;
  nonce: string;
  ct: string;
  tag: string;
}

const CONST_MSG_KEY = new Uint8Array([0x01]);
const CONST_CHAIN_STEP = new Uint8Array([0x02]);
const HKDF_INFO_MSG = new TextEncoder().encode('OrbitaSignalSenderKeyMsgV1');
const HKDF_INFO_SEAL = new TextEncoder().encode('OrbitaSenderKeyDistSealV1');
const MAX_FUTURE_SKIP = 2000;
const MAX_STORED_MESSAGE_KEYS = 500;
const MAX_STATES_PER_RECORD = 8;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function computeChainStep(chainKeyBytes: Uint8Array): { messageKeySeed: Uint8Array; nextChainKey: Uint8Array } {
  const hmacMsg = new HMAC(SHA256, chainKeyBytes);
  hmacMsg.update(CONST_MSG_KEY);
  const messageKeySeed = hmacMsg.digest();

  const hmacNext = new HMAC(SHA256, chainKeyBytes);
  hmacNext.update(CONST_CHAIN_STEP);
  const nextChainKey = hmacNext.digest();

  return { messageKeySeed, nextChainKey };
}

function deriveAesKey(seed: Uint8Array, groupId: string, senderId: string, keyId: number, iter: number): Uint8Array {
  const salt = textEncoder.encode(`${groupId}|${senderId}|${keyId}|${iter}`);
  return hkdfSha256(seed, salt, HKDF_INFO_MSG, 32);
}

function buildPacketAad(groupId: string, senderId: string, keyId: number, iter: number): Uint8Array {
  return textEncoder.encode(`orbita-sk1:${groupId}:${senderId}:${keyId}:${iter}`);
}

function buildSignaturePayload(
  groupId: string,
  senderId: string,
  keyId: number,
  iter: number,
  nonceHex: string,
  ctHex: string,
  tagHex: string
): Uint8Array {
  return textEncoder.encode(`${groupId}|${senderId}|${keyId}|${iter}|${nonceHex}|${ctHex}|${tagHex}`);
}

function pruneMessageKeys(map: Record<string, string>): void {
  const keys = Object.keys(map);
  if (keys.length <= MAX_STORED_MESSAGE_KEYS) return;
  const sorted = keys.map((k) => Number(k)).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  const removeCount = sorted.length - MAX_STORED_MESSAGE_KEYS;
  for (let i = 0; i < removeCount; i++) {
    delete map[String(sorted[i])];
  }
}

function generateKeyId(): number {
  const bytes = randomBytes(4);
  const raw = ((bytes[0] & 0x7f) << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3];
  return raw === 0 ? 1 : raw;
}

class SignalSenderKeyManager {
  private ownerKey = '';
  private records: Map<string, SenderKeyRecord> = new Map();
  private loaded = false;
  private lockChain: Promise<void> = Promise.resolve();

  private runLocked<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.lockChain.catch(() => {}).then(fn);
    this.lockChain = next.then(() => {}, () => {});
    return next;
  }

  private getStorageKey(ownerId: string): string {
    return `orbita_signal_sender_keys_v1:${ownerId || 'default'}`;
  }

  private recordMapKey(groupId: string, senderId: string): string {
    return `${groupId}::${senderId}`;
  }

  async init(ownerId: string): Promise<void> {
    const cleanOwner = String(ownerId || '').trim() || 'default';
    if (this.loaded && this.ownerKey === cleanOwner) return;
    await this.runLocked(async () => {
      if (this.loaded && this.ownerKey === cleanOwner) return;
      this.ownerKey = cleanOwner;
      this.records.clear();
      const saved = await sqliteStorage.getJson<Record<string, SenderKeyRecord>>(this.getStorageKey(cleanOwner), {});
      if (saved && typeof saved === 'object') {
        for (const [k, rec] of Object.entries(saved)) {
          if (rec && rec.groupId && rec.senderId && Array.isArray(rec.states)) {
            this.records.set(k, rec);
          }
        }
      }
      this.loaded = true;
    });
  }

  private async persist(): Promise<void> {
    if (!this.ownerKey) return;
    const obj: Record<string, SenderKeyRecord> = {};
    for (const [k, v] of this.records.entries()) {
      obj[k] = v;
    }
    await sqliteStorage.setJson(this.getStorageKey(this.ownerKey), obj);
  }

  async getOrCreateOwnSenderKey(
    groupId: string,
    mySenderId: string,
    forceRotate = false
  ): Promise<SenderKeyDistributionPayload> {
    await this.init(mySenderId);
    return this.runLocked(async () => {
      const mk = this.recordMapKey(groupId, mySenderId);
      let record = this.records.get(mk);

      if (!forceRotate && record && record.states.length > 0) {
        const current = record.states.find((s) => s.keyId === record!.currentKeyId) || record.states[record.states.length - 1];
        if (current && current.sigPriv) {
          return {
            v: 'skd1',
            groupId,
            senderId: mySenderId,
            keyId: current.keyId,
            iteration: current.iteration,
            chainKey: current.chainKey,
            sigPub: current.sigPub,
          };
        }
      }

      const keyId = generateKeyId();
      const chainKeyBytes = randomBytes(32);
      const sigPrivBytes = ed25519.utils.randomSecretKey();
      const sigPubBytes = ed25519.getPublicKey(sigPrivBytes);

      const newState: SenderKeyState = {
        keyId,
        iteration: 0,
        chainKey: hexEncode(chainKeyBytes),
        sigPub: hexEncode(sigPubBytes),
        sigPriv: hexEncode(sigPrivBytes),
        messageKeys: {},
      };

      if (!record) {
        record = {
          groupId,
          senderId: mySenderId,
          currentKeyId: keyId,
          states: [newState],
        };
      } else {
        record.currentKeyId = keyId;
        record.states.push(newState);
        if (record.states.length > MAX_STATES_PER_RECORD) {
          record.states = record.states.slice(-MAX_STATES_PER_RECORD);
        }
      }

      this.records.set(mk, record);
      await this.persist();

      return {
        v: 'skd1',
        groupId,
        senderId: mySenderId,
        keyId: newState.keyId,
        iteration: newState.iteration,
        chainKey: newState.chainKey,
        sigPub: newState.sigPub,
      };
    });
  }

  async processDistributionMessage(payload: SenderKeyDistributionPayload, myOwnerId: string): Promise<void> {
    if (!payload || payload.v !== 'skd1' || !payload.groupId || !payload.senderId || !payload.chainKey || !payload.sigPub) {
      return;
    }
    await this.init(myOwnerId);
    await this.runLocked(async () => {
      const mk = this.recordMapKey(payload.groupId, payload.senderId);
      let record = this.records.get(mk);
      if (!record) {
        record = {
          groupId: payload.groupId,
          senderId: payload.senderId,
          currentKeyId: payload.keyId,
          states: [],
        };
      }

      const existingIdx = record.states.findIndex((s) => s.keyId === payload.keyId);
      if (existingIdx !== -1) {
        const existing = record.states[existingIdx];
        if (payload.iteration > existing.iteration) {
          existing.iteration = payload.iteration;
          existing.chainKey = payload.chainKey;
          existing.sigPub = payload.sigPub;
        }
      } else {
        record.states.push({
          keyId: payload.keyId,
          iteration: payload.iteration,
          chainKey: payload.chainKey,
          sigPub: payload.sigPub,
          messageKeys: {},
        });
        record.currentKeyId = payload.keyId;
        if (record.states.length > MAX_STATES_PER_RECORD) {
          record.states = record.states.slice(-MAX_STATES_PER_RECORD);
        }
      }

      this.records.set(mk, record);
      await this.persist();
    });
  }

  async hasSenderKey(groupId: string, senderId: string, keyId?: number, myOwnerId?: string): Promise<boolean> {
    await this.init(myOwnerId || senderId);
    const rec = this.records.get(this.recordMapKey(groupId, senderId));
    if (!rec || rec.states.length === 0) return false;
    if (keyId === undefined) return true;
    return rec.states.some((s) => s.keyId === keyId);
  }

  async encryptMessage(
    groupId: string,
    mySenderId: string,
    plaintext: string
  ): Promise<{ ciphertext: string; keyId: number; iteration: number }> {
    await this.getOrCreateOwnSenderKey(groupId, mySenderId, false);
    return this.runLocked(async () => {
      const mk = this.recordMapKey(groupId, mySenderId);
      const record = this.records.get(mk);
      const state = record?.states.find((s) => s.keyId === record.currentKeyId);
      if (!record || !state || !state.sigPriv) {
        throw new Error('Sender key state missing');
      }

      const iteration = state.iteration;
      const chainBytes = hexDecode(state.chainKey);
      const { messageKeySeed, nextChainKey } = computeChainStep(chainBytes);
      const msgKey = deriveAesKey(messageKeySeed, groupId, mySenderId, state.keyId, iteration);
      const aad = buildPacketAad(groupId, mySenderId, state.keyId, iteration);

      const { ciphertext, nonce, tag } = await aesGcmEncrypt(msgKey, textEncoder.encode(plaintext), undefined, aad);
      msgKey.fill(0);
      messageKeySeed.fill(0);

      const nonceHex = hexEncode(nonce);
      const ctHex = hexEncode(ciphertext);
      const tagHex = hexEncode(tag);
      const sigPayload = buildSignaturePayload(groupId, mySenderId, state.keyId, iteration, nonceHex, ctHex, tagHex);
      const sigBytes = ed25519.sign(sigPayload, hexDecode(state.sigPriv));

      state.chainKey = hexEncode(nextChainKey);
      state.iteration = iteration + 1;
      await this.persist();

      const packet: SenderKeyPacket = {
        v: 'sk1',
        keyId: state.keyId,
        iter: iteration,
        nonce: nonceHex,
        ct: ctHex,
        tag: tagHex,
        sig: hexEncode(sigBytes),
        sigPub: state.sigPub,
      };

      return {
        ciphertext: JSON.stringify(packet),
        keyId: state.keyId,
        iteration,
      };
    });
  }

  async decryptMessage(
    groupId: string,
    senderId: string,
    packetStr: string,
    myOwnerId: string
  ): Promise<string | null> {
    await this.init(myOwnerId);
    return this.runLocked(async () => {
      let packet: SenderKeyPacket;
      try {
        packet = JSON.parse(packetStr);
      } catch {
        return null;
      }
      if (!packet || packet.v !== 'sk1') return null;
      if (
        !Number.isInteger(packet.keyId) ||
        !Number.isInteger(packet.iter) ||
        packet.iter < 0 ||
        !packet.nonce ||
        !packet.ct ||
        !packet.tag ||
        !packet.sig
      ) {
        return null;
      }

      const mk = this.recordMapKey(groupId, senderId);
      const record = this.records.get(mk);
      if (!record) return null;

      const state = record.states.find((s) => s.keyId === packet.keyId);
      if (!state || !state.sigPub) return null;
      if (packet.sigPub && packet.sigPub !== state.sigPub) return null;

      const sigPubHex = state.sigPub;

      const sigPayload = buildSignaturePayload(
        groupId,
        senderId,
        packet.keyId,
        packet.iter,
        packet.nonce,
        packet.ct,
        packet.tag
      );
      let sigValid = false;
      try {
        sigValid = ed25519.verify(hexDecode(packet.sig), sigPayload, hexDecode(sigPubHex));
      } catch {
        sigValid = false;
      }
      if (!sigValid) return null;

      let msgKeyBytes: Uint8Array | null = null;
      let nextChainHex: string | null = null;
      let nextIteration: number | null = null;
      const pendingMessageKeys: Record<string, string> = {};
      const cachedHex = state.messageKeys[String(packet.iter)];

      if (cachedHex) {
        msgKeyBytes = hexDecode(cachedHex);
      } else {
        if (packet.iter < state.iteration) {
          return null;
        }
        const delta = packet.iter - state.iteration;
        if (delta > MAX_FUTURE_SKIP) {
          return null;
        }

        let currentChain = hexDecode(state.chainKey);
        let currentIter = state.iteration;

        while (currentIter < packet.iter) {
          const step = computeChainStep(currentChain);
          const skippedMsgKey = deriveAesKey(step.messageKeySeed, groupId, senderId, state.keyId, currentIter);
          pendingMessageKeys[String(currentIter)] = hexEncode(skippedMsgKey);
          skippedMsgKey.fill(0);
          step.messageKeySeed.fill(0);
          currentChain = step.nextChainKey;
          currentIter += 1;
        }

        const targetStep = computeChainStep(currentChain);
        msgKeyBytes = deriveAesKey(targetStep.messageKeySeed, groupId, senderId, state.keyId, packet.iter);
        pendingMessageKeys[String(packet.iter)] = hexEncode(msgKeyBytes);
        targetStep.messageKeySeed.fill(0);
        nextChainHex = hexEncode(targetStep.nextChainKey);
        nextIteration = packet.iter + 1;
      }

      if (!msgKeyBytes) {
        return null;
      }

      const aad = buildPacketAad(groupId, senderId, packet.keyId, packet.iter);
      const plainBytes = await aesGcmDecrypt(
        msgKeyBytes,
        hexDecode(packet.ct),
        hexDecode(packet.nonce),
        hexDecode(packet.tag),
        aad
      );
      msgKeyBytes.fill(0);
      if (!plainBytes) return null;

      if (nextChainHex !== null && nextIteration !== null) {
        for (const [k, v] of Object.entries(pendingMessageKeys)) {
          state.messageKeys[k] = v;
        }
        state.chainKey = nextChainHex;
        state.iteration = nextIteration;
        pruneMessageKeys(state.messageKeys);
        await this.persist();
      }
      return textDecoder.decode(plainBytes);
    });
  }

  async sealDistributionForRecipient(
    payload: SenderKeyDistributionPayload,
    recipientX25519PubHex: string
  ): Promise<string> {
    const eph = x25519GenKeyPair();
    const shared = x25519SharedKey(eph.secretKey, hexDecode(recipientX25519PubHex));
    const salt = textEncoder.encode(`${payload.groupId}|${payload.senderId}|${payload.keyId}`);
    const aesKey = hkdfSha256(shared, salt, HKDF_INFO_SEAL, 32);
    shared.fill(0);
    eph.secretKey.fill(0);

    const aad = textEncoder.encode(`orbita-seal:${payload.groupId}:${payload.senderId}:${payload.keyId}`);
    const { ciphertext, nonce, tag } = await aesGcmEncrypt(
      aesKey,
      textEncoder.encode(JSON.stringify(payload)),
      undefined,
      aad
    );
    aesKey.fill(0);

    const envelope: SealedDistributionEnvelope = {
      v: 'sk_seal_v1',
      groupId: payload.groupId,
      senderId: payload.senderId,
      keyId: payload.keyId,
      ephemPub: hexEncode(eph.publicKey),
      nonce: hexEncode(nonce),
      ct: hexEncode(ciphertext),
      tag: hexEncode(tag),
    };
    return JSON.stringify(envelope);
  }

  async openSealedDistribution(
    envelopeStr: string,
    myX25519PrivHex: string
  ): Promise<SenderKeyDistributionPayload | null> {
    try {
      const env = JSON.parse(envelopeStr) as SealedDistributionEnvelope;
      if (!env || env.v !== 'sk_seal_v1' || !env.ephemPub || !env.ct) return null;

      const shared = x25519SharedKey(hexDecode(myX25519PrivHex), hexDecode(env.ephemPub));
      const salt = textEncoder.encode(`${env.groupId}|${env.senderId}|${env.keyId}`);
      const aesKey = hkdfSha256(shared, salt, HKDF_INFO_SEAL, 32);
      shared.fill(0);

      const aad = textEncoder.encode(`orbita-seal:${env.groupId}:${env.senderId}:${env.keyId}`);
      const plainBytes = await aesGcmDecrypt(
        aesKey,
        hexDecode(env.ct),
        hexDecode(env.nonce),
        hexDecode(env.tag),
        aad
      );
      aesKey.fill(0);
      if (!plainBytes) return null;

      const payload = JSON.parse(textDecoder.decode(plainBytes)) as SenderKeyDistributionPayload;
      if (!payload || payload.v !== 'skd1' || payload.groupId !== env.groupId) return null;
      return payload;
    } catch {
      return null;
    }
  }

  async clearGroup(groupId: string, myOwnerId: string): Promise<void> {
    await this.init(myOwnerId);
    await this.runLocked(async () => {
      const prefix = `${groupId}::`;
      let changed = false;
      for (const k of Array.from(this.records.keys())) {
        if (k.startsWith(prefix)) {
          this.records.delete(k);
          changed = true;
        }
      }
      if (changed) {
        await this.persist();
      }
    });
  }
}

export const signalSenderKeyManager = new SignalSenderKeyManager();
