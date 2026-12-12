# Security Specification — Cadence Cold Emailing Agent

## 1. Data Invariants

1. **Strict Ownership Isolation (PII Protection)**:
   - `/senderProfiles/{userId}` can only be read, created, updated, or deleted when `request.auth.uid == userId` and `request.auth.token.email_verified == true` (for writes). No `list` access is permitted on `senderProfiles`.
   - `/campaigns/{campaignId}`, `/leads/{leadId}`, and `/outreachMessages/{messageId}` strictly enforce `existing().ownerId == request.auth.uid` on every `get`, `list`, `update`, and `delete`, and `incoming().ownerId == request.auth.uid` on `create`.
2. **Relational Referential Integrity (Master Gate)**:
   - A `Lead` cannot be created unless its parent `/campaigns/{campaignId}` exists and is owned by `request.auth.uid`.
   - An `OutreachMessage` cannot be created unless both its parent `/campaigns/{campaignId}` and `/leads/{leadId}` exist, are owned by `request.auth.uid`, and `lead.campaignId == incoming().campaignId`.
3. **Immutability & Temporal Integrity**:
   - `ownerId`, `campaignId`, `leadId`, and `createdAt` are immutable after document creation.
   - `createdAt == request.time` on `create`; `updatedAt == request.time` on `create` and `update`.
4. **Terminal State Locking**:
   - Once a `Campaign` reaches `status == 'archived'`, it cannot be modified.
   - Once a `Lead` reaches `status == 'do_not_contact'`, its status cannot be reverted to active outreach without creating a new record (locked terminal state).
   - Once an `OutreachMessage` reaches `status == 'sent'`, its `subject`, `body`, `gmailMessageId`, and `gmailThreadId` are permanently locked; the only permitted post-sent transition is recording a detected reply (`status: 'replied'`, `replySnippet`, `updatedAt`). Once `status == 'replied'`, the message is completely locked.
5. **Bounded Strings, Arrays, and Path IDs**:
   - Every document ID variable is validated with `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars) on single-doc operations.
   - Every string checks `.size()` matching `firebase-blueprint.json` verbatim.
   - Every array (`researchHooks` <= 6, `researchSources` <= 8) checks `.size()` and element type at index 0 when non-empty.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Collection | Expected Result |
|---|---|---|---|
| 1 | **Identity Spoofing**: Create a `Campaign` with `ownerId: "victim-uid"` while authenticated as `"attacker-uid"` | `/campaigns/c1` | `PERMISSION_DENIED` |
| 2 | **Unverified Email Write**: Create a `SenderProfile` when `request.auth.token.email_verified == false` | `/senderProfiles/u1` | `PERMISSION_DENIED` |
| 3 | **Shadow Field Injection**: Create a `Campaign` with valid fields plus ghost field `isAdmin: true` | `/campaigns/c2` | `PERMISSION_DENIED` |
| 4 | **Orphaned Lead Write**: Create a `Lead` pointing to non-existent `campaignId: "ghost-camp"` | `/leads/l1` | `PERMISSION_DENIED` |
| 5 | **Cross-Tenant Parent Hijack**: Create a `Lead` with `ownerId: attacker` pointing to `campaignId` owned by `victim` | `/leads/l2` | `PERMISSION_DENIED` |
| 6 | **PII Blanket Scrape (`get`)**: Authenticated user reads another user's `Lead` containing prospect email PII | `/leads/victim-lead` | `PERMISSION_DENIED` |
| 7 | **Unscoped List Query**: Authenticated user queries `/leads` without filtering `ownerId == request.auth.uid` | `/leads` | `PERMISSION_DENIED` |
| 8 | **ID Poisoning**: Create a `Campaign` with document ID containing spaces/symbols or >128 chars | `/campaigns/bad id!` | `PERMISSION_DENIED` |
| 9 | **Temporal Spoofing**: Create a `Lead` with backdated client `createdAt` instead of `serverTimestamp()` | `/leads/l3` | `PERMISSION_DENIED` |
| 10 | **Immutable Field Tampering**: Update a `Lead` attempting to change `ownerId` or `campaignId` or `createdAt` | `/leads/l4` | `PERMISSION_DENIED` |
| 11 | **Terminal State Bypass**: Update an `OutreachMessage` with `status: 'sent'` to edit its `subject` or `body` | `/outreachMessages/m1` | `PERMISSION_DENIED` |
| 12 | **Array / Value Poisoning**: Update a `Lead` with `researchHooks` containing 50 elements or non-string element `[123]` | `/leads/l5` | `PERMISSION_DENIED` |
