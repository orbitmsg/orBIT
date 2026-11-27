import { generateKeyPair as x25519GenKeyPair } from '@stablelib/x25519';
import { generateSigningKeyPair, signData } from './signature';
import { supabaseService } from '../services/supabaseService';
import { useAuthStore } from '../store/useAuthStore';
import { encode as hexEncode } from '@stablelib/hex';
import { nanoid } from 'nanoid';

const inFlightIdentityInit = new Map<string, Promise<void>>();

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

      const oneTimePreKeys = [];
      const oneTimePreKeysForUpload = [];

      for (let i = 0; i < 20; i++) {
        const otpkRaw = x25519GenKeyPair();
        const otpk = {
          id: nanoid(),
          keyId: i + 1,
          publicKey: hexEncode(otpkRaw.publicKey),
          privateKey: hexEncode(otpkRaw.secretKey),
        };
        oneTimePreKeys.push(otpk);
        oneTimePreKeysForUpload.push({
          keyId: otpk.keyId,
          publicKey: otpk.publicKey,
        });
      }

      latestStore.setIdentityKeys({
        identityKeyPair,
        identitySigningKeyPair,
        signedPreKeyPair,
        oneTimePreKeys,
      });

      await supabaseService.uploadPublicKeys(
        userCode,
        identityKeyPair.publicKey,
        signedPreKeyPair.publicKey,
        preKeySignature,
        oneTimePreKeysForUpload,
        identitySigningKeyPair.publicKey
      );
    } catch (err) {
      console.error('[IdentityKeys] Failed to initialize keys:', err);
    } finally {
      inFlightIdentityInit.delete(userCode);
    }
  })();

  inFlightIdentityInit.set(userCode, task);
  return task;
}
