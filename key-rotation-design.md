# End-to-End Encryption Key Rotation Design

## Recommendation

Use two layers rather than a single shared room password:

1. **Pairwise device sessions** based on an established audited protocol for encrypting key deliveries and, ideally, message traffic with forward secrecy.
2. **Versioned room-key epochs** for authorization boundaries such as guest removal, device revocation, password reset, and membership changes.

Do not implement a custom cryptographic protocol. Select a maintained implementation of Signal-style sessions or MLS that supports the browser/runtime targets, then use the lifecycle below around it.

## Cryptographic objects

Each device has:

- a long-term identity signing key pair generated locally;
- signed prekeys and one-time prekeys for asynchronous session setup;
- a device ID and public-key bundle registered with the server;
- a local private-key vault protected by a device passphrase, WebAuthn credential, or platform keystore;
- a pairwise session with every other active device in the room.

The room has an epoch record:

```text
RoomEpoch {
  roomId
  epoch: integer
  epochSecret: never sent to the server in plaintext
  previousEpochHash
  activeDeviceSetHash
  createdByDeviceId
  createdAt
}
```

The server stores only encrypted key envelopes, hashes, signatures, and metadata:

```text
RoomKeyEnvelope {
  roomId
  epoch
  recipientDeviceId
  encryptedEpochSecret
  senderDeviceId
  protocolVersion
  manifestSignature
}
```

The plaintext `epochSecret` exists only in authorized device memory/storage.

## What rotation can and cannot do

Rotation prevents a removed or revoked device from decrypting **future** content. It cannot erase plaintext that a device already received or prevent screenshots/copies. Communicate this limitation clearly.

A new epoch does not replace message-level forward secrecy. For mature protection, messages should use the selected ratchet/MLS session and include the current room epoch as associated metadata.

## Rotation triggers

Rotate immediately when:

- the guest is removed;
- a device is revoked;
- a device is reported compromised;
- the owner resets access and existing devices must be re-enrolled;
- a user adds or removes one of their devices;
- the approved membership/device set changes;
- a key-verification or device-integrity event requires distrust.

Optional periodic rotation can limit the lifetime of an epoch, but it must not be used as a substitute for event-triggered rotation. Do not rotate on every message unless the selected protocol specifically manages that ratchet.

## Normal rotation flow

### 1. Prepare the device set

The server returns the current authorized device list and its version. The initiating device verifies that it has a valid session and is still an active member.

The client computes:

```text
activeDeviceSetHash = hash(sorted(active device IDs + public-key fingerprints))
previousEpochHash = hash(current epoch manifest)
newEpoch = currentEpoch + 1
```

The server must not accept an initiator-supplied membership list as authority. It recomputes the authorized set inside the transaction.

### 2. Generate the new secret locally

The initiating device generates a fresh random 256-bit epoch secret using a platform CSPRNG. Never derive it from a password, username, old epoch secret, timestamp, or predictable identifier.

The client creates a signed manifest containing:

```text
roomId
newEpoch
previousEpochHash
activeDeviceSetHash
createdByDeviceId
protocolVersion
```

The private identity key signs the manifest. The epoch secret is encrypted separately to every active recipient device using the established pairwise session.

### 3. Commit the epoch atomically

Submit a rotation request with the manifest and envelopes. The server performs one transaction:

1. authenticate the initiating session;
2. verify the initiator is still an active room member;
3. lock or conditionally read the current room epoch;
4. require `currentEpoch = newEpoch - 1`;
5. recompute the active device set and compare its hash;
6. verify the initiating device signature;
7. verify there is one valid envelope for every active device;
8. insert the new epoch manifest and envelopes;
9. mark the previous epoch as superseded for future sends;
10. enqueue a rotation event for active devices.

Use a unique constraint on `(roomId, epoch)` and an affected-row/compare-and-swap check. A retry of the same client rotation ID must return the existing result, not create another epoch.

The server may store:

```text
roomEpochs(roomId, epoch, manifest, manifestHash, createdByDeviceId, createdAt)
roomKeyEnvelopes(roomId, epoch, recipientDeviceId, ciphertext, signature)
```

It must reject partial manifests. If any envelope is missing or invalid, the whole transaction fails.

### 4. Activate on clients

The initiating device stores the new epoch secret in its protected local vault and marks the epoch active only after the server acknowledges the committed manifest.

Other devices:

1. receive the rotation event;
2. verify the manifest signature and previous-epoch link;
3. verify they are the intended recipient;
4. decrypt their envelope through the pairwise session;
5. verify the envelope’s epoch and manifest hash;
6. store the new secret locally;
7. acknowledge `key_received`.

A device must not send messages using a new epoch until it has the corresponding secret. The server should permit a short transition state so a temporarily offline device can catch up, but must not deliver new ciphertext to a device that lacks authorization.

