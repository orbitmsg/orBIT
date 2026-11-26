use napi::bindgen_prelude::*;
use aes_gcm::{
    aead::{Aead, KeyInit, Payload},
    Aes256Gcm, Nonce,
};
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};
use rand::RngCore;
use x25519_dalek::{PublicKey, StaticSecret};
use zeroize::Zeroize;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::{SystemTime, UNIX_EPOCH};
use crate::types::{SensitiveKey, SensitiveBuffer};

type HmacSha256 = Hmac<Sha256>;

fn internal_hkdf_sha256_expand(salt: &[u8], ikm: &[u8], info: &[u8], out: &mut [u8]) -> Result<()> {
    let mut extract_mac = <HmacSha256 as Mac>::new_from_slice(salt)
        .map_err(|e| Error::new(Status::GenericFailure, format!("HKDF extract init failed: {:?}", e)))?;
    extract_mac.update(ikm);
    let mut prk_bytes = extract_mac.finalize().into_bytes();
    let mut prk = SensitiveKey([0u8; 32]);
    prk.0.copy_from_slice(&prk_bytes);
    prk_bytes.as_mut_slice().zeroize();

    let mut prev = SensitiveKey([0u8; 32]);
    let mut has_prev = false;
    let mut counter: u8 = 1;
    let mut offset = 0usize;

    while offset < out.len() {
        let mut expand_mac = <HmacSha256 as Mac>::new_from_slice(&prk.0)
            .map_err(|e| Error::new(Status::GenericFailure, format!("HKDF expand init failed: {:?}", e)))?;
        if has_prev {
            expand_mac.update(&prev.0);
        }
        expand_mac.update(info);
        expand_mac.update(&[counter]);
        let mut t = expand_mac.finalize().into_bytes();
        prev.0.copy_from_slice(&t);
        t.as_mut_slice().zeroize();
        has_prev = true;

        let to_copy = (out.len() - offset).min(32);
        out[offset..offset + to_copy].copy_from_slice(&prev.0[..to_copy]);
        offset += to_copy;

        if offset < out.len() {
            counter = counter
                .checked_add(1)
                .ok_or_else(|| Error::new(Status::InvalidArg, "HKDF output length exceeded"))?;
        }
    }

    Ok(())
}

#[napi(object)]
pub struct KeyPairResult {
    pub public_key: String,
    pub private_key: String,
}

#[napi(object)]
pub struct EncryptedMessageResult {
    pub ciphertext: Buffer,
    pub nonce: Buffer,
    pub tag: Buffer,
}

#[napi(object)]
pub struct RatchetRootKdfResult {
    pub new_root_key: Buffer,
    pub chain_key: Buffer,
}

#[napi(object)]
pub struct RatchetChainKdfResult {
    pub msg_key: Buffer,
    pub next_chain_key: Buffer,
}

#[napi]
pub fn generate_key_pair() -> Result<KeyPairResult> {
    let mut rng = rand::thread_rng();
    let secret = StaticSecret::random_from_rng(&mut rng);
    let public = PublicKey::from(&secret);
    let secret_bytes = SensitiveKey(secret.to_bytes());

    Ok(KeyPairResult {
        public_key: hex::encode(public.as_bytes()),
        private_key: hex::encode(&secret_bytes.0),
    })
}

#[napi]
pub fn derive_public_key(private_key_hex: String) -> Result<String> {
    let priv_hex_buf = SensitiveBuffer(private_key_hex.into_bytes());
    let sensitive_bytes = SensitiveBuffer(
        hex::decode(&priv_hex_buf.0)
            .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid private key hex: {}", e)))?
    );
    if sensitive_bytes.0.len() != 32 {
        return Err(Error::new(Status::InvalidArg, "Private key must be 32 bytes"));
    }
    let mut arr = SensitiveKey([0u8; 32]);
    arr.0.copy_from_slice(&sensitive_bytes.0);
    let secret = StaticSecret::from(arr.0);
    let public = PublicKey::from(&secret);
    Ok(hex::encode(public.as_bytes()))
}

#[napi]
pub fn derive_shared_secret(my_private_key_hex: String, other_public_key_hex: String) -> Result<String> {
    let priv_hex_buf = SensitiveBuffer(my_private_key_hex.into_bytes());
    let priv_buffer = SensitiveBuffer(
        hex::decode(&priv_hex_buf.0)
            .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid private key hex: {}", e)))?
    );
    let pub_buffer = SensitiveBuffer(
        hex::decode(&other_public_key_hex)
            .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid public key hex: {}", e)))?
    );

    if priv_buffer.0.len() != 32 || pub_buffer.0.len() != 32 {
        return Err(Error::new(Status::InvalidArg, "Keys must be 32 bytes"));
    }

    let mut priv_arr = SensitiveKey([0u8; 32]);
    priv_arr.0.copy_from_slice(&priv_buffer.0);
    let mut pub_arr = SensitiveKey([0u8; 32]);
    pub_arr.0.copy_from_slice(&pub_buffer.0);

    let secret = StaticSecret::from(priv_arr.0);
    let public = PublicKey::from(pub_arr.0);
    let shared = secret.diffie_hellman(&public);
    let shared_arr = SensitiveKey(*shared.as_bytes());

    Ok(hex::encode(&shared_arr.0))
}

#[napi]
pub fn derive_root_key(shared_secret_hex: String) -> Result<String> {
    let secret_hex_buf = SensitiveBuffer(shared_secret_hex.into_bytes());
    let ikm = SensitiveBuffer(
        hex::decode(&secret_hex_buf.0)
            .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid shared secret hex: {}", e)))?
    );

    let salt = [0u8; 32];
    let mut okm = SensitiveKey([0u8; 32]);
    internal_hkdf_sha256_expand(&salt[..], &ikm.0, b"orbita-root-key-v1", &mut okm.0)?;

    Ok(hex::encode(&okm.0))
}

