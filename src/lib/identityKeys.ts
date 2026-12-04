import { generateKeyPair as x25519GenKeyPair } from '@stablelib/x25519';
import { generateSigningKeyPair, signData } from './signature';
import { aivenRelayService } from '../services/aivenRelayService';
import { useAuthStore } from '../store/useAuthStore';
import { encode as hexEncode } from '@stablelib/hex';
import { nanoid } from 'nanoid';

const inFlightIdentityInit = new Map<string, Promise<void>>();
const checkedReplenishSession = new Set<string>();

function createOneTimePreKeyBatch(count: number, startKeyId: number) {
  const fullKeys = [];
  const publicKeys = [];
  for (let i = 0; i < count; i++) {
    const otpkRaw = x25519GenKeyPair();
    const keyId = startKeyId + i;
    const publicKey = hexEncode(otpkRaw.publicKey);
    fullKeys.push({
      id: nanoid(),
      keyId,
      publicKey,
      privateKey: hexEncode(otpkRaw.secretKey),
    });
    publicKeys.push({ keyId, publicKey });
  }
  return { fullKeys, publicKeys };
}

export async function replenishOneTimePreKeysIfNeeded(userCode: string, force = false): Promise<void> {
  if (!userCode) return;
  if (!force && checkedReplenishSession.has(userCode)) return;
  checkedReplenishSession.add(userCode);

  const store = useAuthStore.getState();
  if (!store.identityKeyPair || !store.signedPreKeyPair || !store.identitySigningKeyPair) return;

  try {
    const count = await aivenRelayService.getOneTimePreKeyCount(userCode);
    if (count !== null && count > 1) return;

    const existing = Array.isArray(store.oneTimePreKeys) ? store.oneTimePreKeys : [];
    const maxKeyId = existing.reduce((max, k) => Math.max(max, Number(k.keyId) || 0), 0);
    const { fullKeys, publicKeys } = createOneTimePreKeyBatch(5, maxKeyId + 1);

    let ok = false;
    if (count === null || count === 0) {
      const preKeySignature = await signData(
        store.identitySigningKeyPair.privateKey,
        store.identityKeyPair.publicKey + store.signedPreKeyPair.publicKey
      );
      await aivenRelayService.uploadPublicKeys(
        userCode,
        store.identityKeyPair.publicKey,
        store.signedPreKeyPair.publicKey,
        preKeySignature,
        publicKeys,
        store.identitySigningKeyPair.publicKey
      );
      ok = true;
    } else {
      ok = await aivenRelayService.replenishOneTimePreKeys(userCode, publicKeys);
    }

    if (ok) {
      useAuthStore.getState().setIdentityKeys({
        identityKeyPair: store.identityKeyPair,
        signedPreKeyPair: store.signedPreKeyPair,
        identitySigningKeyPair: store.identitySigningKeyPair,
        oneTimePreKeys: [...existing.slice(-30), ...fullKeys],
      });
    }
  } catch {}
}

export async function initializeIdentityKeys(userCode: string) {
  const store = useAuthStore.getState();

  if (store.identityKeyPair && store.signedPreKeyPair && store.identitySigningKeyPair) {
    return;
  }

  const existingTask = inFlightIdentityInit.get(userCode);
  if (existingTask) {
    return existingTask;
  }

  const task = (async () => {
    try {
      const latestStore = useAuthStore.getState();
      if (latestStore.identityKeyPair && latestStore.signedPreKeyPair && latestStore.identitySigningKeyPair) {
        return;
      }

      const ikRaw = x25519GenKeyPair();
      const identityKeyPair = {
        publicKey: hexEncode(ikRaw.publicKey),
        privateKey: hexEncode(ikRaw.secretKey),
      };

      const identitySigningKeyPair = await generateSigningKeyPair();

      const spkRaw = x25519GenKeyPair();
      const signedPreKeyPair = {
        publicKey: hexEncode(spkRaw.publicKey),
        privateKey: hexEncode(spkRaw.secretKey),
      };

      const preKeySignature = await signData(
        identitySigningKeyPair.privateKey,
        identityKeyPair.publicKey + signedPreKeyPair.publicKey
      );

      const { fullKeys: oneTimePreKeys, publicKeys: oneTimePreKeysForUpload } = createOneTimePreKeyBatch(5, 1);

      latestStore.setIdentityKeys({
        identityKeyPair,
        identitySigningKeyPair,
        signedPreKeyPair,
        oneTimePreKeys,
      });

      await aivenRelayService.uploadPublicKeys(
        userCode,
        identityKeyPair.publicKey,
        signedPreKeyPair.publicKey,
        preKeySignature,
        oneTimePreKeysForUpload,
        identitySigningKeyPair.publicKey
      );
      checkedReplenishSession.add(userCode);
    } catch (err) {
      console.error('[IdentityKeys] Failed to initialize keys:', err);
    } finally {
      inFlightIdentityInit.delete(userCode);
    }
  })();

  inFlightIdentityInit.set(userCode, task);
  return task;
}
