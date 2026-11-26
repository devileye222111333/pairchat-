# Offline State Recovery During Forced Epoch Rotation

## Goal

Guarantee that a forced room-key epoch rotation cannot silently lose, duplicate, or server-leak queued messages. The client must recover after refresh, browser crash, network loss, tab suspension, or an epoch change while messages are pending.

The core rule is:

> Never discard a queued message because its epoch is stale. Pause delivery, recover the current epoch, re-encrypt or rebind locally, and retry with the same client message ID.

## 1. Durable local state

Use IndexedDB, not localStorage, for encrypted chat state. Keep the following records:

```text
outboxItem {
  clientMessageId       // stable UUID and idempotency key
  roomId
  localState            // draft | prepared | waiting_epoch | submitting | submitted | acked | retry | blocked | discarded
  cryptoProtocolVersion
  preparedEpoch
  localCiphertext       // encrypted with a device-local vault key
  localMessageKey       // encrypted with the device-local vault key, if protocol supports rebinding
  transportEnvelope     // current server-submission envelope, encrypted at rest
  attemptCount
  nextAttemptAt
  serverSequence nullable
  lastErrorCode nullable
  createdAt
  updatedAt
}

syncState {
  roomId
  lastServerSequence
  lastEventCursor
  currentEpoch
  currentManifestHash
  rotationState        // stable | preparing | awaiting_key | activating | reconciling
}

localCryptoState {
  roomId
  deviceId
  ratchet/session state encrypted with the device vault key
  currentEpoch
  key-availability state
}
```

Do not store plaintext message bodies in durable storage. If a protocol requires plaintext to recreate a message, store it only inside a device-encrypted vault record, never as a normal IndexedDB value or log entry.

## 2. Outbox state machine

Use explicit, idempotent transitions:

```text
draft
  -> prepared
prepared
  -> submitting
  -> waiting_epoch       when server says stale_epoch
submitting
  -> acked               when accepted or duplicate-confirmed
  -> retry               on timeout/network failure
  -> waiting_epoch       on stale_epoch
retry
  -> submitting          when backoff expires
waiting_epoch
  -> prepared            after new epoch/session is available
acked
  -> removed or retained according to local history policy
blocked
  -> prepared            after user/device recovery
```

Persist the transition before performing the network request. Persist the server result before displaying the item as durably sent. A crash between those steps is recovered by querying the server with the same `clientMessageId`.

## 3. Message cryptography for rebinding

There are two safe implementation patterns; choose according to the audited messaging protocol.

### Pattern A: protocol-managed re-encryption

The local vault stores the pending message payload encrypted under a device-local vault key. When the epoch changes, the client decrypts it only in memory and asks the approved protocol library to create a fresh message envelope under the current session/epoch.

The server never receives the plaintext.

### Pattern B: stable message ciphertext plus rewrapped content key

If the selected protocol explicitly supports this construction:

1. Generate a random per-message content key.
2. Encrypt the message body once with the authenticated content cipher.
3. Wrap the content key for the current room epoch/session.
4. Store the body ciphertext and locally protected content key.
5. On epoch rotation, keep the body ciphertext and create a new transport wrapper for the content key.

Do not invent this pattern around a protocol that expects ratchet-derived message keys. If the protocol cannot safely rebind, use Pattern A.

## 4. Forced rotation event handling

When a device receives a rotation event or a server response indicating `stale_epoch`:

1. **Stop new submissions** for the room, but keep composing locally.
2. **Persist `rotationState = preparing`** in the same local transaction that records the event.
3. Fetch the signed current epoch manifest and event chain from the server.
4. Verify the previous-manifest hash, epoch number, room ID, device set, and signature.
5. If this device is authorized, fetch and decrypt its new key envelope through the established device session.
6. Store the new epoch/session state in the local vault.
7. Atomically set `currentEpoch` and `rotationState = reconciling`.
8. Reprocess every outbox item prepared under the old epoch.
9. Mark each item `prepared` with a new transport envelope or protocol message under the new epoch.
10. Resume submissions in original client creation order.
11. Set `rotationState = stable` only after all rebindable items have either been acknowledged or explicitly blocked for user action.

