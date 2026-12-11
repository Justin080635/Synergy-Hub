import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const storageRulesPath = path.resolve(process.cwd(), 'storage.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesText = fs.readFileSync(rulesPath, 'utf8');
const storageRulesText = fs.readFileSync(storageRulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

test('firestore.rules starts with rules_version 2 and default-deny catch-all', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2';/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('every collection in firebase-blueprint.json has a dedicated match block in firestore.rules', () => {
  const expectedMatches = [
    'match /admins/{uid}',
    'match /users/{userId}',
    'match /private/{docId}',
    'match /memberDetails/{userId}',
    'match /invites/{inviteId}',
    'match /units/{unitId}',
    'match /services/{serviceId}',
    'match /rosterEntries/{entryId}',
    'match /sops/{sopId}',
    'match /rules/{ruleId}',
    'match /tasks/{taskId}',
    'match /kpis/{kpiId}',
    'match /syncConfig/{configId}',
    'match /syncFeedback/{feedbackId}',
    'match /syncUnanswered/{logId}',
    'match /ministryContent/{docId}',
    'match /announcements/{announcementId}',
    'match /leaderMemberNotes/{noteId}',
    'match /notifications/{notificationId}',
    'match /memberVerifications/{memberCode}',
    'match /dutyRoles/{roleId}',
    'match /dutySwaps/{swapId}',
    'match /rosterAuditLogs/{logId}',
    'match /checkInSessions/{sessionId}',
    'match /attendanceRecords/{recordId}',
    'match /memberAvailability/{availId}',
    'match /postServiceReports/{reportId}',
    'match /trainingCompetencies/{competencyId}',
    'match /unitTrainers/{trainerId}',
    'match /memberTrainingProgress/{progressId}',
    'match /shoutOuts/{shoutOutId}',
  ];
  assert.equal(Object.keys(blueprint.firestore).length, 31);
  for (const matchDecl of expectedMatches) {
    assert.ok(rulesText.includes(matchDecl), `Missing rules block: ${matchDecl}`);
  }
});

test('Dirty Dozen #1 & #2: blocks self-assigned elevated roles and role mutation by members', () => {
  assert.ok(
    rulesText.includes("incoming().role == 'member'"),
  );
  assert.ok(
    rulesText.includes("(!('unitConfirmed' in incoming()) || incoming().unitConfirmed == false)"),
  );
  assert.ok(rulesText.includes('incoming().role == existing().role'));
});

test('Dirty Dozen #3: prevents members from hopping units after onboarding completes', () => {
  assert.ok(rulesText.includes("incoming().unitId == existing().unitId"));
  assert.ok(rulesText.includes("existing().onboardingComplete == false"));
});

test('Dirty Dozen #4, #5, #6, #7: enforces strict KPI visibility, archive isolation, unconfirmed member lockout, and unit_head write boundaries', () => {
  assert.ok(rulesText.includes("data.ownerLevel == 'hod'"));
  assert.ok(rulesText.includes("data.visibility == 'leadership'"));
  assert.ok(rulesText.includes('&& isLeadership()'));
  assert.ok(
    rulesText.includes('(isConfirmedInUnit(data.unitId) && data.isArchived == false)'),
  );
  assert.ok(rulesText.includes('&& isUnitHeadOf(incoming().unitId)'));
  assert.ok(rulesText.includes('&& incoming().unitId == existing().unitId'));
});

test('Dirty Dozen #8: isolates PII in /users/{userId}/private/info and /invites with strict admin/owner boundaries', () => {
  const privateBlock = rulesText.slice(rulesText.indexOf('match /private/{docId}'));
  assert.ok(privateBlock.includes('allow list: if false;'));
  assert.ok(privateBlock.includes('(isOwner(userId) || isAdmin())'));
  assert.equal(blueprint.entities.UserProfile.properties.email, undefined);
  assert.equal(blueprint.entities.UserProfile.properties.phone, undefined);

  const invitesBlock = rulesText.slice(
    rulesText.indexOf('match /invites/{inviteId}'),
    rulesText.indexOf('match /units/{unitId}'),
  );
  assert.ok(invitesBlock.includes('allow get: if isValidId(inviteId) && isAdmin();'));
  assert.ok(invitesBlock.includes("allow list: if isAdmin() && resource.data.status in ['pending', 'claimed', 'revoked'];"));
});

test('Dirty Dozen #9: rejects shadow fields via hasOnly and affectedKeys().hasOnly()', () => {
  assert.ok(rulesText.includes('data.keys().hasAll('));
  assert.ok(rulesText.includes('data.keys().hasOnly('));
  assert.ok(rulesText.includes("incoming().diff(existing()).affectedKeys().hasOnly(['done', 'updatedAt'])"));
});

test('Dirty Dozen #10: enforces email_verified == true and account deactivation lockout', () => {
  assert.ok(rulesText.includes('request.auth.token.email_verified == true'));
  assert.ok(rulesText.includes("request.auth.token.email == 'uzoobu123@gmail.com'"));
  assert.ok(rulesText.includes('function isAccountActive(data)'));
  assert.ok(rulesText.includes('(userId != request.auth.uid || isAccountActive(incoming()))'));
});

test('Dirty Dozen #11 & #12: enforces isValidId regex/size and request.time temporal integrity', () => {
  assert.ok(rulesText.includes("id.matches('^[a-zA-Z0-9_\\\\-]+$')"));
  assert.ok(rulesText.includes('incoming().createdAt == request.time'));
  assert.ok(rulesText.includes('incoming().updatedAt == request.time'));
});

test('Phase 4 Sync rules protect daily limit config, feedback, and unanswered logs', () => {
  const syncConfigBlock = rulesText.slice(
    rulesText.indexOf('match /syncConfig/{configId}'),
    rulesText.indexOf('match /syncFeedback/{feedbackId}'),
  );
  assert.ok(syncConfigBlock.includes('allow list: if false;'));
  assert.ok(syncConfigBlock.includes('isAdmin()'));
  assert.ok(rulesText.includes('data.dailyLimitPerUser >= 5 && data.dailyLimitPerUser <= 200'));

  const unansweredBlock = rulesText.slice(
    rulesText.indexOf('match /syncUnanswered/{logId}'),
    rulesText.indexOf('match /ministryContent/{docId}'),
  );
  assert.ok(unansweredBlock.includes('incoming().resolved == false'));
  assert.ok(unansweredBlock.includes("affectedKeys().hasOnly(['resolved', 'updatedAt'])"));
});

test('Phase 5 rules lock unconfirmed members out of rosters/KPIs and protect ministryContent', () => {
  const rosterBlock = rulesText.slice(
    rulesText.indexOf('match /rosterEntries/{entryId}'),
    rulesText.indexOf('match /sops/{sopId}'),
  );
  assert.ok(rosterBlock.includes('isConfirmedMemberDoc()'));
  assert.ok(rosterBlock.includes('isConfirmedInUnit(existing().unitId)'));
  assert.ok(rosterBlock.includes('isConfirmedInUnit(resource.data.unitId)'));

  const ministryBlock = rulesText.slice(
    rulesText.indexOf('match /ministryContent/{docId}'),
    rulesText.indexOf('match /announcements/{announcementId}'),
  );
  assert.ok(ministryBlock.includes("docId == 'default' && isVerified()"));
  assert.ok(ministryBlock.includes('allow list: if false;'));
  assert.ok(ministryBlock.includes('(isAdmin() || isHod())'));
  assert.ok(ministryBlock.includes('isValidMinistryContent(incoming(), docId)'));
});

test('Phase 6 rules enforce strict Unit Head isolation, private leader notes, scoped announcements, KPI history, and notifications', () => {
  // Users list strictly isolates unit_head to own unit
  const usersBlock = rulesText.slice(
    rulesText.indexOf('match /users/{userId}'),
    rulesText.indexOf('match /private/{docId}'),
  );
  assert.ok(
    usersBlock.includes(
      "(isUnitHead() && resource.data.unitId != '' && resource.data.unitId == currentUserDoc().unitId)",
    ),
  );
  assert.ok(usersBlock.includes("'mutedNotificationCategories'"));

  // Private leader notes strictly hidden from members & other unit heads
  const notesBlock = rulesText.slice(
    rulesText.indexOf('match /leaderMemberNotes/{noteId}'),
    rulesText.indexOf('match /notifications/{notificationId}'),
  );
  assert.ok(notesBlock.includes('isAdmin() || isHod() || isUnitHeadOf(existing().unitId)'));
  assert.ok(notesBlock.includes('isUnitHeadOf(resource.data.unitId)'));
  assert.ok(!notesBlock.includes('isConfirmedMemberDoc'));
  assert.ok(!notesBlock.includes('isActiveMemberDoc'));

  // Announcements strictly scoped to unit for unit_head
  const annBlock = rulesText.slice(
    rulesText.indexOf('match /announcements/{announcementId}'),
    rulesText.indexOf('match /leaderMemberNotes/{noteId}'),
  );
  assert.ok(annBlock.includes('canReadAnnouncement(resource.data)'));
  assert.ok(annBlock.includes('incoming().targetUnits.size() == 1'));
  assert.ok(annBlock.includes('incoming().targetUnits[0] == currentUserDoc().unitId'));

  // Notifications strictly audience-scoped
  const notifBlock = rulesText.slice(rulesText.indexOf('match /notifications/{notificationId}'));
  assert.ok(notifBlock.includes('canReadNotification(resource.data)'));
  assert.ok(notifBlock.includes("incoming().audience in ['user', 'unit']"));
  assert.ok(notifBlock.includes('allow update: if false;'));

  // KPI history bounded <= 24
  assert.ok(rulesText.includes('function isValidKpiHistory(items)'));
  assert.ok(rulesText.includes('items.size() <= 24'));
});

test('storage.rules enforces default-deny, file size/type guards, and RBAC for SOPs, Rules, and Rosters', () => {
  assert.match(storageRulesText, /service firebase\.storage/);
  assert.match(storageRulesText, /match \/\{allPaths=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.ok(storageRulesText.includes('match /sops/{unitId}/{fileName}'));
  assert.ok(storageRulesText.includes('match /rules/{fileName}'));
  assert.ok(storageRulesText.includes('match /rosters/{unitScope}/{fileName}'));
  assert.ok(storageRulesText.includes('request.resource.size <= 10 * 1024 * 1024'));
  assert.ok(storageRulesText.includes('isUnitHeadOf(unitId)'));
  assert.ok(storageRulesText.includes('isAdmin() || isHod()'));
});

test('Public QR memberVerifications blocks list scraping, PII fields, and status forgery', () => {
  const verifyBlock = rulesText.slice(rulesText.indexOf('match /memberVerifications/{memberCode}'));
  assert.ok(verifyBlock.includes("allow get: if isValidId(memberCode) && memberCode.matches('^DCN-[A-Z0-9\\\\-]+$');"));
  assert.ok(verifyBlock.includes('allow list: if false;'));
  assert.ok(verifyBlock.includes('isValidMemberVerification(incoming(), memberCode)'));
  assert.ok(verifyBlock.includes("(!isConfirmedMemberDoc() && incoming().status == 'pending')"));
  assert.equal(blueprint.entities.MemberVerification.properties.email, undefined);
  assert.equal(blueprint.entities.MemberVerification.properties.phone, undefined);
});

test('MemberDetails split collection enforces owner-only for members, own-unit for unit_head, all for HOD/Admin, and omits branch', () => {
  const detailsBlock = rulesText.slice(
    rulesText.indexOf('match /memberDetails/{userId}'),
    rulesText.indexOf('match /invites/{inviteId}'),
  );
  assert.ok(detailsBlock.includes('isOwner(userId)'));
  assert.ok(detailsBlock.includes('isUnitHeadOf(existing().unitId)'));
  assert.ok(
    detailsBlock.includes(
      '(isUnitHead() && isValidUnitSlug(resource.data.unitId) && resource.data.unitId == currentUserDoc().unitId)',
    ),
  );
  assert.ok(!detailsBlock.includes('isConfirmedMemberDoc'));
  assert.ok(rulesText.includes('function isValidMemberDetails(data, userId)'));
  assert.ok(rulesText.includes("data.memberType in ['', 'student', 'professional']"));
  assert.equal(blueprint.entities.MemberDetails.properties.branch, undefined);
  assert.equal(blueprint.entities.UserProfile.properties.birthdayDay, undefined);
  assert.equal(blueprint.entities.UserProfile.properties.hobbies, undefined);
  assert.equal(blueprint.entities.UserProfile.properties.skills, undefined);
});

test('Dirty Dozen #26: FCM push device tokens stay isolated in /users/{userId}/private/info and bounded <= 10', () => {
  const privateBlock = rulesText.slice(
    rulesText.indexOf('match /private/{docId}'),
    rulesText.indexOf('match /memberDetails/{userId}'),
  );
  assert.ok(rulesText.includes('function isValidFcmTokens(items)'));
  assert.ok(rulesText.includes('items.size() <= 10'));
  assert.ok(privateBlock.includes("'fcmTokens'"));
  assert.ok(privateBlock.includes('(isOwner(userId) || isAdmin())'));
  assert.equal(blueprint.entities.UserProfile.properties.fcmTokens, undefined);
  assert.ok(blueprint.entities.UserPrivateInfo.properties.fcmTokens);
});

test('Dirty Dozen #27-30: enforces dutyRoles unit isolation, Tier 3 member confirm/decline, dutySwaps terminal locking, and immutable rosterAuditLogs', () => {
  // Duty roles scoped to own unit for unit_head
  const dutyRolesBlock = rulesText.slice(
    rulesText.indexOf('match /dutyRoles/{roleId}'),
    rulesText.indexOf('match /dutySwaps/{swapId}'),
  );
  assert.ok(dutyRolesBlock.includes('isUnitHeadOf(incoming().unitId)'));
  assert.ok(dutyRolesBlock.includes('isUnitHeadOf(existing().unitId)'));
  assert.ok(dutyRolesBlock.includes('isConfirmedInUnit(resource.data.unitId)'));
  assert.ok(rulesText.includes('function isValidDutyRole(data, roleId)'));

  // RosterEntries Tier 3 allows assigned member ONLY confirmationStatus, declineReason, respondedAt, updatedAt
  const rosterBlock = rulesText.slice(
    rulesText.indexOf('match /rosterEntries/{entryId}'),
    rulesText.indexOf('match /sops/{sopId}'),
  );
  assert.ok(rosterBlock.includes('existing().assignedUserId == request.auth.uid'));
  assert.ok(
    rosterBlock.includes(
      "'confirmationStatus', 'declineReason', 'respondedAt', 'updatedAt'",
    ),
  );

  // DutySwaps terminal state locking + one-tap Unit Head approval
  const swapsBlock = rulesText.slice(
    rulesText.indexOf('match /dutySwaps/{swapId}'),
    rulesText.indexOf('match /rosterAuditLogs/{logId}'),
  );
  assert.ok(swapsBlock.includes("existing().status == 'pending' || isAdmin()"));
  assert.ok(swapsBlock.includes("incoming().status in ['approved', 'rejected']"));
  assert.ok(swapsBlock.includes("incoming().status == 'cancelled'"));
  assert.ok(swapsBlock.includes('isUnitHeadOf(existing().unitId)'));

  // RosterAuditLogs strictly append-only (no update/delete)
  const auditBlock = rulesText.slice(
    rulesText.indexOf('match /rosterAuditLogs/{logId}'),
    rulesText.indexOf('match /checkInSessions/{sessionId}'),
  );
  assert.ok(auditBlock.includes('allow update: if false;'));
  assert.ok(auditBlock.includes('allow delete: if false;'));
  assert.ok(auditBlock.includes('incoming().actorUid == request.auth.uid'));
});

test('Dirty Dozen #31-35: enforces strict attendance privacy, event_qr self-check-in guard, leader-only availability reasons, and post-service report isolation', () => {
  // CheckInSessions: leaders manage within scope
  const sessionBlock = rulesText.slice(
    rulesText.indexOf('match /checkInSessions/{sessionId}'),
    rulesText.indexOf('match /attendanceRecords/{recordId}'),
  );
  assert.ok(sessionBlock.includes('isValidCheckInSession(incoming(), sessionId)'));
  assert.ok(sessionBlock.includes('incoming().unitScope == currentUserDoc().unitId'));

  // AttendanceRecords: members read ONLY own userId; self-check-in strictly method == event_qr
  const attendanceBlock = rulesText.slice(
    rulesText.indexOf('match /attendanceRecords/{recordId}'),
    rulesText.indexOf('match /memberAvailability/{availId}'),
  );
  assert.ok(attendanceBlock.includes('existing().userId == request.auth.uid'));
  assert.ok(attendanceBlock.includes('resource.data.userId == request.auth.uid'));
  assert.ok(attendanceBlock.includes("incoming().method == 'event_qr'"));
  assert.ok(attendanceBlock.includes('isUnitHeadOf(resource.data.unitId)'));
  assert.ok(attendanceBlock.includes('allow update: if false;'));

  // MemberAvailability: members read/write ONLY own userId (reasons strictly hidden from peers)
  const availabilityBlock = rulesText.slice(
    rulesText.indexOf('match /memberAvailability/{availId}'),
    rulesText.indexOf('match /postServiceReports/{reportId}'),
  );
  assert.ok(availabilityBlock.includes('existing().userId == request.auth.uid'));
  assert.ok(availabilityBlock.includes('resource.data.userId == request.auth.uid'));
  assert.ok(availabilityBlock.includes('isUnitHeadOf(existing().unitId)'));
  assert.ok(availabilityBlock.includes('isUnitHeadOf(resource.data.unitId)'));
  assert.ok(!availabilityBlock.includes('isConfirmedInUnit'));

  // PostServiceReports: Admin, HOD, own-unit unit_head, or assigned reporter only
  const reportsBlock = rulesText.slice(
    rulesText.indexOf('match /postServiceReports/{reportId}'),
    rulesText.indexOf('match /trainingCompetencies/{competencyId}'),
  );
  assert.ok(reportsBlock.includes('isValidPostServiceReport(incoming(), reportId)'));
  assert.ok(reportsBlock.includes('isUnitHeadOf(resource.data.unitId)'));
  assert.ok(reportsBlock.includes('existing().assignedReporterUserId == request.auth.uid'));
  assert.ok(reportsBlock.includes('incoming().assignedReporterUserId == request.auth.uid'));
});

test('Dirty Dozen #36-40: enforces training anti-self-promotion, unit trainer isolation, and shout-out feature/delete/reaction guards', () => {
  // TrainingCompetencies: unit_head scoped to own unit
  const compBlock = rulesText.slice(
    rulesText.indexOf('match /trainingCompetencies/{competencyId}'),
    rulesText.indexOf('match /unitTrainers/{trainerId}'),
  );
  assert.ok(compBlock.includes('isValidTrainingCompetency(incoming(), competencyId)'));
  assert.ok(compBlock.includes('isUnitHeadOf(incoming().unitId)'));
  assert.ok(compBlock.includes('isConfirmedInUnit(resource.data.unitId)'));

  // MemberTrainingProgress: anti-self-promotion + own-only reads for regular members
  const progressBlock = rulesText.slice(
    rulesText.indexOf('match /memberTrainingProgress/{progressId}'),
    rulesText.indexOf('match /shoutOuts/{shoutOutId}'),
  );
  assert.ok(progressBlock.includes('isValidMemberTrainingProgress(incoming(), progressId)'));
  assert.ok(progressBlock.includes("incoming().level == 'learning'"));
  assert.ok(progressBlock.includes('incoming().level == existing().level'));
  assert.ok(
    progressBlock.includes(
      "'signOffRequested', 'signOffRequestedAt', 'signOffRequestNote', 'updatedAt'",
    ),
  );
  assert.ok(progressBlock.includes('isDesignatedTrainerOf(existing().unitId) && existing().userId != request.auth.uid'));
  assert.ok(progressBlock.includes('resource.data.userId == request.auth.uid'));

  // ShoutOuts: members cannot feature/delete/spoof reactions; bounded likedByUserIds <= 200
  const shoutBlock = rulesText.slice(rulesText.indexOf('match /shoutOuts/{shoutOutId}'));
  assert.ok(rulesText.includes('data.likedByUserIds.size() <= 200'));
  assert.ok(shoutBlock.includes('incoming().featured == false'));
  assert.ok(shoutBlock.includes("'featured', 'featuredBy', 'updatedAt'"));
  assert.ok(shoutBlock.includes("'likedByUserIds', 'updatedAt'"));
  assert.ok(shoutBlock.includes('incoming().likedByUserIds.hasAll(existing().likedByUserIds)'));
  assert.ok(shoutBlock.includes('isUnitHeadOf(existing().unitId)'));
  assert.ok(blueprint.entities.TrainingCompetency);
  assert.ok(blueprint.entities.MemberTrainingProgress);
  assert.ok(blueprint.entities.ShoutOut);

  // Notifications: confirmed members can emit targeted single-recipient shout-out notification only (never broadcast all/unit announcements)
  const notifBlock = rulesText.slice(
    rulesText.indexOf('match /notifications/{notificationId}'),
    rulesText.indexOf('match /memberVerifications/{memberCode}'),
  );
  assert.ok(notifBlock.includes("incoming().category == 'announcement'"));
  assert.ok(notifBlock.includes("incoming().audience == 'user'"));
  assert.ok(notifBlock.includes('incoming().recipientUserId != request.auth.uid'));
});