pub(crate) fn derive_file_key_bytes(shared_secret_hex_bytes: &[u8]) -> Result<SensitiveKey> {
    let ikm = SensitiveBuffer(
        hex::decode(shared_secret_hex_bytes)
            .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid shared secret hex: {}", e)))?
    );

    let mut okm = SensitiveKey([0u8; 32]);
    internal_hkdf_sha256_expand(b"orbita-file-key", &ikm.0, b"file-encryption", &mut okm.0)?;

    Ok(okm)
}

#[napi]
pub fn encrypt_file(data: Buffer, key_hex: String) -> Result<Buffer> {
    let key_hex_buf = SensitiveBuffer(key_hex.into_bytes());
    let raw_key = SensitiveBuffer(
        hex::decode(&key_hex_buf.0)
            .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid key hex: {}", e)))?
    );

    let key_bytes: SensitiveKey = if raw_key.0.len() == 32 {
        let mut k = SensitiveKey([0u8; 32]);
        k.0.copy_from_slice(&raw_key.0);
        k
    } else {
        derive_file_key_bytes(&key_hex_buf.0)?
    };

    let cipher = Aes256Gcm::new_from_slice(&key_bytes.0)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Invalid AES key: {}", e)))?;

    let mut nonce_bytes = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);

    let ciphertext = cipher
        .encrypt(nonce, data.as_ref())
        .map_err(|e| Error::new(Status::GenericFailure, format!("AES-GCM encryption failed: {}", e)))?;

    let mut result = Vec::with_capacity(12 + ciphertext.len());
    result.extend_from_slice(&nonce_bytes);
    result.extend_from_slice(&ciphertext);

    Ok(result.into())
}

#[napi]
pub fn decrypt_file(encrypted_data: Buffer, key_hex: String) -> Result<Buffer> {
    let key_hex_buf = SensitiveBuffer(key_hex.into_bytes());
    if encrypted_data.len() < 28 {
        return Err(Error::new(Status::InvalidArg, "Data too short for AES-GCM (needs at least 12 IV + 16 Tag)"));
    }

    let raw_key = SensitiveBuffer(
        hex::decode(&key_hex_buf.0)
            .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid key hex: {}", e)))?
    );

    let (nonce_slice, ciphertext) = encrypted_data.split_at(12);
    let nonce = Nonce::from_slice(nonce_slice);

    if raw_key.0.len() == 32 {
        let mut raw_key_arr = SensitiveKey([0u8; 32]);
        raw_key_arr.0.copy_from_slice(&raw_key.0);
        if let Ok(cipher) = Aes256Gcm::new_from_slice(&raw_key_arr.0) {
            if let Ok(plaintext) = cipher.decrypt(nonce, ciphertext) {
                return Ok(plaintext.into());
            }
        }
        if let Ok(derived) = derive_file_key_bytes(&key_hex_buf.0) {
            if let Ok(cipher) = Aes256Gcm::new_from_slice(&derived.0) {
                if let Ok(plaintext) = cipher.decrypt(nonce, ciphertext) {
                    return Ok(plaintext.into());
                }
            }
        }
        return Err(Error::new(Status::GenericFailure, "AES-GCM decryption failed"));
    }

    let derived = derive_file_key_bytes(&key_hex_buf.0)?;
    let cipher = Aes256Gcm::new_from_slice(&derived.0)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Invalid AES key: {}", e)))?;
    let plaintext = cipher
        .decrypt(nonce, ciphertext)
        .map_err(|e| Error::new(Status::GenericFailure, format!("AES-GCM decryption failed: {}", e)))?;

    Ok(plaintext.into())
}

#[napi]
pub fn encrypt_message_aes_gcm(
    key: Buffer,
    plaintext: Buffer,
    nonce_opt: Option<Buffer>,
    associated_data_opt: Option<Buffer>,
) -> Result<EncryptedMessageResult> {
    if key.len() != 32 {
        return Err(Error::new(Status::InvalidArg, "Key must be 32 bytes"));
    }

    let mut key_arr = SensitiveKey([0u8; 32]);
    key_arr.0.copy_from_slice(key.as_ref());

    let cipher = Aes256Gcm::new_from_slice(&key_arr.0)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Invalid AES key: {}", e)))?;

    let nonce_bytes: Vec<u8> = match nonce_opt {
        Some(b) => {
            if b.len() != 12 {
                return Err(Error::new(Status::InvalidArg, "Nonce must be 12 bytes"));
            }
            b.to_vec()
        }
        None => {
            let mut n = vec![0u8; 12];
            rand::thread_rng().fill_bytes(&mut n);
            n
        }
    };

    let nonce = Nonce::from_slice(&nonce_bytes);
    let payload = match associated_data_opt {
        Some(ref ad) => Payload {
            msg: plaintext.as_ref(),
            aad: ad.as_ref(),
        },
        None => Payload {
            msg: plaintext.as_ref(),
            aad: b"",
        },
    };

    let encrypted = cipher
        .encrypt(nonce, payload)
        .map_err(|e| Error::new(Status::GenericFailure, format!("AES-GCM message encrypt failed: {}", e)))?;

    let tag_offset = encrypted.len() - 16;
    let ciphertext = encrypted[..tag_offset].to_vec();
    let tag = encrypted[tag_offset..].to_vec();

    Ok(EncryptedMessageResult {
        ciphertext: ciphertext.into(),
        nonce: nonce_bytes.into(),
        tag: tag.into(),
    })
}

#[napi]
pub fn decrypt_message_aes_gcm(
    key: Buffer,
    ciphertext: Buffer,
    nonce: Buffer,
    tag: Buffer,
    associated_data_opt: Option<Buffer>,
) -> Result<Buffer> {
    if key.len() != 32 || nonce.len() != 12 || tag.len() != 16 {
        return Err(Error::new(Status::InvalidArg, "Invalid AES key, nonce or tag length"));
    }

    let mut key_arr = SensitiveKey([0u8; 32]);
    key_arr.0.copy_from_slice(key.as_ref());

    let cipher = Aes256Gcm::new_from_slice(&key_arr.0)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Invalid AES key: {}", e)))?;

    let mut full_ciphertext = Vec::with_capacity(ciphertext.len() + 16);
    full_ciphertext.extend_from_slice(ciphertext.as_ref());
    full_ciphertext.extend_from_slice(tag.as_ref());

    let nonce_ref = Nonce::from_slice(nonce.as_ref());
    let payload = match associated_data_opt {
        Some(ref ad) => Payload {
            msg: &full_ciphertext,
            aad: ad.as_ref(),
        },
        None => Payload {
            msg: &full_ciphertext,
            aad: b"",
        },
    };

    let plaintext = cipher
        .decrypt(nonce_ref, payload)
        .map_err(|e| Error::new(Status::GenericFailure, format!("AES-GCM message decrypt failed: {}", e)))?;

    Ok(plaintext.into())
}

