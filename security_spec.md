# CrisFinance Security Specification

## 1. Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}`, `/users/{userId}/transactions/{transactionId}`, and `/users/{userId}/descriptions/{descriptionId}` may only be read, queried, created, updated, or deleted by the authenticated user whose `request.auth.uid == userId` AND whose document `userId` (or `uid`) field matches `request.auth.uid`.
2. **Verified Email Mandate**: All create, update, and delete operations require `request.auth.token.email_verified == true`.
3. **Immutable Transactions**: Transactions are append-only (`create`) or removable (`delete`). Updates are denied so amounts, payment methods, types, and `createdAt` timestamps cannot be tampered with.
4. **Server Timestamps**: All `createdAt`, `lastUsedAt`, and `updatedAt` fields must equal `request.time` at the moment of write.
5. **Strict Key & Size Enforcement**: Every collection strictly enforces required and allowed keys (`hasAll` + `hasOnly`), bounded string sizes, valid ID regex (`^[a-zA-Z0-9_\-]+$`), positive bounded amounts (`0 < amount <= 999999999`), and enum allowlists for `paymentMethod` and `type`.
6. **PII Isolation**: User profile email/displayName is strictly private (`get` only by `isOwner(userId)`; `list` and `delete` denied).

## 2. Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated read or write on `/users/{uid}/transactions/{txId}` -> `PERMISSION_DENIED`.
2. Cross-user read/list/write (`auth.uid != userId`) -> `PERMISSION_DENIED`.
3. Unverified email (`email_verified: false`) attempting `create` on `transactions` -> `PERMISSION_DENIED`.
4. Identity spoofing (`userId` in payload != `request.auth.uid`) -> `PERMISSION_DENIED`.
5. Shadow/ghost field injection (`isAdmin: true`, `extraField: 1`) -> `PERMISSION_DENIED`.
6. Oversized document ID (`> 128` chars or invalid characters) -> `PERMISSION_DENIED`.
7. Oversized `description` (`> 120` chars) or empty `description` (`""`) -> `PERMISSION_DENIED`.
8. Negative, zero, NaN, or excessive `amount` (`0`, `-10`, `1000000000`) -> `PERMISSION_DENIED`.
9. Invalid `paymentMethod` (`"cheque"`) or invalid `type` (`"transfer"`) -> `PERMISSION_DENIED`.
10. Client-forged `createdAt` timestamp (`!= request.time`) -> `PERMISSION_DENIED`.
11. Unauthorized `update` attempt on an existing `transaction` -> `PERMISSION_DENIED`.
12. Modifying immutable `text` or `userId` or decrementing `usageCount` during `descriptions` `update` -> `PERMISSION_DENIED`.
