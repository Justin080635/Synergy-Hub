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
16. **Private Push Token Isolation (`/users/{userId}/private/info`)**: Device FCM push tokens (`fcmTokens`) are stored strictly inside `/users/{userId}/private/info` (never on `/users/{userId}`), bounded to `<= 10` strings (each 10..512 chars), and accessible only to `isOwner(userId)` or `isAdmin()`.
17. **Duty Role Catalog Isolation (`/dutyRoles/{roleId}`)**: Admin and HOD manage all units; `unit_head` creates/updates/deletes ONLY roles matching `currentUserDoc().unitId`. Confirmed members read ONLY their own unit's catalog.
18. **Tiered Member Confirm/Decline on `/rosterEntries/{entryId}`**: Assigned confirmed members (`existing().assignedUserId == request.auth.uid`) may ONLY update `confirmationStatus`, `declineReason`, `respondedAt`, and `updatedAt`. They cannot alter `dutyRole`, `unitId`, `assignedUserId`, `backupUserId`, or schedules.
19. **Duty Swap Workflow & Terminal Locking (`/dutySwaps/{swapId}`)**: Confirmed assigned members create `pending` swap requests strictly for their own unit and own `rosterEntryId` (`requesterUserId == request.auth.uid`). Only Admin, HOD, or `isUnitHeadOf(existing().unitId)` can transition `pending -> approved | rejected`. Requesters may only cancel (`pending -> cancelled`). Once resolved, terminal swaps are locked.
20. **Immutable Roster Audit Log (`/rosterAuditLogs/{logId}`)**: Append-only (`allow update: if false; allow delete: if false;`). Verified active users log their own `actorUid == request.auth.uid` within their unit scope; Admin, HOD, and own-unit `unit_head` can inspect logs.
21. **Rotating Event QR Sessions (`/checkInSessions/{sessionId}`)**: Only Admin, HOD, or own-unit `unit_head` may create, update, or close check-in sessions. Confirmed members may read active sessions for their unit (or `'all'`) solely to validate scanned event QR tokens.
22. **Attendance Privacy & Self-Check-In Guard (`/attendanceRecords/{recordId}`)**: Members may read ONLY their own attendance records (`memberUid == request.auth.uid`) and NEVER read or list teammates' attendance. Member self-check-in creation is strictly limited to `method == 'event_qr'`, `memberUid == request.auth.uid`, `recordedBy == request.auth.uid`, and their own confirmed `unitId`. Unit Heads see/record ONLY their own unit; HOD and Admin see/record all.
23. **Availability Privacy & Leader-Only Reasons (`/memberAvailability/{availId}`)**: Members may read and write ONLY their own availability records (`userId == request.auth.uid`), ensuring reasons are never readable by other members. Unit Heads read/list ONLY their own unit; HOD and Admin read/list all.
24. **Post-Service Report Isolation (`/postServiceReports/{reportId}`)**: Only Admin, HOD, own-unit `unit_head`, or an explicitly assigned unit reporter (`reporterUid == request.auth.uid` or `assignedReporterUid == request.auth.uid`) may read or submit post-service reports. Regular unassigned members cannot read or list other units' or their own unit's leadership reports.
25. **Training Competencies & Designated Trainers (`/trainingCompetencies/{competencyId}`, `/unitTrainers/{trainerId}`)**: Admin, HOD, and own-unit `unit_head` manage unit competencies and designated trainer authorizations. Confirmed members read ONLY their own unit's competencies and trainer status.
26. **Member Training Progress Anti-Self-Promotion (`/memberTrainingProgress/{progressId}`)**: Members read ONLY their own training progress (unless designated trainer for that unit, own `unit_head`, HOD, or Admin). Members can NEVER promote their own `level` — they may only create an initial `level == 'learning'` sign-off request or update `['signOffRequested', 'signOffRequestedAt', 'signOffRequestNote', 'updatedAt']`. Designated trainers may assess teammates in their own unit only (never themselves).
27. **Shout-Outs Recognition & Thumbs-Up Guard (`/shoutOuts/{shoutOutId}`)**: Confirmed members and leaders can send shout-outs (`featured == false` for members). Only Admin, HOD, or own-unit `unit_head` can feature/unfeature (`['featured', 'featuredBy', 'updatedAt']`) or delete shout-outs. Thumbs-up reactions (`['likedByUserIds', 'updatedAt']`) are mathematically locked so a user can only add or remove their own `request.auth.uid` (bounded `<= 200`), never spoofing others or altering message text.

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
| 26 | Oversized FCM Token Array or Cross-User Token Theft | `/users/victimUid/private/info` (get/update) | Sending `fcmTokens` with >10 items or reading another member's FCM device tokens | `PERMISSION_DENIED` |
| 27 | Cross-Unit Head Creating Another Unit's Duty Role | `/dutyRoles/r1` (create) | `console` `unit_head` creating duty role for `quality-control` | `PERMISSION_DENIED` |
| 28 | Member Reassigning Own Roster Entry | `/rosterEntries/r1` (update) | Assigned member modifying `assignedUserId` or `dutyRole` instead of `confirmationStatus` | `PERMISSION_DENIED` |
| 29 | Member Self-Approving Duty Swap | `/dutySwaps/s1` (update) | Requester transitioning swap `status` from `pending` to `approved` | `PERMISSION_DENIED` |
| 30 | Tampering or Deleting Roster Audit Log | `/rosterAuditLogs/l1` (update/delete) | Any user attempting to alter or erase recorded roster change logs | `PERMISSION_DENIED` |
| 31 | Member Reading Teammate Attendance | `/attendanceRecords/att2` (get/list) | `member` reading or listing another teammate's check-in history | `PERMISSION_DENIED` |
| 32 | Member Spoofing Leader Scan Check-In | `/attendanceRecords/att3` (create) | `member` creating attendance with `method: "leader_scan"` or for another `memberUid` | `PERMISSION_DENIED` |
| 33 | Member Reading Teammate Availability & Reason | `/memberAvailability/avail2` (get/list) | `member` reading another teammate's availability status or private reason | `PERMISSION_DENIED` |
| 34 | Cross-Unit Head Reading Other Unit Attendance/Availability | `/attendanceRecords`, `/memberAvailability` (get/list) | `console` `unit_head` reading `quality-control` check-ins or availability reasons | `PERMISSION_DENIED` |
| 35 | Unassigned Member Reading/Filing Post-Service Report | `/postServiceReports/rep1` (get/list/create) | Regular `member` (not assigned reporter) reading or creating a post-service report | `PERMISSION_DENIED` |
| 36 | Member Self-Promoting Training Competency Level | `/memberTrainingProgress/m1__comp1` (create/update) | `member` setting own `level: "independent"` or `"can_train"` instead of sign-off request | `PERMISSION_DENIED` |
| 37 | Cross-Unit Head Editing Training or Moderating Shout-Outs | `/memberTrainingProgress/elec1`, `/shoutOuts/elec1` (update/delete) | `console` `unit_head` updating `maintenance-electrical` training or deleting/featuring their shout-out | `PERMISSION_DENIED` |
| 38 | Regular Member Reading Teammate Training Progress | `/memberTrainingProgress/m2__comp1` (get/list) | Non-trainer `member` reading another member's training assessments | `PERMISSION_DENIED` |
| 39 | Member Featuring, Deleting, or Spoofing Shout-Out Reactions | `/shoutOuts/so1` (create/update/delete) | `member` setting `featured: true`, editing `message`, deleting post, or adding another UID to `likedByUserIds` | `PERMISSION_DENIED` |
| 40 | Shadow Fields / Oversized Arrays on Batch B Collections | `/trainingCompetencies`, `/memberTrainingProgress`, `/shoutOuts` | Sending extra keys or `likedByUserIds.size() > 200` | `PERMISSION_DENIED` |






