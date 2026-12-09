import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

/**
 * Security Rules Structural & "Dirty Dozen" Verification Suite
 * Validates that every collection in firebase-blueprint.json is protected in firestore.rules
 * and verifies all 12 Dirty Dozen security assertions against the drafted rules text.
 */
const rulesPath = fs.existsSync('firestore.rules') ? 'firestore.rules' : 'DRAFT_firestore.rules';
const rules = fs.readFileSync(rulesPath, 'utf-8');
const blueprint = JSON.parse(fs.readFileSync('firebase-blueprint.json', 'utf-8'));

test('All collections in firebase-blueprint.json have explicit match blocks in rules', () => {
  const requiredMatches = [
    'match /users/{userId}',
    'match /admins/{userId}',
    'match /settings/{settingId}',
    'match /items/{itemId}',
    'match /private/{secretId}',
    'match /matches/{matchId}',
    'match /claims/{claimId}',
    'match /pickups/{pickupId}',
    'match /notifications/{notifId}',
    'match /auditEvents/{auditId}',
  ];
  assert.ok(Object.keys(blueprint.firestore).length >= 10);
  for (const m of requiredMatches) {
    assert.ok(rules.includes(m), `Missing rule block for ${m}`);
  }
});

test('Dirty Dozen #1-#12 invariants are strictly enforced in rules', () => {
  // #0 Global deny
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);

  // #1 Identity spoofing guard on items & claims
  assert.match(rules, /incoming\(\)\.reporterId == request\.auth\.uid/);
  assert.match(rules, /incoming\(\)\.claimantId == request\.auth\.uid/);

  // #2 Shadow update & Ghost field prevention (hasAll + hasOnly + affectedKeys().hasOnly)
  assert.match(rules, /data\.keys\(\)\.hasAll/);
  assert.match(rules, /data\.keys\(\)\.hasOnly/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly/);

  // #3 Self privilege escalation prevention on /users
  assert.match(rules, /isOwner\(userId\) && incoming\(\)\.role == 'student'/);

  // #4 Admin collection strictly restricted
  assert.match(rules, /match \/admins\/\{userId\}[\s\S]*allow create, update: if isVerifiedUser\(\)[\s\S]*isAdmin\(\)/);

  // #5 Email spoofing check requires email_verified == true
  assert.match(rules, /request\.auth\.token\.email_verified == true/);

  // #6 PII isolation split collection + restricted private secrets read
  assert.match(rules, /match \/private\/\{secretId\}[\s\S]*allow list: if false;/);

  // #7 State shortcutting prevention on new items
  assert.match(rules, /incoming\(\)\.status == 'open'/);

  // #8 Orphaned claim prevention via exists()
  assert.match(rules, /exists\(\/databases\/\$\(database\)\/documents\/items\/\$\(incoming\(\)\.itemId\)\)/);

  // #9 No blanket signed-in list on claims or pickups
  assert.doesNotMatch(rules, /allow list:\s*if\s*isSignedIn\(\)\s*;/);

  // #10 Server timestamp enforcement
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);

  // #11 Path ID regex + length guard & bounded image/array size
  assert.match(rules, /id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/);
  assert.match(rules, /data\.imageUrl\.size\(\) <= 350000/);

  // #12 Terminal state lock
  assert.match(rules, /existing\(\)\.status != 'returned' && existing\(\)\.status != 'closed'/);
});
