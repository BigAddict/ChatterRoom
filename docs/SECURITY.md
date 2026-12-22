# Cryptographic & Security Specifications

## 1. Cryptographic Primitives

All cryptographic operations run client-side using the browser's native **Web Crypto API (`crypto.subtle`)** via `@chatterroom/crypto`—no third-party JavaScript crypto libraries are used.

- **Symmetric Cipher**: **AES-256-GCM** (`crypto.subtle.encrypt` / `decrypt`) providing both confidentiality and authenticated integrity (128-bit GCM authentication tag).
- **Initialization Vector (IV)**: Fresh **12-byte (96-bit)** cryptographically random IV generated via `crypto.getRandomValues` for every encryption call.
- **Room Key Derivation**: **HKDF (SHA-256)** derives a non-extractable 256-bit `AES-GCM` `CryptoKey` from the room key material in the URL hash fragment (`deriveRoomKeyFromHash`).
- **Key Agreement**: **ECDH on NIST curve P-256** (`generateECDHKeyPair`, `deriveSharedSecret`) with non-extractable derived `AES-GCM` 256-bit shared keys (`['encrypt', 'decrypt']`).

## 2. Key Distribution & Ephemeral Storage Model

- **URL Fragment Transport**: Room keys live exclusively in the URL hash fragment (`https://host/room/<id>#<key>`). Browsers do not send URI fragments in HTTP requests, so keys never appear in HTTP server logs, reverse-proxy logs, or Referer headers.
- **Memory-Only Key Lifecycle**: Derived `CryptoKey` objects are marked `extractable: false` and reside solely in browser memory for the lifetime of the tab. Nothing is written to `localStorage`, `sessionStorage`, `IndexedDB`, or server databases.
- **Zero Server Persistence**: The WebSocket relay forwards encrypted payloads in memory to active room participants and never stores message history on disk or in a database.

## 3. Transport & Server Hardening

- **Transport Security**: Production deployments use **HTTPS / WSS (TLS)** to protect WebSocket frames and static assets against network interception and tampering.
- **Security Headers**: HTTP responses apply strict security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Strict-Transport-Security`, `Content-Security-Policy`, and `X-Powered-By` removal).
- **Payload & Abuse Controls**:
  - WebSocket frames are capped at **64 KB** and validated against a strict JSON schema.
  - Per-IP message rate limiting (**30 messages / 10 s**).
  - Room participant cap (`MAX_ROOM_PARTICIPANTS`, default `50`), heartbeat ping/pong reaping (`10 s` timeout), and idle room cleanup (`ROOM_IDLE_TTL_MS`, default `5 min`).
  - Privacy-preserving logs: room IDs are logged as salted per-process `room#<tag>` hashes and client IPs are not written to logs.

## 4. What IS Protected vs. What IS NOT Protected

| Security Property / Threat | Protected? | Mechanism / Explanation |
|---|---|---|
| Message confidentiality against network eavesdroppers | **Yes** | TLS (WSS) + client-side AES-256-GCM encryption |
| Message confidentiality against relay server | **Yes** | Server never receives URL `#fragment` keys; sees ciphertext only |
| Ciphertext tampering / bit-flipping in transit | **Yes** | AES-GCM authentication tag rejects modified payloads |
| Historical message recovery after room closes | **Yes** | Zero server-side message persistence; ephemeral in-memory keys |
| Traffic analysis / metadata (timing, size, count) | **No** | Relay observes connection timing, message frequency, and payload sizes |
| Malicious or compromised room participant | **No** | Anyone holding the room link can decrypt and re-share messages |
| Compromised client device / browser extension | **No** | Malware or malicious extensions can read plaintext from the DOM |
| Malicious server serving altered frontend JS | **No** | A compromised origin server could serve modified client code |
| Forward secrecy with static room-link keys | **No** | Recording ciphertext + later obtaining the URL hash allows decryption |

## 5. Trust Assumptions

1. **Client Endpoint & Browser**: The user's OS, browser, and installed extensions are not compromised and faithfully execute the Web Crypto API (`crypto.subtle`, `crypto.getRandomValues`).
2. **Frontend Integrity**: The static client bundle served to the browser has not been tampered with by a compromised host or CDN.
3. **Out-of-Band Link Sharing**: Participants share room URLs (including `#<key>`) over a confidential channel (e.g., encrypted messenger) and only with trusted peers.

See [docs/THREAT_MODEL.md](./THREAT_MODEL.md) for detailed adversary models and attack-surface analysis.
