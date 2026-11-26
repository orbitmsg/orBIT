import { generateKeyPair as x25519GenKeyPair, sharedKey as x25519SharedKey } from '@stablelib/x25519';
import { HKDF } from '@stablelib/hkdf';
import { SHA256 } from '@stablelib/sha256';
import { encode as hexEncode, decode as hexDecode } from '@stablelib/hex';
import { randomBytes } from '@stablelib/random';

export interface AesGcmEncryptResult {
  ciphertext: Uint8Array;
  nonce: Uint8Array;
  tag: Uint8Array;
}

export interface KeyPairHexResult {
  publicKey: string;
  privateKey: string;
}

function getOrbitaBridge() {
  return typeof window !== 'undefined' ? window.orbita : undefined;
}

function getSubtleCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('WebCrypto subtle API is unavailable');
  }
  return subtle;
}

export async function rustEncryptAesGcm(
  key: Uint8Array,
  plaintext: Uint8Array,
  nonce?: Uint8Array,
  associatedData?: Uint8Array,
): Promise<AesGcmEncryptResult> {
  if (key.length !== 32) {
    throw new Error('AES-256-GCM key must be 32 bytes');
  }
  if (nonce !== undefined && nonce.length !== 12) {
    throw new Error('AES-GCM nonce must be 12 bytes');
  }

  const orbita = getOrbitaBridge();
  const aadArg = associatedData && associatedData.length > 0 ? associatedData : undefined;
  if (orbita?.rustEncryptMessage) {
    try {
      const res = await orbita.rustEncryptMessage(key, plaintext, nonce, aadArg);
      if (res && res.ciphertext && res.nonce && res.tag) {
        const outNonce = new Uint8Array(res.nonce);
        const outTag = new Uint8Array(res.tag);
        const outCiphertext = new Uint8Array(res.ciphertext);
        if (outNonce.length === 12 && outTag.length === 16) {
          return {
            ciphertext: outCiphertext,
            nonce: outNonce,
            tag: outTag,
          };
        }
      }
    } catch {
    }
  }

  const subtle = getSubtleCrypto();
  const iv = nonce ? new Uint8Array(nonce) : randomBytes(12);
  const cryptoKey = await subtle.importKey('raw', key as BufferSource, { name: 'AES-GCM' }, false, ['encrypt']);
  const algorithm: AesGcmParams = { name: 'AES-GCM', iv: iv as BufferSource, tagLength: 128 };
  if (aadArg) {
    algorithm.additionalData = aadArg as BufferSource;
  }
  const encrypted = new Uint8Array(await subtle.encrypt(algorithm, cryptoKey, plaintext as BufferSource));
  const tagOffset = encrypted.length - 16;
  return {
    ciphertext: encrypted.slice(0, tagOffset),
    nonce: iv,
    tag: encrypted.slice(tagOffset),
  };
}

export async function rustDecryptAesGcm(
  key: Uint8Array,
  ciphertext: Uint8Array,
  nonce: Uint8Array,
  tag: Uint8Array,
  associatedData?: Uint8Array,
): Promise<Uint8Array | null> {
  if (key.length !== 32 || nonce.length !== 12 || tag.length !== 16) {
    return null;
  }

  const orbita = getOrbitaBridge();
  const aadArg = associatedData && associatedData.length > 0 ? associatedData : undefined;
  if (orbita?.rustDecryptMessage) {
    try {
      const decrypted = await orbita.rustDecryptMessage(key, ciphertext, nonce, tag, aadArg);
      if (decrypted) {
        return new Uint8Array(decrypted);
      }
    } catch {
    }
  }

  try {
    const subtle = getSubtleCrypto();
    const combined = new Uint8Array(ciphertext.length + tag.length);
    combined.set(ciphertext, 0);
    combined.set(tag, ciphertext.length);
    const cryptoKey = await subtle.importKey('raw', key as BufferSource, { name: 'AES-GCM' }, false, ['decrypt']);
    const algorithm: AesGcmParams = { name: 'AES-GCM', iv: nonce as BufferSource, tagLength: 128 };
    if (aadArg) {
      algorithm.additionalData = aadArg as BufferSource;
    }
    const decrypted = await subtle.decrypt(algorithm, cryptoKey, combined as BufferSource);
    return new Uint8Array(decrypted);
  } catch {
    return null;
  }
}

export async function rustDeriveSharedSecret(
  myPrivateKeyHex: string,
  otherPublicKeyHex: string,
): Promise<string> {
  const orbita = getOrbitaBridge();
  if (orbita?.rustDeriveSharedSecret) {
    try {
      const res = await orbita.rustDeriveSharedSecret(myPrivateKeyHex, otherPublicKeyHex);
      if (typeof res === 'string' && res.length === 64) {
        return res.toLowerCase();
      }
    } catch {
    }
  }

  const priv = hexDecode(myPrivateKeyHex);
  const pub = hexDecode(otherPublicKeyHex);
  try {
    if (priv.length !== 32 || pub.length !== 32) {
      throw new Error('Keys must be 32 bytes');
    }
    const shared = x25519SharedKey(priv, pub);
    try {
      return hexEncode(shared, true);
    } finally {
      shared.fill(0);
    }
  } finally {
    priv.fill(0);
  }
}

export async function rustGenerateKeyPair(): Promise<KeyPairHexResult> {
  const orbita = getOrbitaBridge();
  if (orbita?.rustGenerateKeyPair) {
    try {
      const raw = await orbita.rustGenerateKeyPair();
      if (raw) {
        const record = raw as {
          publicKey?: string;
          privateKey?: string;
          public_key?: string;
          private_key?: string;
        };
        const publicKey = record.publicKey ?? record.public_key;
        const privateKey = record.privateKey ?? record.private_key;
        if (
          typeof publicKey === 'string' &&
          publicKey.length === 64 &&
          typeof privateKey === 'string' &&
          privateKey.length === 64
        ) {
          return {
            publicKey: publicKey.toLowerCase(),
            privateKey: privateKey.toLowerCase(),
          };
        }
      }
    } catch {
    }
  }

  const kp = x25519GenKeyPair();
  try {
    return {
      publicKey: hexEncode(kp.publicKey, true),
      privateKey: hexEncode(kp.secretKey, true),
    };
  } finally {
    kp.secretKey.fill(0);
  }
}

export async function rustDeriveRootKey(sharedSecretHex: string): Promise<string> {
  const orbita = getOrbitaBridge();
  if (orbita?.rustDeriveRootKey) {
    try {
      const res = await orbita.rustDeriveRootKey(sharedSecretHex);
      if (typeof res === 'string' && res.length === 64) {
        return res.toLowerCase();
      }
    } catch {
    }
  }

  const ikm = hexDecode(sharedSecretHex);
  const salt = new Uint8Array(32);
  const info = new TextEncoder().encode('orbita-root-key-v1');
  const hkdf = new HKDF(SHA256, ikm, salt, info);
  const derived = hkdf.expand(32);
  try {
    return hexEncode(derived, true);
  } finally {
    ikm.fill(0);
    derived.fill(0);
    hkdf.clean();
  }
}
