# Blackwing Station 2 — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: All unspecified Firestore paths deny read and write (`allow read, write: if false;`).
2. **Owner & Verified Email Gate**: Only an authenticated, email-verified user (`request.auth != null && request.auth.token.email_verified == true`) matching both the path wildcard `ownerUid == request.auth.uid` and the authorized Station 2 owner (`matthewgordy5678@gmail.com`) or an explicit `/admins/{uid}` document may access `/station2/{ownerUid}` and its subcollections.
3. **Master Gate Relational Sync**: Every subcollection write (`blockers`, `approvals`, `agentMessages`, `projectHistory`) validates that the parent `/station2/{ownerUid}` document exists via `exists()` and enforces `incoming().ownerId == ownerUid == request.auth.uid`.
4. **Immutable Audit & Timestamps**: `ownerId` and `createdAt` are strictly immutable on updates; `createdAt == request.time` on create and `updatedAt == request.time` on update. `projectHistory` entries are append-only (no client update/delete).
5. **Strict Key & Size Bounds**: Every document enforces `keys().hasAll(...) && keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, `isValidId()` on single-document path IDs, and explicit `.size()` ceilings on all strings.

## 2. The "Dirty Dozen" Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated read** of `/station2/{ownerUid}`.
2. **Unverified email spoofing**: `request.auth.token.email == 'matthewgordy5678@gmail.com'` with `email_verified: false`.
3. **Cross-user access**: Authenticated user `uid-B` attempting to read/write `/station2/uid-A`.
4. **Identity spoofing**: Creating `/station2/{ownerUid}/blockers/blk-1` with `ownerId: "someone-else"`.
5. **Shadow field injection**: Creating `Station2Profile` with extra ghost field `isAdmin: true`.
6. **ID poisoning**: Document ID containing illegal characters or exceeding 128 characters (`../escape` or 200-char string).
7. **Value poisoning / oversized payload**: Blocker `notes` exceeding 2,000 characters or invalid `status: "HACKED"`.
8. **Timestamp forgery**: Setting `createdAt` to a client-chosen past timestamp instead of `request.time`.
9. **Immutable field mutation**: Updating `createdAt` or `ownerId` on an existing `Station2Blocker`.
10. **Orphaned subcollection write**: Creating a blocker or approval when parent `/station2/{ownerUid}` does not exist.
11. **History tampering**: Updating or deleting an immutable `projectHistory` audit document.
12. **Blanket query scraping**: Running an unauthenticated or non-owner `list` query against `blockers`, `approvals`, or `agentMessages`.