pub(crate) fn internal_get_cipher_from_bytes(master_key_hex_bytes: &[u8]) -> Result<Aes256Gcm> {
    let key_bytes = SensitiveBuffer(
        hex::decode(master_key_hex_bytes)
            .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid master key hex: {}", e)))?
    );
    if key_bytes.0.len() != 32 {
        return Err(Error::new(Status::InvalidArg, "Master key must be 32 bytes"));
    }
    let mut key_arr = SensitiveKey([0u8; 32]);
    key_arr.0.copy_from_slice(&key_bytes.0);
    Aes256Gcm::new_from_slice(&key_arr.0)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Failed to create cipher: {}", e)))
}

pub(crate) fn internal_get_cipher(master_key_hex: &str) -> Result<Aes256Gcm> {
    internal_get_cipher_from_bytes(master_key_hex.as_bytes())
}

pub(crate) fn internal_encrypt_data(data: &[u8], cipher: &Aes256Gcm) -> Result<Vec<u8>> {
    let mut nonce_bytes = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher
        .encrypt(nonce, data)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Encrypt failed: {}", e)))?;
    let mut out = Vec::with_capacity(12 + ciphertext.len());
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ciphertext);
    Ok(out)
}

pub(crate) fn internal_decrypt_data(data: &[u8], cipher: &Aes256Gcm) -> Result<Vec<u8>> {
    if data.len() < 28 {
        return Err(Error::new(Status::InvalidArg, "Data too short for AES-GCM"));
    }
    let (nonce_bytes, ciphertext) = data.split_at(12);
    let nonce = Nonce::from_slice(nonce_bytes);
    cipher
        .decrypt(nonce, ciphertext)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Decrypt failed: {}", e)))
}

fn internal_pbkdf2_sha256(password: &[u8], salt: &[u8], iterations: u32, out: &mut [u8]) {
    let mut block_idx = 1u32;
    let mut out_offset = 0;
    while out_offset < out.len() {
        let mut mac = <HmacSha256 as Mac>::new_from_slice(password).expect("HMAC valid key");
        mac.update(salt);
        mac.update(&block_idx.to_be_bytes());
        let mut u = mac.finalize().into_bytes();
        let mut ti = SensitiveKey([0u8; 32]);
        ti.0.copy_from_slice(&u);
        for _ in 1..iterations {
            let mut mac = <HmacSha256 as Mac>::new_from_slice(password).expect("HMAC valid key");
            mac.update(&u);
            let mut next_u = mac.finalize().into_bytes();
            u.copy_from_slice(&next_u);
            next_u.as_mut_slice().zeroize();
            for (t_byte, u_byte) in ti.0.iter_mut().zip(u.iter()) {
                *t_byte ^= u_byte;
            }
        }
        u.as_mut_slice().zeroize();
        let to_copy = (out.len() - out_offset).min(ti.0.len());
        out[out_offset..out_offset + to_copy].copy_from_slice(&ti.0[..to_copy]);
        out_offset += to_copy;
        block_idx += 1;
    }
}

#[derive(serde::Deserialize)]
struct PinPayload {
    salt: String,
    iv: String,
    tag: String,
    data: String,
}

#[derive(serde::Serialize)]
struct PinOutput {
    salt: String,
    iv: String,
    tag: String,
    data: String,
}

#[napi]
pub fn rust_unlock_with_pin(pin: String, payload_json: String) -> Result<Option<String>> {
    let pin_buf = SensitiveBuffer(pin.into_bytes());
    let payload: PinPayload = match serde_json::from_str(&payload_json) {
        Ok(p) => p,
        Err(_) => return Ok(None),
    };
    let salt = match hex::decode(&payload.salt) {
        Ok(s) => s,
        Err(_) => return Ok(None),
    };
    let iv = match hex::decode(&payload.iv) {
        Ok(i) => i,
        Err(_) => return Ok(None),
    };
    let tag = match hex::decode(&payload.tag) {
        Ok(t) => t,
        Err(_) => return Ok(None),
    };
    let ciphertext = match hex::decode(&payload.data) {
        Ok(c) => c,
        Err(_) => return Ok(None),
    };
    if iv.len() != 12 || tag.len() != 16 {
        return Ok(None);
    }

    let mut derived_key = SensitiveKey([0u8; 32]);
    internal_pbkdf2_sha256(&pin_buf.0, &salt, 100_000, &mut derived_key.0);

    let cipher = match Aes256Gcm::new_from_slice(&derived_key.0) {
        Ok(c) => c,
        Err(_) => return Ok(None),
    };

    let mut combined = Vec::with_capacity(ciphertext.len() + tag.len());
    combined.extend_from_slice(&ciphertext);
    combined.extend_from_slice(&tag);

    let nonce = Nonce::from_slice(&iv);
    match cipher.decrypt(nonce, combined.as_ref()) {
        Ok(decrypted) => {
            let decrypted_buf = SensitiveBuffer(decrypted);
            if decrypted_buf.0.len() == 32 {
                Ok(Some(hex::encode(&decrypted_buf.0)))
            } else {
                Ok(None)
            }
        }
        Err(_) => Ok(None),
    }
}

