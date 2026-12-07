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
  ];
  assert.equal(Object.keys(blueprint.firestore).length, 20);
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

