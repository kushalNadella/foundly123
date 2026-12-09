import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hashPassword,
  normalizeIdentifier,
  signAuthToken,
  verifyAuthToken,
  verifyCoordinatorPasscode,
  verifyPassword,
  type StoredUserAccount,
} from './auth.ts';

test('normalizeIdentifier handles 10-digit Indian phone numbers and +E.164', () => {
  const tenDigit = normalizeIdentifier(' 98765 43210 ');
  assert.equal(tenDigit.valid, true);
  assert.equal(tenDigit.type, 'phone');
  assert.equal(tenDigit.normalized, '+919876543210');

  const e164 = normalizeIdentifier('+1-415-555-2671');
  assert.equal(e164.valid, true);
  assert.equal(e164.type, 'phone');
  assert.equal(e164.normalized, '+14155552671');
});

test('normalizeIdentifier normalizes emails and rejects invalid inputs', () => {
  const email = normalizeIdentifier('  Priya.Sharma@Example.COM ');
  assert.equal(email.valid, true);
  assert.equal(email.type, 'email');
  assert.equal(email.normalized, 'priya.sharma@example.com');

  assert.equal(normalizeIdentifier('').valid, false);
  assert.equal(normalizeIdentifier('12345').valid, false);
  assert.equal(normalizeIdentifier('not-an-email@bad').valid, false);
});

test('hashPassword and verifyPassword securely validate scrypt hashes', () => {
  const stored = hashPassword('MySecurePass#2026');
  assert.equal(stored.includes(':'), true);
  assert.equal(verifyPassword('MySecurePass#2026', stored), true);
  assert.equal(verifyPassword('WrongPassword', stored), false);
  assert.equal(verifyPassword('MySecurePass#2026', 'malformed-hash'), false);
});

test('signAuthToken and verifyAuthToken detect tampering and restore payload', () => {
  const account: StoredUserAccount = {
    id: 'usr_test_1',
    displayName: 'Priya Sharma',
    identifier: '+919876543210',
    identifierType: 'phone',
    phone: '+919876543210',
    role: 'student',
    affiliation: 'Hyderabad',
    passwordHash: 'salt:hash',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const token = signAuthToken(account);
  const verified = verifyAuthToken(token);
  assert.ok(verified);
  assert.equal(verified.sub, 'usr_test_1');
  assert.equal(verified.role, 'student');
  assert.equal(verified.identifier, '+919876543210');

  const tampered = `${token.slice(0, -1)}${token.endsWith('a') ? 'b' : 'a'}`;
  assert.equal(verifyAuthToken(tampered), null);
});

test('verifyCoordinatorPasscode respects COORDINATOR_PASSCODE env var', () => {
  const original = process.env.COORDINATOR_PASSCODE;
  try {
    process.env.COORDINATOR_PASSCODE = 'DESK-2026';
    assert.equal(verifyCoordinatorPasscode('DESK-2026'), true);
    assert.equal(verifyCoordinatorPasscode('wrong'), false);

    delete process.env.COORDINATOR_PASSCODE;
    assert.equal(verifyCoordinatorPasscode('DESK-2026'), false);
  } finally {
    if (original === undefined) delete process.env.COORDINATOR_PASSCODE;
    else process.env.COORDINATOR_PASSCODE = original;
  }
});
