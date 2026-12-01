import { webcrypto } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decrypt, encrypt, aesDecrypt, aesEncrypt } from '../src/aes.js';

if (typeof globalThis.crypto === 'undefined') {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
}

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

const generateAesGcmKey = async (): Promise<CryptoKey> => {
  return crypto.subtle.generateKey(
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt'],
  );
};

describe('AES-256-GCM Encrypt/Decrypt (#7)', () => {
  it('exports encrypt and decrypt matching aesEncrypt and aesDecrypt', () => {
    expect(encrypt).toBe(aesEncrypt);
    expect(decrypt).toBe(aesDecrypt);
  });

  it('generates a random 12-byte IV returned as a base64 string', async () => {
    const key = await generateAesGcmKey();
    const data = encode('test IV properties');

    const payload1 = await encrypt(key, data);
    const payload2 = await encrypt(key, data);

    expect(typeof payload1.iv).toBe('string');
    expect(typeof payload1.ciphertext).toBe('string');

    // Decode base64 IV to check byte length
    const rawIv = Uint8Array.from(atob(payload1.iv), (c) => c.charCodeAt(0));
    expect(rawIv.byteLength).toBe(12);

    // IV must be randomly generated and unique per encryption
    expect(payload1.iv).not.toBe(payload2.iv);
    expect(payload1.ciphertext).not.toBe(payload2.ciphertext);
  });

  it('performs roundtrip encrypt and decrypt producing original plaintext', async () => {
    const key = await generateAesGcmKey();
    const message = 'Hello, this is a secret ChatterRoom message!';
    const plaintext = encode(message);

    const encrypted = await encrypt(key, plaintext);
    expect(encrypted.ciphertext).toBeTruthy();
    expect(encrypted.iv).toBeTruthy();

    const decrypted = await decrypt(key, encrypted);
    expect(decode(decrypted)).toBe(message);
  });

  it('handles UTF-8 multi-byte characters and emoji text properly', async () => {
    const key = await generateAesGcmKey();
    const testStrings = [
      '🏴‍☠️ Ahoy, Pirates of Devs! 🦜⚓️',
      'こんにちは世界 / 안녕하세요 / 你好世界',
      'Special chars: \n\t\r 🚀✨🔒',
      'Accented: Voilà, café, façade, über',
      'Math symbols: ∑(x) = ∫f(t)dt ⊕ ⊗',
    ];

    for (const text of testStrings) {
      const encrypted = await encrypt(key, encode(text));
      const decrypted = await decrypt(key, encrypted);
      expect(decode(decrypted)).toBe(text);
    }
  });

  it('handles empty plaintext roundtrip', async () => {
    const key = await generateAesGcmKey();
    const encrypted = await encrypt(key, encode(''));
    const decrypted = await decrypt(key, encrypted);
    expect(decode(decrypted)).toBe('');
  });

  it('handles large payloads (128 KB)', async () => {
    const key = await generateAesGcmKey();
    const largeText = 'ChatterRoom'.repeat(12_000);
    const encrypted = await encrypt(key, encode(largeText));
    const decrypted = await decrypt(key, encrypted);
    expect(decode(decrypted)).toBe(largeText);
  });

  it('rejects tampered ciphertext', async () => {
    const key = await generateAesGcmKey();
    const encrypted = await encrypt(key, encode('authenticated message'));

    const rawCiphertext = Uint8Array.from(atob(encrypted.ciphertext), (c) =>
      c.charCodeAt(0),
    );
    // Flip a bit in the ciphertext / auth tag
    rawCiphertext[rawCiphertext.length - 1] ^= 0x01;
    const tamperedBase64 = btoa(String.fromCharCode(...rawCiphertext));

    await expect(
      decrypt(key, { ...encrypted, ciphertext: tamperedBase64 }),
    ).rejects.toThrow();
  });

  it('rejects decryption with a different key', async () => {
    const key1 = await generateAesGcmKey();
    const key2 = await generateAesGcmKey();

    const encrypted = await encrypt(key1, encode('confidential'));
    await expect(decrypt(key2, encrypted)).rejects.toThrow();
  });
});
