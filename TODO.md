# PairChat TODO

## Deliver private username and password access without email collection
- The app provides a username and password login instead of asking for an email address.
- During first owner setup only, the app collects a separate private recovery email; normal owner login and guest access still use username/password and do not require email.
- The owner creates the first username; the owner can generate a one-time guest code for up to two guests, and an unknown fourth username is rejected with “This private room is full.”
- A guest can submit a join request with the one-time code; the owner can approve or deny it before the guest account is created.
- Guest approval and request status changes run transactionally so concurrent approvals cannot occupy the remaining guest slots twice.
- The owner can sign out all existing guest sessions or remove existing guest accounts to free the guest slots for new approved requests.
- Passwords are hashed server-side with scrypt, session tokens are stored only as SHA-256 hashes, and the login session uses an HttpOnly Secure cookie.
- State-changing access requests require a Cedar Chat request header and same-host Origin when supplied; login attempts are throttled.
- Logout clears the shared server session, and the UI clearly distinguishes shared access from local message storage.

## Deliver privacy-friendly custom notifications
- The Bell control opens a custom notification center with a local feed, unread count, mark-read, and clear controls.
- The feed records new guest requests, approvals, denials, guest sign-outs, removals, and test alerts per authenticated account.
- The notification center supports quiet mode, optional desktop alerts, and a test alert.
- Quiet mode and desktop-alert preferences persist locally per authenticated account slot across reloads.
- Browser notification permission is requested only after the user enables desktop alerts.
- Alerts remain local to the current device and account slot; no third-party notification service receives message content.

## Deliver manual owner password recovery
- Owner login includes a **Forgot password?** option linked to the private recovery email.
- The recovery form generates a one-time reset link that expires after 30 minutes and can be copied into an email manually.
- The reset endpoint stores only a hash of the token, invalidates all existing sessions, and consumes the token after one use.
- No email provider or third-party mail service is connected.
- An isolated HTTP-level end-to-end test covers link creation, reset consumption, session invalidation, and token reuse rejection; the production build runs the full check/test suite before compiling the app.
- Reset-token consumption runs inside a database transaction with a conditional one-row claim, preventing concurrent reuse.
- If a validation or build stage fails, an optional protected Slack-compatible webhook receives a concise failure alert without changing the original pipeline exit status.

## Deliver a zero-cost local-only private chat experience
- PairChat is a browser-based prototype for a private three-person conversation.
- The app does not require a paid server, database, notification service, account system, or external API.
- Conversation messages are stored in the current browser's local storage under the authenticated slot's namespace.
- The interface clearly communicates that the prototype is local-only and that messages stay on this device.
- File and image attachments are kept inline as bounded data URLs, remain in browser-local transcripts and encrypted backups, and are relayed only through the authenticated WebSocket room; no server-side or third-party file storage is used.

## Deliver the private three-person conversation workspace
- The app centers on one private conversation shared by up to three participants.
- The conversation list shows the other participant, latest message preview, timestamp, and active/unread context.
- The dedicated chat view shows chronological incoming and outgoing message bubbles.
- Message timestamps are human-friendly.
- Sent messages include read status styling.

## Deliver private room voice calling
- The chat header provides an accessible voice-call button for the authenticated room.
- A call can connect the owner and available guests through browser WebRTC audio, with incoming-call accept and decline controls.
- The authenticated WebSocket carries only bounded call signaling; microphone audio is peer-to-peer and is not stored by Cedar Chat.
- Participants can mute their microphone or explicitly end the call, and calls clean up when a realtime session closes.

## Deliver privacy-preserving location sharing
- The composer provides an explicit Share current location action and requests browser permission only after the user selects it.
- Shared coordinates are bounded and validated, appear as an explicitly approximate location message, and can open in OpenStreetMap while active.
- The sender can choose a local expiry of 15 minutes, 1 hour, 4 hours, or never; expired cards hide coordinates and map links on that device.
- The sender can choose neighborhood, nearby, or detailed coordinate precision before sharing; the selected precision is relayed and shown honestly to recipients.
- Active location cards show a visible “Rounded before relay” privacy indicator alongside the approximate-location label.
- Each location message provides a local-only Clear here control and explains that other room members may retain their own local copy.
- Location messages use the existing authenticated realtime relay and local encrypted-backup path; there is no background tracking or server-side location history.

## Deliver the message composer interactions
- The composer includes a text input, send action, enabled attachment picker with a 1.5 MB limit, and mobile-friendly sizing.
- Sending a non-empty message adds it to the active conversation and persists it locally.
- Enter sends a message; Shift+Enter inserts a new line.
- Empty input cannot create a message.

## Deliver advanced local-only conversation controls and encrypted backups
- Every locally created message receives a stable unique identifier, and stored/imported message records are validated before use.
- Draft text persists in a browser-only namespace for the authenticated account slot and restores when that slot logs in again; owner and guest draft namespaces remain separate.
- The current participant can edit outgoing local messages, with an edited indicator, while incoming messages remain unchanged.
- The current participant can delete an outgoing local message only after an explicit confirmation.
- The current participant can clear the local conversation only after an explicit confirmation; an intentionally empty conversation remains empty after reload instead of reseeding.
- The conversation tools can export only an encrypted JSON backup using a user-provided passphrase, PBKDF2-SHA-256 key derivation, and AES-GCM encryption; plaintext message content is not written to the downloaded envelope.
- Imports decrypt and validate the backup structure, require the matching authenticated account slot, and explicitly confirm before replacing the current local conversation.
- Focused tests cover message persistence, empty-conversation reset, per-slot draft restoration, malformed-record rejection, and encrypted backup round-tripping with wrong-passphrase and wrong-slot rejection.

## Deliver responsive and resilient UI states
- Desktop layout uses a conversation rail alongside the active chat.
- Mobile layout allows switching between the conversation list and the active chat.
- Search handles the single conversation and shows a clear empty state when there is no match.
- The app includes a visible privacy/local-storage explanation and accessible labels for icon controls.

## Deliver route metadata and maintainable structure
- The root page is declared in `public/manus-routes.json`.
- The UI is implemented in focused React and CSS files rather than one oversized component.
- The project remains compatible with the initialized Webdev React/TypeScript toolchain.
- Server responses include an `X-Robots-Tag` no-index policy in addition to the client metadata and robots file.
