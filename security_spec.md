# Security Specification — JU SOBRANCELHAS Firestore Rules

## 1. Data Invariants & Relationship Mapping
- **Master Source of Truth**: `/users/{userId}` represents an authenticated professional's private studio. All business subcollections (`clients`, `galleryPhotos`, `appointments`, `expenses`) belong exclusively to their parent `/users/{userId}` document.
- **Strict Tenant & PII Isolation**: All PII (`email`, `phone`, `address`, client notes, anamnesis medical/skin answers) lives strictly under `/users/{userId}` and its subcollections. Only the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) may `get`, `list`, `create`, `update`, or `delete`.
- **Master Gate**: Every subcollection `create` and `update` verifies that the parent `/users/{userId}` document exists and its `ownerId == request.auth.uid`.
- **Temporal Integrity**: `createdAt` and `updatedAt` are server timestamps validated against `request.time`. `createdAt` and `ownerId` are immutable after creation.
- **Terminal State Locking**: Completed appointments (`status == 'completed'`) cannot be modified. Cancelled appointments (`status == 'cancelled'`) cannot revert to `scheduled` or `completed` (only clearing the linked Google Calendar event ID after remote deletion is permitted).
- **Document Size / DoW Protection**: All strings and arrays enforce strict `.size()` bounds, all IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and before/after photos are isolated into `/users/{userId}/galleryPhotos/{photoId}`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading `/users/uid1/clients/c1` with `auth = null`.
2. **Cross-Tenant PII Read**: Authenticated user `uid2` attempting `get` on `/users/uid1/clients/c1`.
3. **Cross-Tenant List Scraping**: Authenticated user `uid2` running `list` on `/users/uid1/appointments`.
4. **Unverified Email Spoofing**: User with `uid == 'uid1'` and `email_verified: false` attempting `create` on `/users/uid1`.
5. **OwnerId Identity Spoofing**: User `uid1` creating `/users/uid1/clients/c1` with `ownerId: "uid2"`.
6. **Shadow / Ghost Field Injection**: User `uid1` creating `/users/uid1/expenses/e1` with an extra undeclared field `isAdmin: true`.
7. **ID Poisoning**: User `uid1` creating `/users/uid1/clients/bad$id!!` or a 200-char document ID.
8. **Client-Forged Timestamp**: User `uid1` creating `/users/uid1/expenses/e1` with `createdAt` set to a past timestamp instead of `request.time`.
9. **Immutable Field Tampering**: User `uid1` updating `/users/uid1/clients/c1` attempting to modify `createdAt` or `ownerId`.
10. **Terminal State Bypass**: User `uid1` updating a `status: 'completed'` appointment back to `status: 'scheduled'` or altering `totalPrice`.
11. **Value/Array Poisoning**: User `uid1` creating an appointment with `serviceIds` containing 50 elements (`> 20`) or a 500-char `time` field.
12. **Orphaned Subcollection Write**: User `uid1` creating `/users/uid1/clients/c1` before parent `/users/uid1` exists.