#[napi]
pub fn rust_setup_pin(pin: String, key_hex: String) -> Result<String> {
    let pin_buf = SensitiveBuffer(pin.into_bytes());
    let key_hex_buf = SensitiveBuffer(key_hex.into_bytes());
    let key_bytes = SensitiveBuffer(
        hex::decode(&key_hex_buf.0)
            .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid key hex: {}", e)))?
    );
    if key_bytes.0.len() != 32 {
        return Err(Error::new(Status::InvalidArg, "Key must be 32 bytes"));
    }
    let mut key_arr = SensitiveKey([0u8; 32]);
    key_arr.0.copy_from_slice(&key_bytes.0);

    let mut salt = [0u8; 16];
    let mut iv = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut salt);
    rand::thread_rng().fill_bytes(&mut iv);

    let mut derived_key = SensitiveKey([0u8; 32]);
    internal_pbkdf2_sha256(&pin_buf.0, &salt, 100_000, &mut derived_key.0);

    let cipher = Aes256Gcm::new_from_slice(&derived_key.0)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Cipher init failed: {}", e)))?;

    let nonce = Nonce::from_slice(&iv);
    let encrypted = cipher
        .encrypt(nonce, key_arr.0.as_slice())
        .map_err(|e| Error::new(Status::GenericFailure, format!("Encryption failed: {}", e)))?;

    let tag_offset = encrypted.len() - 16;
    let (ciphertext_slice, tag_slice) = encrypted.split_at(tag_offset);

    let out = PinOutput {
        salt: hex::encode(salt),
        iv: hex::encode(iv),
        tag: hex::encode(tag_slice),
        data: hex::encode(ciphertext_slice),
    };

    serde_json::to_string(&out)
        .map_err(|e| Error::new(Status::GenericFailure, format!("JSON serialize failed: {}", e)))
}

#[napi]
pub fn rust_encrypt_data(data: Buffer, master_key_hex: String) -> Result<Buffer> {
    let key_hex_buf = SensitiveBuffer(master_key_hex.into_bytes());
    let cipher = internal_get_cipher_from_bytes(&key_hex_buf.0)?;
    let enc = internal_encrypt_data(data.as_ref(), &cipher)?;
    Ok(enc.into())
}

#[napi]
pub fn rust_decrypt_data(data: Buffer, master_key_hex: String) -> Result<Option<Buffer>> {
    let key_hex_buf = SensitiveBuffer(master_key_hex.into_bytes());
    let cipher = match internal_get_cipher_from_bytes(&key_hex_buf.0) {
        Ok(c) => c,
        Err(_) => return Ok(None),
    };
    match internal_decrypt_data(data.as_ref(), &cipher) {
        Ok(dec) => Ok(Some(dec.into())),
        Err(_) => Ok(None),
    }
}

#[napi]
pub fn get_direct_chat_id(user_a_uuid: String, user_b_uuid: String) -> Result<String> {
    let a = user_a_uuid.trim().to_lowercase();
    let b = user_b_uuid.trim().to_lowercase();
    if a.is_empty() || b.is_empty() {
        let mut rng = rand::thread_rng();
        let mut u = [0u8; 16];
        rng.fill_bytes(&mut u);
        u[6] = (u[6] & 0x0f) | 0x40;
        u[8] = (u[8] & 0x3f) | 0x80;
        let hex_str = hex::encode(u);
        return Ok(format!(
            "{}-{}-{}-{}-{}",
            &hex_str[0..8],
            &hex_str[8..12],
            &hex_str[12..16],
            &hex_str[16..20],
            &hex_str[20..32]
        ));
    }
    let mut pair = [a, b];
    pair.sort();
    let formatted = format!("orbita:direct:{}:{}", pair[0], pair[1]);
    let mut hasher = Sha256::new();
    hasher.update(formatted.as_bytes());
    let mut digest = hasher.finalize();
    digest[6] = (digest[6] & 0x0f) | 0x40;
    digest[8] = (digest[8] & 0x3f) | 0x80;
    let hex_str = hex::encode(&digest[0..16]);
    Ok(format!(
        "{}-{}-{}-{}-{}",
        &hex_str[0..8],
        &hex_str[8..12],
        &hex_str[12..16],
        &hex_str[16..20],
        &hex_str[20..32]
    ))
}

#[napi]
pub fn derive_channel_key(channel_id: String) -> Result<String> {
    let ikm = SensitiveBuffer(format!("orbita:channel:{}", channel_id.trim()).into_bytes());
    let salt = [0u8; 32];
    let mut okm = SensitiveKey([0u8; 32]);
    internal_hkdf_sha256_expand(&salt, &ikm.0, b"orbita-channel-e2ee-key", &mut okm.0)?;
    Ok(hex::encode(&okm.0))
}

#[napi]
pub fn derive_ticket_key(ticket_number: String) -> Result<String> {
    let ikm = SensitiveBuffer(format!("orbita:ticket:{}", ticket_number.trim().to_uppercase()).into_bytes());
    let salt = [0u8; 32];
    let mut okm = SensitiveKey([0u8; 32]);
    internal_hkdf_sha256_expand(&salt, &ikm.0, b"orbita-ticket-e2ee-key", &mut okm.0)?;
    Ok(hex::encode(&okm.0))
}

#[napi]
pub fn ratchet_kdf_root(root_key: Buffer, dh_out: Buffer) -> Result<RatchetRootKdfResult> {
    let root_buf = SensitiveBuffer(root_key.to_vec());
    let dh_buf = SensitiveBuffer(dh_out.to_vec());

    let mut okm = SensitiveBuffer(vec![0u8; 64]);
    internal_hkdf_sha256_expand(&root_buf.0, &dh_buf.0, b"OrbitaDoubleRatchetRootKDF", &mut okm.0)?;

    let mut new_root_key = SensitiveKey([0u8; 32]);
    let mut chain_key = SensitiveKey([0u8; 32]);
    new_root_key.0.copy_from_slice(&okm.0[0..32]);
    chain_key.0.copy_from_slice(&okm.0[32..64]);

    Ok(RatchetRootKdfResult {
        new_root_key: new_root_key.0.to_vec().into(),
        chain_key: chain_key.0.to_vec().into(),
    })
}

