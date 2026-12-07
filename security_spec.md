# Synergy Hub Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Strict RBAC Source of Truth**: User roles (`admin`, `hod`, `unit_head`, `member`) live exclusively in Firestore (`/users/{uid}` and `/admins/{uid}`), never in client claims. Users cannot self-assign `admin`, `hod`, or `unit_head` on creation, nor mutate their own `role`.
2. **One-Time Unit Selection Guard**: A `member` cannot switch `unitId` after assignment to read another unit's KPIs, SOPs, or roster. Only `admin` or `hod` may reassign an already-assigned `unitId`.
3. **PII Split-Collection Isolation**: Email and phone numbers are stored strictly in `/users/{userId}/private/info` and are readable/writable ONLY by `isOwner(userId)` or `isAdmin()`. `/users/{userId}` holds zero PII.
4. **Strict KPI Visibility**:
   - `ownerLevel == 'hod'` (`visibility == 'leadership'`): Readable ONLY by `admin`, `hod`, and `unit_head`. NEVER readable (`get` or `list`) by `member`.
   - `ownerLevel == 'unit'` (`visibility == 'unit'`): Readable ONLY by `admin`, `hod`, and users whose `unitId == resource.data.unitId` (that unit's `unit_head` and `member`s).
   - KPI writes: Allowed only for `admin`, `hod`, or `unit_head` (strictly for `ownerLevel == 'unit'`, `visibility == 'unit'`, and `unitId == currentUserDoc().unitId`).
5. **Email Verification Gate**: All authenticated write operations and email-based admin bootstrap checks strictly enforce `request.auth.token.email_verified == true`.
6. **Temporal & Structural Integrity**: All `createdAt`/`updatedAt` timestamps must match `request.time`. All document IDs must pass `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars). Every string has an explicit `.size()` bound; arrays (`packingItems`) are bounded (`<= 30`) and type-guarded.
7. **Tiered Task Updates**: Task assignees (`member`) may ONLY toggle `done` and `updatedAt`; they cannot edit `title`, `dueTime`, `assignedUserId`, or `unitId`.
8. **Unconfirmed Member Isolation (Phase 5)**: Newly onboarded `member` accounts start with `unitConfirmed == false`. Until confirmed by an `admin`, `hod`, or their `unit_head`, they CANNOT read `rosterEntries` or `kpis` in Firestore rules, and they CANNOT self-set `unitConfirmed: true`.
9. **Ministry Content Governance (Phase 5)**: `/ministryContent/default` (Vision, Mission, welcome copy, unit descriptions) is readable by any verified signed-in user during onboarding, but writable ONLY by `admin` or `hod`.
10. **Strict Unit Head Isolation (Phase 6)**: A `unit_head` may ONLY read or write `users`, `rosterEntries`, `tasks`, `kpis` (unit-level), `announcements`, and `leaderMemberNotes` belonging to their own `unitId`. They cannot view or edit another unit's records. They retain read-only visibility into HOD-level KPIs.
11. **Private Leader Member Notes (Phase 6)**: `/leaderMemberNotes/{noteId}` is strictly accessible to `admin`, `hod`, and `isUnitHeadOf(unitId)`. NEVER readable (`get` or `list`) or writable by `member` or a `unit_head` from another unit.
12. **Scoped Announcements (Phase 6)**: `/announcements/{announcementId}` may only be created/updated/deleted by `admin`, `hod`, or a `unit_head` targeting strictly `[currentUserDoc().unitId]`. Members can read ONLY announcements targeting `'all'` or their confirmed unit.
13. **Scoped Notifications & Bounded KPI History (Phase 6)**: `/notifications/{notificationId}` enforces audience-based reads (`user`, `unit`, `all`, `leadership`) and unit-scoped leader writes. KPI `history` arrays are strictly bounded (`<= 24` entries) and validated.
14. **PII-Free Public QR Verification**: `/memberVerifications/{memberCode}` contains ONLY `{ memberCode, uid, displayName, unitId, unitName, status, updatedAt }` with ZERO PII. Single-document `get` by exact `DCN-*` member code is public for QR code scanning, while `allow list` is strictly `false` (no scraping). Unconfirmed members cannot self-set `status: "active"`.
15. **Personal Member Details Isolation (`/memberDetails/{userId}`)**: Birthday, life stage (`student` / `professional`), academic department, course, level, hostel, hobbies, and skills live in a dedicated split collection `/memberDetails/{userId}` separate from the general `/users/{userId}` directory. Members can read/write ONLY their own document (`isOwner(userId)`) and CANNOT `list` the collection or `get` teammates' details. Unit Heads can read/list ONLY members in their own `unitId`. HOD and Admin can read/list all.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Path | Adversarial Payload / Action | Expected Result |
|---|---|---|---|---|
| 1 | Self-Assigned Admin Escalation | `/users/attackerUid` (create) | `{ uid: "attackerUid", role: "admin", unitId: "console", ... }` by non-admin | `PERMISSION_DENIED` |
| 2 | Role Escalation via Update | `/users/memberUid` (update) | `{ role: "hod", updatedAt: serverTimestamp() }` by `memberUid` | `PERMISSION_DENIED` |
| 3 | Unit-Hopping to Snoop KPIs | `/users/consoleMember` (update) | Change `unitId` from `"console"` to `"quality-control"` by self | `PERMISSION_DENIED` |
| 4 | Member Reading HOD KPI | `/kpis/hodKpi1` (get/list) | Read KPI with `ownerLevel: "hod", visibility: "leadership"` as `member` | `PERMISSION_DENIED` |
| 5 | Cross-Unit KPI Snooping | `/kpis/qcKpi1` (get/list) | `console` member reading KPI with `ownerLevel: "unit", unitId: "quality-control"` | `PERMISSION_DENIED` |
| 6 | Unit Head Writing HOD KPI | `/kpis/newHodKpi` (create) | `unit_head` creating KPI with `ownerLevel: "hod", visibility: "leadership"` | `PERMISSION_DENIED` |
| 7 | Unit Head Cross-Unit KPI Write | `/kpis/otherUnitKpi` (create) | `console` `unit_head` creating KPI with `unitId: "audio-editing"` | `PERMISSION_DENIED` |
| 8 | PII Cross-User Read | `/users/victimUid/private/info` (get) | Authenticated `hod` or `member` reading another user's private PII doc | `PERMISSION_DENIED` |
| 9 | Shadow Field Injection | `/tasks/task1` (update) | Assignee sending `{ done: true, updatedAt: ..., isApproved: true }` | `PERMISSION_DENIED` |
| 10 | Unverified Admin Email Spoof | `/admins/spoofUid` (create) | Token with `email: "uzoobu123@gmail.com"`, `email_verified: false` | `PERMISSION_DENIED` |
| 11 | ID Poisoning / Resource Exhaustion | `/units/invalid$id...200chars` (create) | Document ID failing `^[a-zA-Z0-9_\-]+$` or >128 chars | `PERMISSION_DENIED` |
| 12 | Client Timestamp Forgery | `/rules/rule1` (create) | `hod` sending `createdAt: Timestamp(2020-01-01)` instead of `request.time` | `PERMISSION_DENIED` |
| 13 | Unconfirmed Member Reading Roster / KPI | `/rosterEntries/r1`, `/kpis/k1` (get/list) | `member` with `unitConfirmed: false` querying unit roster or unit KPI | `PERMISSION_DENIED` |
| 14 | Member Self-Confirming Unit | `/users/memberUid` (update) | `member` setting `unitConfirmed: true` on their own profile | `PERMISSION_DENIED` |
| 15 | Non-Admin Editing Ministry Content | `/ministryContent/default` (update) | `member` or `unit_head` editing vision/mission statement | `PERMISSION_DENIED` |
| 16 | Member Reading Private Leader Notes | `/leaderMemberNotes/note1` (get/list) | `member` attempting to read or list notes about themselves or peers | `PERMISSION_DENIED` |
| 17 | Cross-Unit Head Reading Other Unit Notes | `/leaderMemberNotes/elecNote1` (get/list) | `console` `unit_head` reading `maintenance-electrical` leader note | `PERMISSION_DENIED` |
| 18 | Cross-Unit Head Listing Other Unit Users | `/users` (list) | `console` `unit_head` listing `maintenance-electrical` members | `PERMISSION_DENIED` |
| 19 | Unit Head Posting Department-Wide Announcement | `/announcements/ann1` (create) | `console` `unit_head` creating announcement with `targetUnits: ["all"]` | `PERMISSION_DENIED` |
| 20 | Member Posting Announcement | `/announcements/ann2` (create) | `member` attempting to create a unit announcement | `PERMISSION_DENIED` |
| 21 | Member Reading Another User's Notification | `/notifications/notif1` (get/list) | `member` reading `audience: "user"` notification for another `recipientUserId` | `PERMISSION_DENIED` |
| 22 | Public Scraping of Member Verifications | `/memberVerifications` (list) | Unauthenticated or member client attempting to `list` all verification cards | `PERMISSION_DENIED` |
| 23 | Member Forging Active Verification Status | `/memberVerifications/DCN-NEW408` (create/update) | Unconfirmed member setting `status: "active"` or adding PII fields (`email`, `phone`) | `PERMISSION_DENIED` |
| 24 | Member Reading Teammate Personal Details | `/memberDetails/teammateUid` (get/list) | Regular `member` reading another teammate's birthday, hostel, skills, or hobbies | `PERMISSION_DENIED` |
| 25 | Cross-Unit Head Reading Other Unit Details | `/memberDetails/electricalMemberUid` (get/list) | `console` `unit_head` reading or listing `maintenance-electrical` member details | `PERMISSION_DENIED` |


