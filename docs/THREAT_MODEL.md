# Threat Model & Security Boundaries

This document defines ChatterRoom's system assets, trust assumptions, adversary capabilities (what attackers **can** and **cannot** do), and residual risks. For cryptographic primitives and hardening details, see [docs/SECURITY.md](./SECURITY.md).

---

## 1. System Assets & Security Goals

| Asset | Sensitivity | Security Goal |
|---|---|---|
| **Message Plaintext** | High | Never exposed to the network, proxies, or relay server; readable only in-memory by room participants. |
| **Room Key (`#<key>`)** | High | Stays in the URL fragment and client memory; never transmitted in HTTP requests or WebSocket frames. |
| **ECDH Key Pairs** | High | Generated client-side via `crypto.subtle`; private keys remain non-exported in client memory. |
| **Room ID & Connection Metadata** | Low–Medium | Minimized; no user accounts, no IP logging, and room IDs are hashed in server logs (`room#<tag>`). |

---

## 2. Trust Assumptions

ChatterRoom's security guarantees rely on the following assumptions:

1. **Trusted Client Endpoint**: The user's operating system, browser, and browser extensions are free of malware, keyloggers, or DOM-scraping scripts.
2. **Trusted Web Crypto Runtime**: `window.crypto.subtle` and `crypto.getRandomValues` behave according to specification.
3. **Honest Frontend Delivery**: The web server or CDN serving the static client bundle delivers authentic, unmodified JavaScript. (A server that serves malicious JS can bypass any browser-based E2EE.)
4. **Confidential Out-of-Band Link Sharing**: Room links (`https://host/room/<id>#<key>`) are shared over a secure channel only with intended participants.
5. **TLS Deployment in Production**: Production traffic uses HTTPS/WSS so static assets and WebSocket connections are protected from active network injection.

---

## 3. Adversary Models

### A. Passive Network Adversary (ISP, Public Wi-Fi Eavesdropper, Network Tap)

- **Capabilities**: Can capture and inspect all packets traversing the wire between clients and the server.
- **What the Attacker CANNOT Do**:
  - Cannot read HTTP/WebSocket payloads under TLS (WSS).
  - Even if TLS were stripped or logged at a TLS-terminating proxy, cannot decrypt chat messages—payloads are independently encrypted end-to-end with **AES-256-GCM** using keys derived from the URL `#fragment` (which browsers never send over HTTP).
  - Cannot forge or modify ciphertext without failing GCM authentication tag verification.
- **What the Attacker CAN Do**:
  - Observe DNS queries, server IP/port, TLS SNI, connection timestamps, and approximate packet sizes/timing (traffic analysis).
- **Mitigations**: Enforce WSS (TLS 1.2/1.3) + HSTS (`Strict-Transport-Security`) and client-side AES-256-GCM with fresh 12-byte random IVs per message.

---

### B. Compromised or Malicious Relay Server

- **Capabilities**: Full access to WebSocket server memory, routing logic, `/health` metrics, and server logs; ability to drop, delay, replay, or inject WebSocket frames.
- **What the Attacker CANNOT Do**:
  - Cannot read room keys from HTTP requests or WebSocket traffic—URL `#fragment` keys never leave the client.
  - Cannot decrypt stored or in-flight message ciphertexts.
  - Cannot forge valid encrypted messages that pass AES-256-GCM authentication on clients.
  - Cannot recover historical conversations after sockets disconnect (no database or disk persistence).
- **What the Attacker CAN Do**:
  - Observe which connections belong to the same room, message counts, payload sizes, and timestamps.
  - Drop messages, disconnect clients, or replay previously captured ciphertext frames.
  - *(If the same compromised host also serves the frontend HTML/JS)* Serve modified JavaScript to exfiltrate plaintext or keys from newly loaded tabs.