#[napi]
pub fn ratchet_kdf_chain(chain_key: Buffer) -> Result<RatchetChainKdfResult> {
    let chain_buf = SensitiveBuffer(chain_key.to_vec());

    let mut msg_mac = <HmacSha256 as Mac>::new_from_slice(&chain_buf.0)
        .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid chain key: {:?}", e)))?;
    msg_mac.update(&[0x01]);
    let mut msg_digest = msg_mac.finalize().into_bytes();
    let mut msg_key = SensitiveKey([0u8; 32]);
    msg_key.0.copy_from_slice(&msg_digest);
    msg_digest.as_mut_slice().zeroize();

    let mut next_mac = <HmacSha256 as Mac>::new_from_slice(&chain_buf.0)
        .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid chain key: {:?}", e)))?;
    next_mac.update(&[0x02]);
    let mut next_digest = next_mac.finalize().into_bytes();
    let mut next_chain_key = SensitiveKey([0u8; 32]);
    next_chain_key.0.copy_from_slice(&next_digest);
    next_digest.as_mut_slice().zeroize();

    Ok(RatchetChainKdfResult {
        msg_key: msg_key.0.to_vec().into(),
        next_chain_key: next_chain_key.0.to_vec().into(),
    })
}

const MAX_SKIP: u32 = 2000;
const MAX_SKIPPED_KEYS: usize = 100;
const SKIPPED_KEY_TTL_MS: i64 = 30 * 24 * 60 * 60 * 1000;
const HKDF_INFO_ROOT: &[u8] = b"OrbitaDoubleRatchetRootKDF";
const HKDF_INFO_SYM_INIT: &[u8] = b"OrbitaSymmetricRatchetInit";

#[derive(Clone, Serialize, Deserialize)]
#[serde(untagged)]
enum SkippedKeyData {
    Hex(String),
    Bytes(Vec<u8>),
    ByteMap(HashMap<String, u8>),
}

#[derive(Clone, Serialize, Deserialize)]
struct SkippedKeyObject {
    key: SkippedKeyData,
    timestamp: i64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(untagged)]