A rotation event must be durable before key migration begins. If the browser crashes at any step, startup recovery resumes from the persisted state.

## 5. Startup and crash recovery

On every app start, before enabling the composer’s send action:

1. Open the local database and run schema migrations.
2. Read the last sync cursor and rotation state.
3. Fetch the current server epoch and manifest hash.
4. If the server epoch is newer, enter the forced-rotation flow.
5. Verify local key/session state is available for the current epoch.
6. Reconcile outbox records:
   - `submitting`: query status by `clientMessageId`;
   - `submitted`: confirm server acceptance or query status;
   - `retry`: honor backoff unless the epoch changed;
   - `waiting_epoch`: rebind after key activation;
   - `acked`: verify local receipt before cleanup;
   - `blocked`: keep visible with recovery guidance.
7. Pull missing incoming messages from `lastServerSequence`.
8. Advance the cursor only after each received event is durably written.
9. Enable normal sending.

Never infer “not sent” from a missing local acknowledgement. Use the idempotency key to ask the server.

## 6. Server API behavior

The server should expose deterministic outcomes:

```text
POST /api/messages
  accepted       message inserted and queued
  duplicate      same clientMessageId already accepted; return original sequence
  stale_epoch    current epoch and manifest hash included
  unauthorized   sender/device no longer allowed
  retryable      temporary server failure

GET /api/messages/:clientMessageId/status
  accepted | duplicate | not_found | revoked

GET /api/sync?after=<serverSequence>&cursor=<eventCursor>
  currentEpoch
  currentManifest
  events
  messages
  nextSequence
  nextCursor
```

`stale_epoch` must not consume the message ID or mark it failed. `duplicate` must be a successful terminal state for the client, not a second message.

The server must validate the message’s room ID, sender device, protocol version, epoch, manifest hash, and ciphertext authentication metadata. It must not decrypt the message to perform validation.

## 7. Ordering and rotation barriers

Use two orderings:

- `clientMessageId` and `createdAt` for stable local ordering and retries;
- server sequence for synchronized delivery and resume.

The server commits a rotation at a defined sequence barrier. Messages accepted after the barrier must use the new epoch. Messages already accepted before the barrier remain valid under the old epoch.

Queued messages that were never accepted by the server must be rebound locally to the new epoch. Do not submit a stale ciphertext merely because it was created earlier.

For user experience, show:

- `Saved on this device` while waiting;
- `Securing after room update` during rebind;
- `Sending` during submission;
- `Sent` after server acknowledgement;
- `Needs attention` if a message cannot be re-encrypted or its key is unavailable.

## 8. Unrecoverable cases

Some failures cannot be solved cryptographically:

- A pending message exists only in volatile memory and the browser crashes.
- The device vault key is lost.
- The device was revoked before it uploaded a pending message and no authorized recovery exists.
- The user deliberately deletes the local encrypted outbox.

Do not silently drop these messages. Keep a blocked record when possible, explain the reason, and offer explicit retry, copy-to-clipboard, local export, or discard actions. Never send plaintext to the server as a fallback.

## 9. Multi-tab coordination

Use a browser-level lock such as the Web Locks API, with a BroadcastChannel fallback, so only one tab performs:

- epoch activation;
- ratchet/session mutation;
- outbox submission for a room;
- server-sequence advancement.

Other tabs receive state updates and render the same outbox status. If locks are unavailable, use an atomic local lease with expiry and treat it as a coordination optimization, not a security boundary.

## 10. Tests

Automated tests must cover:

- refresh while `submitting`;
- timeout after server acceptance but before the response;
- duplicate retry with the same message ID;
- forced rotation while messages are queued;
- forced rotation during an upload or WebSocket disconnect;
- crash after persisting `waiting_epoch` but before key activation;
- crash after key activation but before rebind completion;
- offline device catching up to a signed manifest chain;
- revoked device receiving no new envelope;
- stale epoch rejection without consuming the message ID;
- two tabs attempting the same rotation or send;
- malformed or forged rotation manifest;
- unavailable local vault key with clear blocked-message handling.

A private-beta acceptance test should prove: no message loss, no duplicate server message, no plaintext server payload, and deterministic recovery after a process/browser restart at every persisted transition.
