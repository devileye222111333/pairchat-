# Cedar Chat Successor Architecture

## 1. Product direction

The successor should become a real cross-device private messenger for exactly two approved people while preserving Cedar Chat’s strongest properties:

- username/password access instead of email-based login;
- owner-controlled guest admission;
- no public discovery and no third account;
- neutral branding and no visible platform identity;
- message privacy stronger than ordinary server-side chat;
- reliable delivery across browsers and devices;
- a low-cost, small operational footprint.

The recommended direction is a **privacy hybrid**: the server coordinates identity, authorization, delivery, and encrypted ciphertext storage, but it must not be able to read message content or attachment contents.

## 2. Recommended architecture

Use a modular monolith rather than microservices:

```text
Browser A / Device A                    Browser B / Device B
        │                                        │
        ├── HTTPS REST API ─────────────────────┤
        ├── WebSocket realtime channel ─────────┤
        └── IndexedDB encrypted local cache ────┘
                         │
                 Cedar Chat API server
       ┌─────────────────┼──────────────────┐
       │                 │                  │
  Auth/session      Conversation API    Realtime hub
       │                 │                  │
       └──────────────┬──┴──────────────────┘
                      │
                MySQL-compatible DB
          metadata + ciphertext envelopes only
                      │
                Private object storage
             encrypted attachment blobs only
```

Keep the API, authorization rules, WebSocket hub, and background jobs in one deployable server initially. Split services only when scale or operational isolation proves necessary.

## 3. Trust and privacy model

### Server may know

- the two account slots and usernames;
- session and device identifiers;
- conversation membership;
- message IDs, ciphertext size, timestamps, delivery state, and ordering metadata;
- encrypted attachment sizes and content hashes;
- rate-limit and abuse-prevention data.

### Server must not know

- plaintext message content;
- plaintext attachment content;
- message search terms;
- the owner’s recovery email in logs or API responses;
- private encryption keys;
- message notification text.

The server remains a trusted authorization coordinator but not a trusted plaintext reader. This is a meaningful improvement over ordinary server-backed chat without claiming metadata-free communication.

## 4. Identity and account model

Retain Cedar Chat’s two durable slots:

```text
privateRoom
  id
  owner slot = 1
  guest slot = 2
  room state
  invite state

privateUsers
  slot
  username
  password hash
  account status
  created/last-login timestamps

privateSessions
  hashed bearer token
  slot
  device ID
  expiry/revocation timestamps
```

Add:

```text
devices
  id
  slot
  public encryption key
  signed device metadata
  createdAt
  lastSeenAt
  revokedAt

roomKeys
  room ID
  recipient slot/device ID
  encrypted room-key envelope
  key version
```

Normal login remains username/password. Passwords continue to use a slow password KDF such as scrypt or Argon2id. Sessions remain random bearer tokens stored only as hashes, with rotation on login and explicit revocation.

The recovery email remains separate from the login username. A password reset should invalidate sessions and require device re-verification before allowing a new device to decrypt historical messages.

## 5. End-to-end encryption design

Do not invent cryptography. Use a reviewed Web Crypto-compatible protocol or a well-maintained audited library.

A practical first version can use:

1. Each device generates an asymmetric identity key pair locally.
2. The public key is registered with the server after authenticated login.
3. The private key is stored in IndexedDB, protected by a locally derived key from a device passphrase or WebAuthn credential.
4. The room has a symmetric message key version.
5. The room key is wrapped separately for each approved device using an authenticated public-key envelope.
6. Each message is encrypted in the browser with an authenticated cipher such as AES-GCM or an approved modern protocol construction.
7. The server stores only the encrypted envelope, nonce, authentication tag, key version, sender device ID, and ordering metadata.

For a more mature release, use a standard asynchronous messaging protocol with ratcheting and forward secrecy rather than a static room key. The protocol choice must be documented with a threat model and security review before production use.

### Key lifecycle