enum SkippedKeyEntry {
    LegacyHex(String),
    Object(SkippedKeyObject),
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct InternalRatchetState {
    root_key: String,
    send_chain_key: Option<String>,
    recv_chain_key: Option<String>,
    send_index: u32,
    recv_index: u32,
    prev_send_count: u32,
    #[serde(default)]
    skipped_keys: HashMap<String, SkippedKeyEntry>,
    #[serde(rename = "ourDHPrivate")]
    our_dh_private: String,
    #[serde(rename = "ourDHPublic")]
    our_dh_public: String,
    #[serde(rename = "theirDHPublic")]
    their_dh_public: String,
}

#[napi(object)]
pub struct RustRatchetEncryptResult {
    pub ciphertext: String,
    pub index: u32,
    pub dh_public_key: String,
    pub prev_chain_count: u32,
    pub state_json: String,
}

#[napi(object)]
pub struct RustRatchetDecryptItem {
    pub ciphertext: String,
    pub index: u32,
    pub dh_public_key: String,
    pub prev_chain_count: Option<u32>,
    pub associated_data: Option<Buffer>,
}

#[napi(object)]
pub struct RustRatchetDecryptBatchResult {
    pub plaintexts: Vec<Option<String>>,
    pub state_json: String,
}

fn current_epoch_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

fn decode_hex_32(hex_str: &str, label: &str) -> Result<SensitiveKey> {
    let raw = SensitiveBuffer(
        hex::decode(hex_str.trim())
            .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid {} hex: {}", label, e)))?,
    );
    if raw.0.len() != 32 {
        return Err(Error::new(Status::InvalidArg, format!("{} must be 32 bytes", label)));
    }
    let mut key = SensitiveKey([0u8; 32]);
    key.0.copy_from_slice(&raw.0);
    Ok(key)
}

fn x25519_dh_bytes(priv_bytes: &[u8; 32], pub_bytes: &[u8; 32]) -> SensitiveKey {
    let secret = StaticSecret::from(*priv_bytes);
    let public = PublicKey::from(*pub_bytes);
    let shared = secret.diffie_hellman(&public);
    SensitiveKey(*shared.as_bytes())
}

fn internal_kdf_root_bytes(root_key: &[u8; 32], dh_out: &[u8; 32]) -> Result<(SensitiveKey, SensitiveKey)> {
    let mut okm = SensitiveBuffer(vec![0u8; 64]);
    internal_hkdf_sha256_expand(root_key, dh_out, HKDF_INFO_ROOT, &mut okm.0)?;
    let mut new_root = SensitiveKey([0u8; 32]);
    let mut chain = SensitiveKey([0u8; 32]);
    new_root.0.copy_from_slice(&okm.0[0..32]);
    chain.0.copy_from_slice(&okm.0[32..64]);
    Ok((new_root, chain))
}

fn internal_kdf_chain_bytes(chain_key: &[u8; 32]) -> Result<(SensitiveKey, SensitiveKey)> {
    let mut msg_mac = <HmacSha256 as Mac>::new_from_slice(chain_key)
        .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid chain key: {:?}", e)))?;
    msg_mac.update(&[0x01]);
    let mut msg_digest = msg_mac.finalize().into_bytes();
    let mut msg_key = SensitiveKey([0u8; 32]);
    msg_key.0.copy_from_slice(&msg_digest);
    msg_digest.as_mut_slice().zeroize();

    let mut next_mac = <HmacSha256 as Mac>::new_from_slice(chain_key)
        .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid chain key: {:?}", e)))?;
    next_mac.update(&[0x02]);
    let mut next_digest = next_mac.finalize().into_bytes();
    let mut next_chain = SensitiveKey([0u8; 32]);
    next_chain.0.copy_from_slice(&next_digest);
    next_digest.as_mut_slice().zeroize();

    Ok((msg_key, next_chain))
}

fn internal_pad_message(bytes: &[u8]) -> Vec<u8> {
    let len = bytes.len();
    let target_len = if len + 6 > 1024 {
        ((len + 6 + 511) / 512) * 512
    } else if len + 6 > 512 {
        1024
    } else if len + 6 > 256 {
        512
    } else if len + 6 > 128 {
        256
    } else {
        128
    };

    let mut padded = vec![0u8; target_len];
    padded[0] = 0xFD;
    padded[1] = 0x50;
    let be_len = (len as u32).to_be_bytes();
    padded[2..6].copy_from_slice(&be_len);
    padded[6..6 + len].copy_from_slice(bytes);
    if target_len > 6 + len {
        rand::thread_rng().fill_bytes(&mut padded[6 + len..]);
    }
    padded
}

fn internal_unpad_message(bytes: &[u8]) -> &[u8] {
    if bytes.len() >= 6 && bytes[0] == 0xFD && bytes[1] == 0x50 {
        let len = u32::from_be_bytes([bytes[2], bytes[3], bytes[4], bytes[5]]) as usize;
        if len <= bytes.len() - 6 {
            return &bytes[6..6 + len];
        }
    }
    bytes
}

fn extract_skipped_key_bytes(entry: &SkippedKeyEntry) -> Result<SensitiveKey> {
    let raw = match entry {
        SkippedKeyEntry::LegacyHex(s) => SensitiveBuffer(
            hex::decode(s.trim()).map_err(|e| Error::new(Status::InvalidArg, format!("Invalid skipped key hex: {}", e)))?,
        ),
        SkippedKeyEntry::Object(obj) => match &obj.key {
            SkippedKeyData::Hex(s) => SensitiveBuffer(
                hex::decode(s.trim()).map_err(|e| Error::new(Status::InvalidArg, format!("Invalid skipped key hex: {}", e)))?,
            ),
            SkippedKeyData::Bytes(b) => SensitiveBuffer(b.clone()),
            SkippedKeyData::ByteMap(m) => {
                let mut pairs: Vec<(usize, u8)> = m
                    .iter()
                    .filter_map(|(k, &v)| k.parse::<usize>().ok().map(|idx| (idx, v)))
                    .collect();
                pairs.sort_by_key(|(idx, _)| *idx);
                SensitiveBuffer(pairs.into_iter().map(|(_, v)| v).collect())
            }
        },
    };
    if raw.0.len() != 32 {
        return Err(Error::new(Status::InvalidArg, "Skipped key must be 32 bytes"));
    }
    let mut k = SensitiveKey([0u8; 32]);
    k.0.copy_from_slice(&raw.0);
    Ok(k)
}

fn clean_skipped_keys(state: &mut InternalRatchetState) {
    let now = current_epoch_ms();
    state.skipped_keys.retain(|_, entry| match entry {
        SkippedKeyEntry::Object(obj) => now - obj.timestamp <= SKIPPED_KEY_TTL_MS,
        SkippedKeyEntry::LegacyHex(_) => true,
    });

    if state.skipped_keys.len() > MAX_SKIPPED_KEYS {
        let mut keyed: Vec<(String, i64)> = state
            .skipped_keys
            .iter()
            .map(|(k, v)| {
                let ts = match v {
                    SkippedKeyEntry::Object(obj) => obj.timestamp,
                    SkippedKeyEntry::LegacyHex(_) => 0,
                };
                (k.clone(), ts)
            })
            .collect();
        keyed.sort_by_key(|(_, ts)| *ts);
        let to_remove = state.skipped_keys.len() - MAX_SKIPPED_KEYS;
        for (k, _) in keyed.into_iter().take(to_remove) {
            state.skipped_keys.remove(&k);
        }
    }
}

fn skip_message_keys(state: &mut InternalRatchetState, their_dh_pub: &str, until_index: u32) -> Result<()> {
    if their_dh_pub.is_empty() {
        return Ok(());
    }
    let recv_chain_hex = match &state.recv_chain_key {
        Some(s) if !s.is_empty() => s.clone(),
        _ => return Ok(()),
    };
    if (state.recv_index as u64) + (MAX_SKIP as u64) < (until_index as u64) {
        return Err(Error::new(Status::GenericFailure, "Too many messages skipped"));
    }

    let mut current_chain = decode_hex_32(&recv_chain_hex, "recvChainKey")?;
    let now = current_epoch_ms();
    while state.recv_index < until_index {
        let (msg_key, next_chain) = internal_kdf_chain_bytes(&current_chain.0)?;
        current_chain = next_chain;
        let dict_key = format!("{}:{}", their_dh_pub, state.recv_index);
        state.skipped_keys.insert(
            dict_key,
            SkippedKeyEntry::Object(SkippedKeyObject {
                key: SkippedKeyData::Hex(hex::encode(&msg_key.0)),
                timestamp: now,
            }),
        );
        state.recv_index += 1;
    }
    state.recv_chain_key = Some(hex::encode(&current_chain.0));
    clean_skipped_keys(state);
    Ok(())
}

fn dh_ratchet_step(state: &mut InternalRatchetState, their_dh_pub_hex: &str) -> Result<()> {
    state.prev_send_count = state.send_index;
    state.send_index = 0;
    state.recv_index = 0;
    state.their_dh_public = their_dh_pub_hex.to_string();

    let our_priv = decode_hex_32(&state.our_dh_private, "ourDHPrivate")?;
    let their_pub = decode_hex_32(their_dh_pub_hex, "theirDHPublic")?;
    let root_key = decode_hex_32(&state.root_key, "rootKey")?;

    let dh_recv = x25519_dh_bytes(&our_priv.0, &their_pub.0);
    let (root_after_recv, recv_chain) = internal_kdf_root_bytes(&root_key.0, &dh_recv.0)?;
    state.recv_chain_key = Some(hex::encode(&recv_chain.0));

    let mut rng = rand::thread_rng();
    let next_secret = StaticSecret::random_from_rng(&mut rng);
    let next_pub = PublicKey::from(&next_secret);
    let next_priv_bytes = SensitiveKey(next_secret.to_bytes());

    state.our_dh_private = hex::encode(&next_priv_bytes.0);
    state.our_dh_public = hex::encode(next_pub.as_bytes());

    let dh_send = x25519_dh_bytes(&next_priv_bytes.0, &their_pub.0);
    let (root_after_send, send_chain) = internal_kdf_root_bytes(&root_after_recv.0, &dh_send.0)?;
    state.root_key = hex::encode(&root_after_send.0);
    state.send_chain_key = Some(hex::encode(&send_chain.0));

    Ok(())
}

fn internal_decrypt_single_message(
    state: &mut InternalRatchetState,
    combined_hex: &str,
    index: u32,
    dh_public_key_hex: &str,
    prev_chain_count: Option<u32>,
    aad: &[u8],
) -> Option<String> {
    let combined = SensitiveBuffer(hex::decode(combined_hex.trim()).ok()?);
    if combined.0.len() < 28 {
        return None;
    }

    let nonce = Nonce::from_slice(&combined.0[0..12]);
    let payload_bytes = &combined.0[12..];

    clean_skipped_keys(state);
    let skipped_key_id = format!("{}:{}", dh_public_key_hex, index);
    if let Some(skipped_entry) = state.skipped_keys.remove(&skipped_key_id) {
        let msg_key = extract_skipped_key_bytes(&skipped_entry).ok()?;
        let cipher = Aes256Gcm::new_from_slice(&msg_key.0).ok()?;
        let decrypted = SensitiveBuffer(cipher.decrypt(nonce, Payload { msg: payload_bytes, aad }).ok()?);
        let unpadded = internal_unpad_message(&decrypted.0);
        return Some(String::from_utf8_lossy(unpadded).into_owned());
    }

    if dh_public_key_hex != state.their_dh_public {
        if let Some(prev_count) = prev_chain_count {
            let prev_pub = state.their_dh_public.clone();
            if skip_message_keys(state, &prev_pub, prev_count).is_err() {
                return None;
            }
        }
        if dh_ratchet_step(state, dh_public_key_hex).is_err() {
            return None;
        }
    }

    if index < state.recv_index {
        return None;
    }

    if skip_message_keys(state, dh_public_key_hex, index).is_err() {
        return None;
    }

    let recv_chain_hex = state.recv_chain_key.as_ref()?;
    let recv_chain = decode_hex_32(recv_chain_hex, "recvChainKey").ok()?;
    let (msg_key, next_chain) = internal_kdf_chain_bytes(&recv_chain.0).ok()?;
    state.recv_chain_key = Some(hex::encode(&next_chain.0));
    state.recv_index = index + 1;

    let cipher = Aes256Gcm::new_from_slice(&msg_key.0).ok()?;
    let decrypted = SensitiveBuffer(cipher.decrypt(nonce, Payload { msg: payload_bytes, aad }).ok()?);
    let unpadded = internal_unpad_message(&decrypted.0);
    Some(String::from_utf8_lossy(unpadded).into_owned())
}

#[napi]
pub fn rust_ratchet_init_symmetric(
    root_key_hex: String,
    our_dh_private_hex: String,
    our_dh_public_hex: String,
    their_dh_public_hex: String,
) -> Result<String> {
    let root_bytes = decode_hex_32(&root_key_hex, "rootKey")?;
    let salt = [0u8; 32];
    let mut okm = SensitiveBuffer(vec![0u8; 96]);
    internal_hkdf_sha256_expand(&salt, &root_bytes.0, HKDF_INFO_SYM_INIT, &mut okm.0)?;

    let mut master_root = SensitiveKey([0u8; 32]);
    let mut chain_a_to_b = SensitiveKey([0u8; 32]);
    let mut chain_b_to_a = SensitiveKey([0u8; 32]);
    master_root.0.copy_from_slice(&okm.0[0..32]);
    chain_a_to_b.0.copy_from_slice(&okm.0[32..64]);
    chain_b_to_a.0.copy_from_slice(&okm.0[64..96]);

    let is_initiator = our_dh_public_hex > their_dh_public_hex;
    let send_chain = if is_initiator { &chain_a_to_b.0 } else { &chain_b_to_a.0 };
    let recv_chain = if is_initiator { &chain_b_to_a.0 } else { &chain_a_to_b.0 };

    let state = InternalRatchetState {
        root_key: hex::encode(&master_root.0),
        send_chain_key: Some(hex::encode(send_chain)),
        recv_chain_key: Some(hex::encode(recv_chain)),
        send_index: 0,
        recv_index: 0,
        prev_send_count: 0,
        skipped_keys: HashMap::new(),
        our_dh_private: our_dh_private_hex,
        our_dh_public: our_dh_public_hex,
        their_dh_public: their_dh_public_hex,
    };

    serde_json::to_string(&state)
        .map_err(|e| Error::new(Status::GenericFailure, format!("State serialize failed: {}", e)))
}

#[napi]
pub fn rust_ratchet_encrypt(
    state_json: String,
    plaintext: String,
    associated_data: Option<Buffer>,
) -> Result<RustRatchetEncryptResult> {
    let mut state: InternalRatchetState = serde_json::from_str(&state_json)
        .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid ratchet state JSON: {}", e)))?;

    let send_chain_hex = state
        .send_chain_key
        .as_ref()
        .ok_or_else(|| Error::new(Status::GenericFailure, "No sending chain key available"))?
        .clone();

    let send_chain = decode_hex_32(&send_chain_hex, "sendChainKey")?;
    let index = state.send_index;
    let (msg_key, next_chain) = internal_kdf_chain_bytes(&send_chain.0)?;
    state.send_chain_key = Some(hex::encode(&next_chain.0));
    state.send_index = index + 1;

    let padded = SensitiveBuffer(internal_pad_message(plaintext.as_bytes()));
    let cipher = Aes256Gcm::new_from_slice(&msg_key.0)
        .map_err(|e| Error::new(Status::GenericFailure, format!("Invalid AES key: {}", e)))?;

    let mut nonce_bytes = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);
    let aad_slice: &[u8] = match associated_data.as_ref() {
        Some(buf) => buf.as_ref(),
        None => b"",
    };

