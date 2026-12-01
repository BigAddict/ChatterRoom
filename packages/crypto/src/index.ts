/**
 * @chatterroom/crypto
 *
 * End-to-end encryption utilities for ChatterRoom.
 * Uses the Web Crypto API (crypto.subtle) exclusively — no npm crypto libraries.
 *
 * @packageDocumentation
 */

export { generateECDHKeyPair, generateKeyPair, deriveSharedSecret } from './ecdh.js';
export { aesEncrypt, aesDecrypt, encrypt, decrypt, type AESEncryptedPayload } from './aes.js';
export * from './aesGcm.js';
export {
  deriveKey,
  deriveRoomKeyFromHash,
  exportPublicKey,
  importPublicKey,
  generateRoomKey,
  importRoomKey,
  exportRoomKey,
} from './keys.js';
export type { EncryptedMessage, KeyPair, RoomKey, SerializedKeyPair } from './types.js';