- New device: authenticated owner/guest approval, public-key registration, and encrypted room-key delivery.
- Device removal: revoke the device and rotate the room key.
- Guest removal: revoke all guest devices, rotate the room key, and prevent the removed slot from decrypting future content.
- Password reset: revoke sessions, require device re-enrollment, and clearly explain whether historical encrypted content remains recoverable.
- Backup: optional encrypted key backup protected by a user-held recovery secret; never upload raw private keys.

## 6. Message and delivery model

Use an append-only message model with client-generated IDs for safe retries:

```text
messages
  id                 client-generated UUID
  roomId
  senderSlot
  senderDeviceId
  sequence
  ciphertext
  nonce
  keyVersion
  createdAt
  serverReceivedAt
  expiresAt nullable

messageReceipts
  messageId
  recipientSlot
  deliveredAt nullable
  readAt nullable

clientOutbox
  device-local queue of encrypted messages awaiting acknowledgement
```

### Send flow

1. Client encrypts the message locally.
2. Client writes it to the local outbox and UI immediately.
3. Client submits the ciphertext with an idempotency key equal to the client message ID.
4. Server authorizes the sender, validates room membership and key version, and atomically inserts the message if the ID is new.
5. Server acknowledges the message and emits a realtime event to the other device.
6. Recipient stores the ciphertext locally, decrypts it, and sends delivery/read receipts.
7. Reconnect logic requests messages after the last acknowledged sequence.

The server must never create duplicate messages when a client retries after a timeout.

## 7. Realtime and offline behavior

Use WebSockets for low-latency delivery with HTTPS polling fallback for constrained networks. The realtime channel carries event metadata and ciphertext, never plaintext.

Required connection behavior:

- exponential reconnect with jitter;
- heartbeat and server-side idle timeout;
- resume from the last acknowledged sequence;
- duplicate event suppression by message ID;
- outbox retry with bounded backoff;
- clear offline/connecting/synced indicators;
- no message loss when the browser is refreshed before acknowledgement.

Do not promise background notifications until a privacy-preserving notification strategy exists. Browser push payloads should contain only an opaque event ID, never message text.

## 8. Attachments

Attachments should be enabled only in the successor, not retrofitted into Cedar Chat’s local-only prototype.

Flow:

1. Browser encrypts the file locally with a random content key.
2. Browser uploads ciphertext to private object storage using a short-lived authorized upload URL.
3. Browser sends a small encrypted message envelope containing the object reference and encrypted content key.
4. Recipient downloads the ciphertext and decrypts locally.
5. Server enforces room membership, size limits, expiry, quotas, and deletion authorization without seeing plaintext.

Use resumable uploads for large files and client-side size/type validation. Do not rely on the file extension for safety.

## 9. API boundaries

Keep APIs explicit and small:

```text
POST   /api/private-auth/login
POST   /api/private-auth/logout
GET    /api/private-auth/me
POST   /api/private-auth/forgot-password
POST   /api/private-auth/reset-password

GET    /api/room
GET    /api/room/devices
POST   /api/room/devices
POST   /api/room/devices/:id/revoke
POST   /api/room/key-rotation

GET    /api/messages?after=<sequence>
POST   /api/messages
POST   /api/messages/:id/delivery
POST   /api/messages/:id/read

POST   /api/attachments/upload-intent
POST   /api/attachments/:id/complete
GET    /api/attachments/:id/download

GET    /api/health
```

Every state-changing endpoint should require the Cedar request marker, strict origin validation, authentication, room membership, and an idempotency key where retries are possible. Keep API 404 JSON responses separate from frontend SPA fallback.

## 10. Authorization rules

Centralize authorization in a small policy module instead of repeating checks in route handlers:

- `canAccessRoom(session, roomId)`
- `canManageGuest(session)`
- `canManageDevice(session, deviceId)`
- `canSendMessage(session, roomId)`
- `canReadMessageEnvelope(session, messageId)`
- `canUploadAttachment(session, roomId)`

