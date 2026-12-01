import { webcrypto } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  aesDecrypt,
  aesEncrypt,
  exportRoomKey,
  generateRoomKey,
  importRoomKey,
} from '../src/index.js';

if (typeof globalThis.crypto === 'undefined') {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto });
}

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

describe('Room Key Generation from URL Hash (#8)', () => {
  it('generates a random 256-bit key as a base64url string', async () => {
    const keyString = await generateRoomKey();

    expect(typeof keyString).toBe('string');
    // 32 bytes in base64url (unpadded) is exactly 43 characters
    expect(keyString.length).toBe(43);
    // Base64url must not contain '+', '/', or '='
    expect(keyString).not.toMatch(/[+/=]/);
    expect(keyString).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('generates unique random room keys on subsequent calls', async () => {
    const key1 = await generateRoomKey();
    const key2 = await generateRoomKey();

    expect(key1).not.toBe(key2);
  });

  it('imports base64url room key string to an AES-GCM 256-bit CryptoKey', async () => {
    const keyString = await generateRoomKey();
    const cryptoKey = await importRoomKey(keyString);

    expect(cryptoKey).toBeDefined();
    expect(cryptoKey.type).toBe('secret');
    expect(cryptoKey.algorithm).toMatchObject({ name: 'AES-GCM', length: 256 });
    expect(cryptoKey.usages).toEqual(expect.arrayContaining(['encrypt', 'decrypt']));
  });

  it('roundtrips room key export and import', async () => {
    const originalKeyString = await generateRoomKey();
    const cryptoKey = await importRoomKey(originalKeyString);
    const exportedKeyString = await exportRoomKey(cryptoKey);

    expect(exportedKeyString).toBe(originalKeyString);
  });

  it('produces a CryptoKey that is usable for AES-GCM encryption and decryption', async () => {
    const keyString = await generateRoomKey();
    const aliceKey = await importRoomKey(keyString);
    const bobKey = await importRoomKey(keyString);

    const message = 'Secret message shared via URL hash key 🏴‍☠️';
    const encrypted = await aesEncrypt(aliceKey, encode(message));
    const decrypted = await aesDecrypt(bobKey, encrypted);

    expect(decode(decrypted)).toBe(message);
  });

  it('isolates rooms with different keys from decrypting each other', async () => {
    const roomKey1 = await importRoomKey(await generateRoomKey());
    const roomKey2 = await importRoomKey(await generateRoomKey());

    const encrypted = await aesEncrypt(roomKey1, encode('top secret'));
    await expect(aesDecrypt(roomKey2, encrypted)).rejects.toThrow();
  });

  it('throws an error if the base64url key has an invalid length', async () => {
    // 16 bytes (128 bits) instead of 32 bytes (256 bits)
    const shortKey = btoa('1234567890123456')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    await expect(importRoomKey(shortKey)).rejects.toThrow(
      /Invalid room key length: expected 32 bytes/,
    );
  });
});