    let encrypted = cipher
        .encrypt(nonce, Payload { msg: &padded.0, aad: aad_slice })
        .map_err(|e| Error::new(Status::GenericFailure, format!("Ratchet AES-GCM encrypt failed: {}", e)))?;

    let mut combined = Vec::with_capacity(12 + encrypted.len());
    combined.extend_from_slice(&nonce_bytes);
    combined.extend_from_slice(&encrypted);

    let dh_public_key = state.our_dh_public.clone();
    let prev_chain_count = state.prev_send_count;
    let next_state_json = serde_json::to_string(&state)
        .map_err(|e| Error::new(Status::GenericFailure, format!("State serialize failed: {}", e)))?;

    Ok(RustRatchetEncryptResult {
        ciphertext: hex::encode(combined),
        index,
        dh_public_key,
        prev_chain_count,
        state_json: next_state_json,
    })
}

#[napi]
pub fn rust_ratchet_decrypt_batch(
    state_json: String,
    items: Vec<RustRatchetDecryptItem>,
) -> Result<RustRatchetDecryptBatchResult> {
    let mut state: InternalRatchetState = serde_json::from_str(&state_json)
        .map_err(|e| Error::new(Status::InvalidArg, format!("Invalid ratchet state JSON: {}", e)))?;

    let mut plaintexts = Vec::with_capacity(items.len());
    for item in items {
        let aad: &[u8] = match item.associated_data.as_ref() {
            Some(buf) => buf.as_ref(),
            None => b"",
        };
        let dec = internal_decrypt_single_message(
            &mut state,
            &item.ciphertext,
            item.index,
            &item.dh_public_key,
            item.prev_chain_count,
            aad,
        );
        plaintexts.push(dec);
    }

    clean_skipped_keys(&mut state);
    let next_state_json = serde_json::to_string(&state)
        .map_err(|e| Error::new(Status::GenericFailure, format!("State serialize failed: {}", e)))?;

    Ok(RustRatchetDecryptBatchResult {
        plaintexts,
        state_json: next_state_json,
    })
}