- **Mitigations**:
  - Zero-knowledge relay design: server holds no decryption keys and persists no messages.
  - Salted per-process room hashing (`room#<tag>`) and no IP/room-ID logging reduce log exposure.
  - Frame schema validation and separate static-asset hosting / integrity checks reduce server-side attack surface.

---

### C. Compromised or Malicious Room Member

- **Capabilities**: Legitimate access to the room URL (`#<key>`) or control over a participating client's browser/endpoint.
- **What the Attacker CANNOT Do**:
  - Cannot access messages from *other* rooms whose `#<key>` they do not possess.
  - Cannot impersonate the server or extract server-side secrets (none exist).
- **What the Attacker CAN Do**:
  - Decrypt and read all messages sent while they hold the room key.
  - Leak plaintext, take screenshots, or forward the room URL (`#<key>`) to unauthorized third parties.
  - Send spam or abusive messages into the room (bounded by per-IP rate limits and 64 KB frame limits).
- **Mitigations**:
  - Share room links only over trusted, encrypted out-of-band channels.
  - Create a new room (generating a fresh room ID and `#<key>`) if a member or link is suspected of compromise—there is no room-kick mechanism because keys are shared via the link.

---

### D. Resource-Exhaustion Attacker (DoS)

- **Capabilities**: Opens many WebSocket connections or floods rooms with frames to exhaust relay memory, CPU, or bandwidth.
- **Mitigations**:
  - Per-IP message rate limit (`30` messages / `10 s`).
  - Frame size and shape validation (`64 KB` max).
  - **Room capacity cap** (`MAX_ROOM_PARTICIPANTS`, default `50`): bounds per-message fan-out and per-room memory. Extra sockets are closed with `4001`.
  - **Idle room reaper** (`ROOM_IDLE_TTL_MS`, default `5 min`): removes rooms whose members stopped answering heartbeats or never cleanly closed.
  - Heartbeat terminates sockets that miss a pong within `10 s`.
- **Not Yet Mitigated**: An attacker opening many *different* rooms from one IP (each under the cap, auto-answering pings). A global room cap and a per-IP connection cap are planned as a follow-up.

---

## 4. Protection Summary: What IS vs. What IS NOT Protected

| Scenario | Protected? | Notes |
|---|---|---|
| Passive ISP / Wi-Fi sniffing | **Yes** | Protected by WSS + AES-256-GCM. |
| Relay server database/log breach | **Yes** | No messages or keys are persisted; logs omit IPs and raw room IDs. |
| Relay server memory inspection | **Yes** | Server only sees ciphertext, never `#<key>`. |
| Message tampering in transit | **Yes** | AES-GCM authentication tag rejects altered payloads. |
| Compromised / untrusted room member | **No** | Possession of `#<key>` grants full read/write access to that room. |
| Compromised user device / malicious extension | **No** | Plaintext in the browser DOM is accessible to local malware. |
| Compromised frontend asset host | **No** | A host serving malicious JS can capture plaintext before encryption. |
| Traffic analysis (who talks when, payload size) | **No** | Relay sees active socket timing and frame lengths. |
| Replay / message-order manipulation by relay | **Partial** | Ciphertext cannot be forged, but an active relay can drop or reorder frames. |
| Post-compromise / forward secrecy on static link | **No** | Anyone who recorded traffic and later learns `#<key>` can decrypt it. |

---

## 5. Residual Risks & Non-Goals

- **Traffic Analysis**: Relay observes message count, payload sizes, and connection timestamps. It doesn't write client IPs or room IDs to logs (rooms are logged as salted, per-process `room#<tag>` hashes), and `/health` exposes only aggregate counts. Client IPs are held in memory only for rate limiting.
- **Endpoint Compromise**: If a user's machine or browser is compromised (malware, malicious extension, screen recording), plaintext in the DOM is readable.
- **Non-Goal — Identity & Account Authentication**: ChatterRoom intentionally avoids accounts, persistent identities, and long-term identity key directories to minimize metadata exposure.
