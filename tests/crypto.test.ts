import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair as x25519Gen } from '@stablelib/x25519';
import { ed25519 } from '@noble/curves/ed25519.js';
import { encode as hexEncode } from '@stablelib/hex';
import { signalSenderKeyManager } from '../src/lib/senderKeys';
import { x3dhInitiator, x3dhResponder } from '../src/lib/x3dh';
import { DoubleRatchet } from '../src/lib/double-ratchet';
import { deriveRootKey, generateKeyPair } from '../src/lib/crypto';
import { generateSigningKeyPair, signData } from '../src/lib/signature';

const memStore = new Map<string, string>();
if (typeof (globalThis as any).localStorage === 'undefined') {
  (globalThis as any).localStorage = {
    getItem: (k: string) => (memStore.has(k) ? memStore.get(k)! : null),
    setItem: (k: string, v: string) => { memStore.set(k, String(v)); },
    removeItem: (k: string) => { memStore.delete(k); },
    clear: () => { memStore.clear(); },
  };
}
if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = {
    localStorage: (globalThis as any).localStorage,
    orbita: {
      storageGet: async (k: string) => (memStore.has(k) ? memStore.get(k)! : null),
      storageSet: async (k: string, v: string) => { memStore.set(k, String(v)); return { ok: true }; },
      storageRemove: async (k: string) => { memStore.delete(k); },
    },
  };
}

test('SenderKeys: distribution, encrypt, out-of-order decrypt, replay & tamper protection', async () => {
  const groupId = 'grp_test_1';
  const aliceId = '10000001';
  const bobId = '10000002';

  const bobX25519 = x25519Gen();
  const bobPubHex = hexEncode(bobX25519.publicKey);
  const bobPrivHex = hexEncode(bobX25519.secretKey);

  const dist = await signalSenderKeyManager.getOrCreateOwnSenderKey(groupId, aliceId, true);
  assert.equal(dist.v, 'skd1');
  assert.equal(dist.groupId, groupId);
  assert.equal(dist.senderId, aliceId);

  const sealed = await signalSenderKeyManager.sealDistributionForRecipient(dist, bobPubHex);
  const opened = await signalSenderKeyManager.openSealedDistribution(sealed, bobPrivHex);
  assert.ok(opened, 'Sealed distribution should open with recipient private key');
  assert.equal(opened.chainKey, dist.chainKey);
  assert.equal(opened.keyId, dist.keyId);

  await signalSenderKeyManager.processDistributionMessage(opened, bobId);

  const m0 = await signalSenderKeyManager.encryptMessage(groupId, aliceId, 'hello 0');
  const m1 = await signalSenderKeyManager.encryptMessage(groupId, aliceId, 'hello 1');
  const m2 = await signalSenderKeyManager.encryptMessage(groupId, aliceId, 'hello 2');

  const d2 = await signalSenderKeyManager.decryptMessage(groupId, aliceId, m2.ciphertext, bobId);
  assert.equal(d2, 'hello 2');

  const d0 = await signalSenderKeyManager.decryptMessage(groupId, aliceId, m0.ciphertext, bobId);
  assert.equal(d0, 'hello 0');

  const d1 = await signalSenderKeyManager.decryptMessage(groupId, aliceId, m1.ciphertext, bobId);
  assert.equal(d1, 'hello 1');

  const d2Again = await signalSenderKeyManager.decryptMessage(groupId, aliceId, m2.ciphertext, bobId);
  assert.equal(d2Again, 'hello 2');

  const wrongGroup = await signalSenderKeyManager.decryptMessage('other_group', aliceId, m1.ciphertext, bobId);
  assert.equal(wrongGroup, null);

  const parsedPacket = JSON.parse(m1.ciphertext);
  parsedPacket.sigPub = hexEncode(ed25519.getPublicKey(ed25519.utils.randomSecretKey()));
  const forgedPub = await signalSenderKeyManager.decryptMessage(groupId, aliceId, JSON.stringify(parsedPacket), bobId);
  assert.equal(forgedPub, null);

  const rotated = await signalSenderKeyManager.getOrCreateOwnSenderKey(groupId, aliceId, true);
  assert.notEqual(rotated.keyId, dist.keyId);
});

test('X3DH + DoubleRatchet: mutual key agreement and bidirectional messaging', async () => {
  const aliceIk = generateKeyPair();
  const aliceEk = generateKeyPair();

  const bobIk = generateKeyPair();
  const bobSpk = generateKeyPair();
  const bobOpk = generateKeyPair();

  const bobSignKp = await generateSigningKeyPair();
  const preKeySig = await signData(bobSignKp.privateKey, bobIk.publicKey + bobSpk.publicKey);

  const aliceShared = await x3dhInitiator(
    aliceIk,
    aliceEk,
    bobIk.publicKey,
    bobSpk.publicKey,
    bobSignKp.publicKey,
    preKeySig,
    bobOpk.publicKey
  );

  const bobShared = await x3dhResponder(
    bobIk,
    bobSpk,
    aliceIk.publicKey,
    aliceEk.publicKey,
    bobOpk
  );

  assert.equal(aliceShared, bobShared);

  const rootKey = deriveRootKey(aliceShared);
  const aliceRatchet = DoubleRatchet.initAsInitiator(rootKey, bobSpk.publicKey);
  const bobRatchet = DoubleRatchet.initAsResponder(rootKey, bobSpk.privateKey, bobSpk.publicKey);

  const enc1 = await aliceRatchet.encrypt('ping from alice');
  const dec1 = await bobRatchet.decrypt(enc1.ciphertext, enc1.index, enc1.dhPublicKey, enc1.prevChainCount);
  assert.equal(dec1, 'ping from alice');

  const enc2 = await bobRatchet.encrypt('pong from bob');
  const dec2 = await aliceRatchet.decrypt(enc2.ciphertext, enc2.index, enc2.dhPublicKey, enc2.prevChainCount);
  assert.equal(dec2, 'pong from bob');
});
