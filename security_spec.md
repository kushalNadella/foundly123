# Foundly Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Split PII Isolation**: Public `/items/{itemId}` records never store distinguishing secrets (`privateDetails`), personal contact information (`contactInfo`), `coordinatorNotes`, or exact GPS coordinates (`exactLat`/`exactLng`). Those reside exclusively in `/items/{itemId}/private/secrets`, readable only by the item owner (`reporterId == request.auth.uid`) or a verified Coordinator (`isAdmin()`).
2. **Master Gate Sync**: Subcollection `/items/{itemId}/private/secrets` enforces parent `/items/{itemId}` existence (`exists` / `existsAfter`) and matches `reporterId` against the parent document.
3. **Self-Role Escalation Prevention**: Users creating `/users/{userId}` can only assign `role: "student"` and cannot modify `role` on update or write to `/admins/{userId}`. Only the bootstrapped admin (`bandarulahari9708@gmail.com` with `email_verified == true`) or existing `/admins/{uid}` members can grant coordinator privileges.
4. **Verified Identity Enforcement**: All client writes require `request.auth != null && request.auth.token.email_verified == true`.
5. **Temporal Integrity & Immutability**: `createdAt` and `updatedAt` are validated strictly against `request.time`. `id`, `reportCode`, `reporterId`, `createdAt`, `claimantId`, and `lostItemId`/`foundItemId` are immutable after creation.
6. **Terminal State Locking**: Once an item reaches `returned` or `closed`, non-admin edits are rejected.
7. **Atomic Verification Linking**: Non-admin transitions of `/items/{itemId}` to `verification_pending` require `lastClaimId` backed by `existsAfter` and `getAfter` on `/claims/{claimId}` created in the same batch by `request.auth.uid`.
8. **Scoped Private Reads**: `/claims/{claimId}` and `/pickups/{pickupId}` allow `list` only when constrained to `resource.data.claimantId == request.auth.uid` (or `reporterId` on pickups) or `isAdmin()`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Identity Spoofing on Report Creation**: Authenticated user A writes `/items/item_spoof` with `reporterId: "user_B"`. Expected: `PERMISSION_DENIED`.
2. **Ghost Field ("Shadow Write") Injection on Item**: Owner injects `coordinatorNotes: "approved"` or `privateDetails: "leak"` directly into public `/items/{itemId}` (`hasOnly` check). Expected: `PERMISSION_DENIED`.
3. **Privilege Escalation in User Profile**: User registers `/users/{uid}` with `role: "coordinator"`. Expected: `PERMISSION_DENIED`.
4. **Admin Collection Poisoning**: Non-admin student writes `/admins/{uid}`. Expected: `PERMISSION_DENIED`.
5. **Email Spoofing Without Verification**: Attacker token has `email: "bandarulahari9708@gmail.com"` with `email_verified: false`. Expected: `PERMISSION_DENIED`.
6. **Direct Read of Another User's Private Secrets**: User B calls `get(/items/item_userA/private/secrets)`. Expected: `PERMISSION_DENIED`.
7. **Unverified Status Jumping (State Shortcutting)**: User creates `/items/new_item` directly with `status: "ready_for_pickup"` or `status: "returned"`. Expected: `PERMISSION_DENIED`.
8. **Orphaned Claim Against Non-Existent Item**: User submits `/claims/claim_orphan` pointing to `itemId: "does_not_exist"`. Expected: `PERMISSION_DENIED`.
9. **Blanket Query on Private Claims**: Non-admin executes `list` on `/claims` without scoping to `claimantId == request.auth.uid`. Expected: `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: User submits `createdAt: new Date('2020-01-01')` instead of `serverTimestamp()` (`request.time`). Expected: `PERMISSION_DENIED`.
11. **Resource Poisoning / Oversized Path ID or Array**: User attempts create with a 200-char doc ID or >3 `verificationPrompts` or >350KB `imageUrl`. Expected: `PERMISSION_DENIED`.
12. **Terminal State Tampering**: Owner tries to reopen or edit an item whose `status` is already `"returned"`. Expected: `PERMISSION_DENIED`.
