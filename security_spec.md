# Study HQ — Security Specification (Payload-First TDD)

## 1. Data Invariants
1. **Strict Ownership**: Every document in every collection is owned by a single authenticated, email-verified user (`ownerId == request.auth.uid`). No cross-user reads, lists, updates, or deletes are permitted.
2. **PII Isolation**: User email and display name live solely in `/users/{userId}/private/info`, accessible only when `request.auth.uid == userId`.
3. **Referential Integrity**:
   - A `Course` cannot exist without a valid `Semester` owned by the same user (`existsAfter` / `getAfter` verification).
   - An `Exam` cannot exist without a valid `Course` owned by the same user.
   - An `ExamTopic` cannot exist without a valid `Exam` and `Course` owned by the same user.
   - A `RevisionItem` cannot exist without a valid `Course` owned by the same user.
4. **Immutable Fields & Temporal Integrity**:
   - `ownerId` and `createdAt` are immutable after creation.
   - `createdAt == request.time` on creation; `updatedAt == request.time` on both creation and update.
5. **Strict Key & Size Boundaries**:
   - All document IDs match `^[a-zA-Z0-9_\-]+$` and are `<= 128` characters.
   - Every schema uses `keys().hasAll(...)` and `keys().hasOnly(...)` to block shadow fields, and every update branch uses `affectedKeys().hasOnly(...)`.
   - All strings and arrays have explicit upper bounds.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Task Read/Write**: `auth = null` attempting `get` or `create` on `/tasks/task_1`.
2. **Cross-User Read/List**: `auth = { uid: "user_b", email_verified: true }` attempting `list` or `get` on `user_a`'s `/tasks/task_a1`.
3. **Unverified Email Write**: `auth = { uid: "user_a", email_verified: false }` attempting `create` on `/tasks/task_1`.
4. **Identity Spoofing on Create**: `user_a` sending `ownerId: "user_b"` in `/tasks/task_spoof`.
5. **Shadow Field Injection ("Ghost Field")**: `user_a` sending all valid task fields plus `isAdmin: true` or `shadowFlag: 1`.
6. **Path ID Poisoning**: `user_a` attempting `create` at `/tasks/invalid$id..with..chars` or an ID > 128 chars.
7. **Orphaned Course Creation**: `user_a` creating a `Course` referencing a non-existent or `user_b`-owned `semesterId`.
8. **Orphaned ExamTopic Creation**: `user_a` creating an `ExamTopic` referencing a non-existent `examId`.
9. **Immutable Field Mutation**: `user_a` attempting to update `ownerId` or `createdAt` on an existing `Task`.
10. **Client Timestamp Forgery**: `user_a` sending a hardcoded ISO string or stale timestamp for `createdAt` instead of `request.time`.
11. **Value/Size Poisoning**: `user_a` sending a `title` of 500 characters (`> 200`) or an array of 50 tags (`> 20`).
12. **PII Cross-Account Leak & Self-Assigned Role**: `user_b` attempting `get` on `/users/user_a/private/info`, or `user_a` creating `/users/user_a` with `role: "admin"`.