#[napi]
pub fn rust_x3dh_initiator_secret(
    our_identity_priv_hex: String,
    our_ephemeral_priv_hex: String,
    their_identity_pub_hex: String,
    their_signed_prekey_pub_hex: String,
    their_one_time_prekey_pub_hex: Option<String>,
) -> Result<String> {
    let ik_priv = decode_hex_32(&our_identity_priv_hex, "ourIdentityPriv")?;
    let ek_priv = decode_hex_32(&our_ephemeral_priv_hex, "ourEphemeralPriv")?;
    let their_ik_pub = decode_hex_32(&their_identity_pub_hex, "theirIdentityPub")?;
    let their_spk_pub = decode_hex_32(&their_signed_prekey_pub_hex, "theirSignedPreKeyPub")?;

    let dh1 = x25519_dh_bytes(&ik_priv.0, &their_spk_pub.0);
    let dh2 = x25519_dh_bytes(&ek_priv.0, &their_ik_pub.0);
    let dh3 = x25519_dh_bytes(&ek_priv.0, &their_spk_pub.0);

    let mut ikm = SensitiveBuffer(Vec::with_capacity(128));
    ikm.0.extend_from_slice(&dh1.0);
    ikm.0.extend_from_slice(&dh2.0);
    ikm.0.extend_from_slice(&dh3.0);

    if let Some(opk_hex) = their_one_time_prekey_pub_hex {
        if !opk_hex.trim().is_empty() {
            let their_opk_pub = decode_hex_32(&opk_hex, "theirOneTimePreKeyPub")?;
            let dh4 = x25519_dh_bytes(&ek_priv.0, &their_opk_pub.0);
            ikm.0.extend_from_slice(&dh4.0);
        }
    }

    let salt = [0u8; 32];
    let mut okm = SensitiveKey([0u8; 32]);
    internal_hkdf_sha256_expand(&salt, &ikm.0, b"X3DH", &mut okm.0)?;
    Ok(hex::encode(&okm.0))
}

#[napi]
pub fn rust_x3dh_responder_secret(
    our_identity_priv_hex: String,
    our_signed_prekey_priv_hex: String,
    their_identity_pub_hex: String,
    their_ephemeral_pub_hex: String,
    our_one_time_prekey_priv_hex: Option<String>,
) -> Result<String> {
    let ik_priv = decode_hex_32(&our_identity_priv_hex, "ourIdentityPriv")?;
    let spk_priv = decode_hex_32(&our_signed_prekey_priv_hex, "ourSignedPreKeyPriv")?;
    let their_ik_pub = decode_hex_32(&their_identity_pub_hex, "theirIdentityPub")?;
    let their_ek_pub = decode_hex_32(&their_ephemeral_pub_hex, "theirEphemeralPub")?;

    let dh1 = x25519_dh_bytes(&spk_priv.0, &their_ik_pub.0);
    let dh2 = x25519_dh_bytes(&ik_priv.0, &their_ek_pub.0);
    let dh3 = x25519_dh_bytes(&spk_priv.0, &their_ek_pub.0);

    let mut ikm = SensitiveBuffer(Vec::with_capacity(128));
    ikm.0.extend_from_slice(&dh1.0);
    ikm.0.extend_from_slice(&dh2.0);
    ikm.0.extend_from_slice(&dh3.0);

    if let Some(opk_hex) = our_one_time_prekey_priv_hex {
        if !opk_hex.trim().is_empty() {
            let opk_priv = decode_hex_32(&opk_hex, "ourOneTimePreKeyPriv")?;
            let dh4 = x25519_dh_bytes(&opk_priv.0, &their_ek_pub.0);
            ikm.0.extend_from_slice(&dh4.0);
        }
    }

    let salt = [0u8; 32];
    let mut okm = SensitiveKey([0u8; 32]);
    internal_hkdf_sha256_expand(&salt, &ikm.0, b"X3DH", &mut okm.0)?;
    Ok(hex::encode(&okm.0))
}
