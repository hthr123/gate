# Watchpost Firestore Security Specification

## 1. Data Invariants
1. A `users/{userId}` document may only be read, created, or updated by the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`), and `uid` inside the payload must equal `userId`.
2. PII (`email`, `displayName`) is isolated in `/users/{userId}/private/profile`, never readable or listable by any other user, and requires the parent `/users/{userId}` document to exist.
3. `/users/{userId}/siteBriefings/{siteId}` requires the parent `/users/{userId}` document to exist (`uid == request.auth.uid`), enforces `siteId == data.siteId`, bounds `places.size() <= 12`, and validates `createdAt == request.time` on create and `updatedAt == request.time` on update.
4. `list` queries are disabled (`false`) on `/users` and `/users/{userId}/private`, and restricted on `/users/{userId}/siteBriefings` by `resource.data.uid == request.auth.uid && userId == request.auth.uid`.

## 2. Dirty Dozen Attack Vectors Blocked
1. Unauthenticated read/write on `/users/{uid}` -> DENIED (`request.auth != null`).
2. Unverified email spoofing (`email_verified == false`) -> DENIED.
3. Cross-user read/write (`uid_A` accessing `/users/uid_B/private/profile`) -> DENIED.
4. UID spoofing (`data.uid = 'other_uid'`) -> DENIED.
5. Ghost/shadow field injection (`{ isAdmin: true }`) -> DENIED (`keys().hasOnly(...)`).
6. Oversized document ID poisoning (`1500-char siteId`) -> DENIED (`isValidId()` <= 128 chars).
7. Oversized summary/address string (> 8000 / > 240 chars) -> DENIED.
8. Unbounded array injection (`places` with 50 items) -> DENIED (`places.size() <= 12`).
9. Forged client timestamp (`createdAt != request.time`) -> DENIED.
10. Modifying immutable `createdAt` or `uid` during update -> DENIED.
11. Orphaned subcollection write without parent `/users/{userId}` -> DENIED (`exists(...)`).
12. Collection-wide list scraping on `/users` or `/users/{userId}/private` -> DENIED (`allow list: if false`).
