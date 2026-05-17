# Firebase Security Specification

## 1. Data Invariants
- An exhibition item cannot be created without an `ownerId` that matches the authenticated user.
- A workshop log must belong to the `userId` in the path.
- `createdAt` must be set to the server time.

## 2. Access Control Matrix
| Collection | Read | Create | Update | Delete |
|------------|------|--------|--------|--------|
| exhibitions | Anyone (Authenticated) | Admin/Owner | Admin/Owner | Admin/Owner |
| users/{userId}/workshop_logs | Owner | Owner | Owner | Owner |

## 3. The "Dirty Dozen" Payloads (Anti-Patterns)
1. Creating an exhibition with someone else's `ownerId`.
2. Updating an exhibition's `createdAt` timestamp.
3. Reading another user's workshop logs.
4. Creating a workshop log in another user's subcollection.
5. Updating a workshop log (they should be immutable records of generation).
6. Injecting a 2MB string into an exhibition title.
7. Deleting an exhibition as a non-owner.
8. Listing workshop logs without a `userId` filter.
9. Creating an exhibition with a malicious `exhibitionId`.
10. Skipping `createdAt` on creation.
11. Changing `type` to an invalid enum value.
12. Creating an exhibition while unauthenticated.