## Sending messages during rotation

Use an epoch barrier:

- messages accepted before the committed rotation use the previous epoch/protocol state;
- messages accepted after the rotation must reference the new epoch;
- the server rejects a message whose epoch is not current or within an explicitly supported transition window;
- the client queues messages locally while it is waiting for the new epoch.

Message associated data should bind the ciphertext to:

```text
roomId
messageId
senderDeviceId
roomEpoch
protocolVersion
```

Use a unique nonce for every encryption under a key. The client-generated message ID must be the idempotency key.

## Guest removal flow

Guest removal is a coupled authorization and cryptographic operation:

1. owner authenticates and requests removal;
2. server transaction revokes guest sessions and guest devices;
3. server marks the guest inactive and commits the membership change;
4. an authorized owner device creates the next epoch for the owner’s remaining devices;
5. server accepts the epoch only if the active device set excludes all revoked guest devices;
6. all future messages require the new epoch;
7. guest devices may retain old ciphertext but cannot obtain the new epoch secret.

If the owner has no online device capable of rotation, the server should place the room in `rotation_required` state and block new sends rather than silently continuing with the compromised epoch.

## New-device enrollment

A new device must not receive the current room secret merely because it knows the username and password.

Recommended flow:

1. new device authenticates and generates its identity key locally;
2. server marks it `pending`;
3. an existing authorized device displays a short verification code or QR payload;
4. existing device verifies the new device fingerprint out of band or through a user confirmation;
5. existing device establishes a pairwise session and sends the current epoch secret encrypted to the new device;
6. server changes the device to `active` only after approval;
7. the next rotation includes the new device in the active set.

For owner recovery when no existing device is available, require an explicit encrypted-key-backup flow or accept that old encrypted history cannot be recovered. Do not pretend a password reset can recreate private keys.

## Device revocation and compromise

Revocation must be immediate at the authorization layer and followed by rotation:

1. mark the device revoked transactionally;
2. invalidate its sessions;
3. stop delivering new events and envelopes to it;
4. rotate the room epoch without it;
5. notify remaining devices using non-sensitive metadata;
6. retain the revocation event in the audit trail.

If the server cannot prove that the active device set excludes the revoked device, block rotation completion and fail closed.

## Offline and failure handling

### Initiator disconnects before commit

The client keeps the proposed epoch and encrypted envelopes locally with a rotation ID. It may retry. The server either returns the committed result for that rotation ID or rejects it as stale.

### Server commits but initiator misses the response

The client fetches the current epoch by manifest hash or rotation ID. It must not create a second epoch merely because the acknowledgement was lost.

### Recipient is offline

Store its encrypted envelope until expiry/acknowledgement. Do not expose the epoch secret through a server-readable fallback. If a device is revoked while offline, delete or invalidate its pending envelope before the next epoch is committed.

### Conflicting initiators

Only one epoch may win through compare-and-swap on `(roomId, currentEpoch)`. Losing clients fetch the winner, verify the manifest chain, merge their pending membership action if still valid, and retry with a new epoch only when authorized.

## Verification and transparency

For a high-safety product, display device fingerprints or a safety number for the two participants. Users should be able to mark a device as verified and receive a warning if its public identity key changes.

The server should expose a signed, hash-linked epoch manifest history. Clients verify:

- each manifest links to the previous hash;
- epoch numbers never skip unexpectedly;
- active device set hashes match server-authorized devices;
- the same device does not appear with conflicting public keys without an explicit key-change event.

This reduces silent server equivocation, although it does not eliminate all metadata or endpoint compromise.

## Testing requirements

Test with a deterministic cryptographic test adapter in unit tests and real browser-compatible crypto in integration tests:

- old guest device cannot decrypt post-removal messages;
- revoked device cannot receive a new envelope;
- every active device receives exactly one valid envelope;
- duplicate rotation requests are idempotent;
- concurrent rotations produce one committed next epoch;
- stale manifests are rejected;
- missing or forged envelopes fail the transaction;
- offline recipients catch up correctly;
- lost acknowledgements do not create duplicate epochs;
- messages cannot cross room, sender, epoch, or protocol associated-data boundaries;
- password reset requires device re-enrollment and follows documented history-recovery behavior;
- previously delivered plaintext remains acknowledged as unrecoverable after revocation.

## Rollout order

1. Introduce device identities and public-key registration without message sync.
2. Add pairwise session establishment and encrypted room-key envelopes.
3. Add epoch manifests, compare-and-swap rotation, revocation, and device approval.
4. Bind new encrypted messages to epoch metadata and add reconnect/outbox behavior.
5. Add key verification, encrypted backups, and formal protocol/security review.
6. Enable encrypted attachments only after the message/key lifecycle is stable.
