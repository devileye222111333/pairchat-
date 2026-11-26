# PairChat plan

## Scope
PairChat is a browser-based private three-person conversation. It uses a server-backed username and password gate instead of collecting an email address, with exactly three durable account slots shared across devices: one owner and up to two guests. Conversation messages remain local to the current browser, while account hashes and sessions are stored in the managed database.

Custom notifications use a local in-app feed with unread counts, mark-read and clear controls, plus optional browser Notification API permission. The feed records join requests, owner decisions, guest session changes, and test alerts per authenticated account slot. Notification state is device-local, privacy-friendly, and does not send message content or telemetry to a third-party notification service.

Owner recovery uses a privately stored recovery email and a manual reset-link flow rather than a mail provider. A matching email creates a single-use token valid for 30 minutes; only the token hash is stored, and consuming it invalidates all active sessions. The UI lets the owner copy the generated link into an email manually. An isolated HTTP-level integration test exercises this flow with an in-memory database double, and the deployment build runs typechecking plus the complete test suite before each production build. On failure, an optional protected Slack-compatible webhook receives a concise stage, commit, and bounded output summary without changing the original failure status.

## Implementation
- Replace the starter page with one responsive chat workspace.
- Use React state for the shared login and active conversation, an HttpOnly server session cookie for cross-device access, and localStorage for message persistence.
- On first visit, let the owner create a username, password, and separate private recovery email; let the owner generate a one-time guest code for up to two guests. On later visits, require the existing username and password. Guest access never asks for an email address.
- Reject unknown owner enrollment after setup, require the guest code for unknown guest enrollment, and reject any new username after the three durable account slots are occupied with a clear private-room-full state.
- Treat unknown guest enrollment as a pending request: store only a password hash and username, show the request only to the authenticated owner, and require explicit approve/deny before creating the next available guest slot.
- Give the owner controls to revoke current guest sessions or remove guest accounts and free the guest slots for replacement requests.
- Seed a small, human-readable conversation so the first render communicates the product clearly.
- Let the user search the single conversation and send messages with Enter; Shift+Enter creates a new line.
- Keep the UI ready for a future server-backed version by keeping message records typed and isolated from presentation.
- Use the managed database for the three account slots, the hashed guest invite, and session records. Hash passwords with scrypt, hash bearer session tokens before storage, throttle public login attempts, and set Secure, HttpOnly, SameSite=None cookies.
- Consume password-reset tokens transactionally with a conditional one-row claim, and approve guest requests transactionally so the slot reservation and request status cannot split under concurrency.
- Keep local transcripts namespaced by authenticated slot, disable unused starter OAuth/admin surfaces, return explicit JSON errors for unknown API paths, and apply privacy/security response headers without blocking the embedded Preview.
- Persist notification preferences only in per-slot browser storage, show unread state from actual local messages, disable unsupported attachment actions honestly, and send a server-level `X-Robots-Tag` no-index policy.
- Serve the complete route set through `public/manus-routes.json`.
- Keep local message records, drafts, attachments, validation, and encrypted backup cryptography in `client/src/lib/localChat.ts`; use stable IDs, bounded record validation, inline data URLs capped at 1.5 MB per attachment, and separate authenticated-slot namespaces without adding file storage to the server. Images render previews and other files render download cards; authenticated WebSocket relay delivery carries the same bounded payload.
- Add an opt-in room voice call using browser WebRTC audio. The authenticated WebSocket relays only bounded offer, answer, ICE, and end-call signaling; microphone media remains peer-to-peer, is never written to the database or local transcript, and the UI exposes microphone mute and explicit end-call controls.
- Add an explicit current-location share action. The browser asks for permission only after the user taps the location control, rounds and validates coordinates, sends them as a local/encrypted-backup message through the authenticated room, and renders an OpenStreetMap link; no background location tracking is used.
- Let outgoing local messages be edited or explicitly deleted, let the user explicitly clear the local conversation, and persist drafts independently from the transcript so unfinished text survives reloads without crossing owner/guest slots.
- Export a slot-bound JSON envelope whose message payload is encrypted with a passphrase-derived AES-GCM key (PBKDF2-SHA-256); decrypt and validate imports in the browser and confirm before replacing local state.

## Design
### Considered directions
- **Quiet Signal** — warm paper neutrals, soft ink, and a single mint accent for a calm private-room feeling. Probability 0.07.
- **Night Relay** — dark graphite with electric lime markers and high-contrast bubbles for a more technical feel. Probability 0.04.
- **Editorial Inbox** — crisp white canvas, cobalt accents, and magazine-like labels for a sharper productivity tone. Probability 0.03.

### Chosen direction: Quiet Signal
- **Design Movement:** contemporary editorial utility with soft neo-brutalist edges and a calm private-room mood.
- **Core Principles:** privacy should be visible; message hierarchy should be effortless; controls should feel tactile; local-only behavior should be honest.
- **Color Philosophy:** warm off-white and ink create a paper-like canvas; muted sage marks presence and trust; deep plum gives sent messages a personal signature without becoming loud.
- **Layout Paradigm:** a split inbox-and-conversation workspace rather than a centered marketing layout; the active thread owns the visual weight.
- **Signature Elements:** rounded avatar tiles with monogram initials, small uppercase utility labels, and a mint privacy rail repeated in the inbox and composer.
- **Interaction Philosophy:** every action has a clear surface and immediate response; the composer remains the emotional center of the page.
- **Animation:** short 160–220ms fades and lifts only for hover, focus, and message entry; no looping decorative motion.
- **Typography System:** `DM Sans` for readable UI copy paired with `Space Grotesk` for compact labels and brand moments; generous line-height in messages.
- **Brand Essence:** a quiet, personal space for three people to stay close without noise. Personality: intimate, clear, grounded.
- **Brand Voice:** concise, warm, and transparent. Example lines: “Up to three people.” and “Messages stay on this device.”
- **Wordmark & Logo:** three rounded-square marks with a small connecting bridge, suggesting a small private room.
- **Signature Brand Color:** sage mint `#a7e8c3`, used only for privacy and presence cues.

## Project structure
- `client/src/pages/Home.tsx`: local chat state, seeded conversation, responsive workspace markup.
- `client/src/index.css`: Quiet Signal tokens, responsive layout, bubbles, composer, and states.
- `client/src/lib/localChat.ts`: browser-only message/draft persistence, stable IDs, record validation, and Web Crypto backup helpers.
- `client/src/lib/localChat.test.ts`: focused persistence, namespace, validation, and encrypted-backup tests.
- `client/src/App.tsx`: application shell and route registration.
- `client/public/manus-routes.json`: the page route manifest.
- `plan.md` and `TODO.md`: approved scope and outcome tracking.
