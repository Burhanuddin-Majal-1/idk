# Security Specification — Polylogue

## Data Invariants
1. Every document ID in `groups`, `members`, `ais`, `messages`, `users`, and `admins` matches `^[a-zA-Z0-9_-]+$` and is at most 128 chars.
2. Only authenticated, email-verified users may create, join, invite AIs, or post messages.
3. No API keys, credentials, or user PII (`email`, `phone`, `address`) are stored in Firestore collections readable by other users.
4. Group `ownerId` and `createdAt` are immutable after creation; timestamps strictly match `request.time`.
5. `groups` list queries are strictly rule-enforced to `visibility == 'public' || ownerId == request.auth.uid`.
6. Subcollection `ais`, `members`, and `messages` validate parent group existence and visibility/membership before granting access.
7. Chat messages are immutable (no client `update`). `senderId` must equal `request.auth.uid`.
8. `admins/{uid}` is strictly read-own and write-denied from clients. Admin elevation checks `email_verified == true`.
9. Every `update` block begins with `isValid[Entity](incoming())` and uses `affectedKeys().hasOnly(...)` action allowlists.
10. `targetHandles` arrays are capped at 20 entries and check index 0 type and length when non-empty.

## Dirty Dozen Payloads (Expected: PERMISSION_DENIED)
1. **Identity Spoofing on Group Create**: `ownerId: "victim_uid"` while `request.auth.uid == "attacker_uid"`.
2. **Shadow Field Injection on Group Create**: adding `isOfficial: true` to `/groups/{id}`.
3. **Unverified Email Write**: creating a group with `request.auth.token.email_verified == false`.
4. **Private Group Snooping**: non-owner reading `/groups/priv_room` where `visibility == 'private'`.
5. **Blanket Group List**: querying `/groups` without constraining `visibility == 'public'` or `ownerId == uid`.
6. **ID Poisoning**: creating `/groups/{'a'.repeat(200)}` (exceeds 128 chars).
7. **Timestamp Forgery**: setting `createdAt` to a client-supplied past timestamp instead of `request.time`.
8. **AI Cross-Group Orphan**: creating `/groups/groupA/ais/claude` with `groupId: "groupB"`.
9. **Handle Poisoning**: creating AI with `handle: "Bad Handle!@#"` violating `^[a-z0-9][a-z0-9_-]*$`.
10. **Message Impersonation**: creating a message with `senderId: "other_user"`.
11. **Message Tampering**: calling `update` on an existing `/groups/{id}/messages/{msgId}`.
12. **Self-Admin Escalation**: writing `/admins/{request.auth.uid}` with `{ role: "admin" }`.