All account, device, room-key, message, receipt, and attachment transitions should be transactionally safe. Continue using conditional updates and affected-row checks for one-time tokens, device revocation, guest approval, and message idempotency.

## 11. Storage and retention

Use the managed relational database for small structured records and private object storage for encrypted attachment blobs. Add retention controls:

- configurable message retention with a privacy-first default;
- attachment expiry and deletion;
- expired session cleanup;
- revoked-device cleanup after a defined period;
- no plaintext application logs;
- operational logs containing IDs and timing only.

Make deletion behavior explicit: deleting a local copy is not necessarily server deletion, and deleting server ciphertext may make offline recovery impossible.

## 12. Frontend architecture

Split the current large workspace into focused modules:

```text
client/src/
  auth/
    AuthGate.tsx
    authApi.ts
    sessionStore.ts
  crypto/
    deviceKeys.ts
    roomKeys.ts
    messageCrypto.ts
  chat/
    ChatWorkspace.tsx
    ConversationView.tsx
    Composer.tsx
    MessageBubble.tsx
    messageApi.ts
    realtime.ts
    outbox.ts
  devices/
    DeviceManager.tsx
  settings/
    PrivacySettings.tsx
    RecoverySettings.tsx
  storage/
    encryptedDb.ts
    migrations.ts
  pages/
    Home.tsx
    NotFound.tsx
```

Use IndexedDB rather than localStorage for encrypted message records, outbox state, device keys, drafts, and attachment metadata. Keep UI state separate from transport and crypto state.

## 13. Observability without surveillance

Collect only operational metrics needed to keep the service reliable:

- request latency and error class;
- WebSocket connection count and reconnect rate;
- queue depth and delivery delay;
- storage usage and failed uploads;
- database health.

Do not collect message text, search terms, notification bodies, contact graphs beyond the unavoidable two-person room relation, or behavioral analytics. Make analytics disabled by default for the successor and document every retained field.

## 14. Deployment shape

Initial production deployment:

- one Node/TypeScript application container;
- managed MySQL-compatible database;
- private object storage for encrypted blobs;
- WebSocket-capable HTTPS ingress;
- environment-provided secrets;
- automated check, test, build, migration, health check, and rollback steps.

Required production checks:

```bash
pnpm check
pnpm test
pnpm build
pnpm db:migrate --dry-run-or-equivalent
```

Use a separate migration job or startup lock so two overlapping deployments cannot apply the same migration concurrently. Health checks must not require authentication and must not expose database details.

## 15. Migration from Cedar Chat

Do not silently convert existing local plaintext records into server messages.

Phase 1 — foundation:

- preserve current login, guest approval, recovery, and two-slot rules;
- extract auth, room policy, and chat UI modules;
- replace localStorage message access with an IndexedDB abstraction;
- add device registration and key generation without syncing messages.

Phase 2 — encrypted sync:

- add room-key envelopes;
- add encrypted message API, idempotency, receipts, and WebSockets;
- add an explicit user action: “Import this device’s local conversation.”
- encrypt imported records locally before upload;
- retain a local-only fallback if the user declines sync.

Phase 3 — real-world features:

- encrypted attachments;
- device management and room-key rotation;
- offline outbox and reconnect recovery;
- encrypted export/backup;
- deletion and retention controls;
- accessibility and mobile browser testing.

## 16. Acceptance criteria for the successor

The successor is ready for a private beta when:

- exactly two accounts and approved devices are enforced under concurrent requests;
- no server endpoint or log contains plaintext message content;
- a message survives refresh, reconnect, and retry without duplication;
- both browsers receive new ciphertext and can decrypt it locally;
- revoked guest/device keys cannot decrypt newly rotated room content;
- reset, logout, guest removal, and key rotation behavior is documented and tested;
- attachments are encrypted before upload and cannot be downloaded by an unauthorized session;
- `/`, `/404`, unknown frontend routes, health, and unknown API paths behave intentionally;
- typecheck, tests, production build, migration checks, and deployment smoke tests pass;
- privacy claims in the UI and documentation match the actual implementation.
