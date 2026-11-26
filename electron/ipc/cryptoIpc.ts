import { ipcMain } from 'electron';

export function registerRustCryptoIpcHandlers(getNativeModule: () => any): void {
  ipcMain.handle('orbita:rustEncryptFile', async (_event, dataBuffer: Uint8Array | ArrayBuffer, sharedSecretHex: string) => {
    const nativeModule = getNativeModule();
    if (nativeModule && nativeModule.encryptFile) {
      try {
        const buf = Buffer.isBuffer(dataBuffer) ? dataBuffer : Buffer.from(dataBuffer as any);
        return nativeModule.encryptFile(buf, sharedSecretHex);
      } catch (e) {
        console.error('[RustCrypto] encryptFile failed:', e);
        return null;
      }
    }
    return null;
  });

  ipcMain.handle('orbita:rustDecryptFile', async (_event, dataBuffer: Uint8Array | ArrayBuffer, sharedSecretHex: string) => {
    const nativeModule = getNativeModule();
    if (nativeModule && nativeModule.decryptFile) {
      try {
        const buf = Buffer.isBuffer(dataBuffer) ? dataBuffer : Buffer.from(dataBuffer as any);
        return nativeModule.decryptFile(buf, sharedSecretHex);
      } catch (e) {
        return null;
      }
    }
    return null;
  });

  ipcMain.handle('orbita:rustDeriveSharedSecret', async (_event, myPrivateKeyHex: string, otherPublicKeyHex: string) => {
    const nativeModule = getNativeModule();
    if (nativeModule && nativeModule.deriveSharedSecret) {
      try {
        return nativeModule.deriveSharedSecret(myPrivateKeyHex, otherPublicKeyHex);
      } catch (e) {
        console.error('[RustCrypto] deriveSharedSecret failed:', e);
        return null;
      }
    }
    return null;
  });

  ipcMain.handle('orbita:rustDeriveRootKey', async (_event, sharedSecretHex: string) => {
    const nativeModule = getNativeModule();
    if (nativeModule && nativeModule.deriveRootKey) {
      try {
        return nativeModule.deriveRootKey(sharedSecretHex);
      } catch (e) {
        console.error('[RustCrypto] deriveRootKey failed:', e);
        return null;
      }
    }
    return null;
  });

  ipcMain.handle('orbita:rustGenerateKeyPair', async () => {
    const nativeModule = getNativeModule();
    if (nativeModule && nativeModule.generateKeyPair) {
      try {
        return nativeModule.generateKeyPair();
      } catch (e) {
        console.error('[RustCrypto] generateKeyPair failed:', e);
        return null;
      }
    }
    return null;
  });

  ipcMain.handle('orbita:rustDerivePublicKey', async (_event, privateKeyHex: string) => {
    const nativeModule = getNativeModule();
    if (nativeModule && nativeModule.derivePublicKey) {
      try {
        return nativeModule.derivePublicKey(privateKeyHex);
      } catch (e) {
        console.error('[RustCrypto] derivePublicKey failed:', e);
        return null;
      }
    }
    return null;
  });

  ipcMain.handle('orbita:rustEncryptMessage', async (_event, key: Uint8Array, plaintext: Uint8Array, nonce?: Uint8Array, associatedData?: Uint8Array) => {
    const nativeModule = getNativeModule();
    if (nativeModule && nativeModule.encryptMessageAesGcm) {
      try {
        return nativeModule.encryptMessageAesGcm(
          Buffer.from(key),
          Buffer.from(plaintext),
          nonce ? Buffer.from(nonce) : null,
          associatedData ? Buffer.from(associatedData) : null
        );
      } catch (e) {
        console.error('[RustCrypto] encryptMessage failed:', e);
        return null;
      }
    }
    return null;
  });

  ipcMain.handle('orbita:rustDecryptMessage', async (_event, key: Uint8Array, ciphertext: Uint8Array, nonce: Uint8Array, tag: Uint8Array, associatedData?: Uint8Array) => {
    const nativeModule = getNativeModule();
    if (nativeModule && nativeModule.decryptMessageAesGcm) {
      try {
        return nativeModule.decryptMessageAesGcm(
          Buffer.from(key),
          Buffer.from(ciphertext),
          Buffer.from(nonce),
          Buffer.from(tag),
          associatedData ? Buffer.from(associatedData) : null
        );
      } catch (e) {
        console.error('[RustCrypto] decryptMessage failed:', e);
        return null;
      }
    }
    return null;
  });

  ipcMain.handle('orbita:rustGetDirectChatId', async (_event, userAUuid: string, userBUuid: string) => {
    const nativeModule = getNativeModule();
    if (nativeModule && nativeModule.getDirectChatId) {
      try {
        return nativeModule.getDirectChatId(userAUuid, userBUuid);
      } catch {
        return null;
      }
    }
    return null;
  });

  ipcMain.handle('orbita:rustDeriveChannelKey', async (_event, channelId: string) => {
    const nativeModule = getNativeModule();
    if (nativeModule && nativeModule.deriveChannelKey) {
      try {
        return nativeModule.deriveChannelKey(channelId);
      } catch {
        return null;
      }
    }
    return null;
  });

  ipcMain.handle('orbita:rustDeriveTicketKey', async (_event, ticketNumber: string) => {
    const nativeModule = getNativeModule();
    if (nativeModule && nativeModule.deriveTicketKey) {
      try {
        return nativeModule.deriveTicketKey(ticketNumber);
      } catch {
        return null;
      }
    }
    return null;
  });

  ipcMain.handle('orbita:rustRatchetInitSymmetric', async (_event, rootKeyHex: string, ourDHPrivateHex: string, ourDHPublicHex: string, theirDHPublicHex: string) => {
    const nativeModule = getNativeModule();
    if (nativeModule && nativeModule.rustRatchetInitSymmetric) {
      try {
        return nativeModule.rustRatchetInitSymmetric(rootKeyHex, ourDHPrivateHex, ourDHPublicHex, theirDHPublicHex);
      } catch {
        return null;
      }
    }
    return null;
  });

  ipcMain.handle('orbita:rustRatchetEncrypt', async (_event, stateJson: string, plaintext: string, associatedData?: Uint8Array) => {
    const nativeModule = getNativeModule();
    if (nativeModule && nativeModule.rustRatchetEncrypt) {
      try {
        return nativeModule.rustRatchetEncrypt(
          stateJson,
          plaintext,
          associatedData ? Buffer.from(associatedData) : null
        );
      } catch {
        return null;
      }
    }
    return null;
  });

  ipcMain.handle('orbita:rustRatchetDecryptBatch', async (
    _event,
    stateJson: string,
    items: Array<{
      ciphertext: string;
      index: number;
      dhPublicKey: string;
      prevChainCount?: number;
      associatedData?: Uint8Array;
    }>
  ) => {
    const nativeModule = getNativeModule();
    if (nativeModule && nativeModule.rustRatchetDecryptBatch) {
      try {
        const mapped = items.map((it) => ({
          ciphertext: it.ciphertext,
          index: it.index,
          dhPublicKey: it.dhPublicKey,
          prevChainCount: it.prevChainCount ?? null,
          associatedData: it.associatedData ? Buffer.from(it.associatedData) : null,
        }));
        return nativeModule.rustRatchetDecryptBatch(stateJson, mapped);
      } catch {
        return null;
      }
    }
    return null;
  });

  ipcMain.handle('orbita:rustX3dhInitiatorSecret', async (
    _event,
    ourIdentityPrivHex: string,
    ourEphemeralPrivHex: string,
    theirIdentityPubHex: string,
    theirSignedPrekeyPubHex: string,
    theirOneTimePrekeyPubHex?: string
  ) => {
    const nativeModule = getNativeModule();
    if (nativeModule && nativeModule.rustX3dhInitiatorSecret) {
      try {
        return nativeModule.rustX3dhInitiatorSecret(
          ourIdentityPrivHex,
          ourEphemeralPrivHex,
          theirIdentityPubHex,
          theirSignedPrekeyPubHex,
          theirOneTimePrekeyPubHex || null
        );
      } catch {
        return null;
      }
    }
    return null;
  });

  ipcMain.handle('orbita:rustX3dhResponderSecret', async (
    _event,
    ourIdentityPrivHex: string,
    ourSignedPrekeyPrivHex: string,
    theirIdentityPubHex: string,
    theirEphemeralPubHex: string,
    ourOneTimePrekeyPrivHex?: string
  ) => {
    const nativeModule = getNativeModule();
    if (nativeModule && nativeModule.rustX3dhResponderSecret) {
      try {
        return nativeModule.rustX3dhResponderSecret(
          ourIdentityPrivHex,
          ourSignedPrekeyPrivHex,
          theirIdentityPubHex,
          theirEphemeralPubHex,
          ourOneTimePrekeyPrivHex || null
        );
      } catch {
        return null;
      }
    }
    return null;
  });
}
