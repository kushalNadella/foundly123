import crypto from 'node:crypto';
import type { UserRole } from '../src/shared/types.ts';

export interface StoredUserAccount {
  id: string;
  displayName: string;
  identifier: string; // normalized email or phone
  identifierType: 'email' | 'phone';
  email?: string;
  phone?: string;
  role: UserRole;
  affiliation: string;
  passwordHash: string; // scrypt salt:derivedHex
  createdAt: string;
  updatedAt: string;
}

export interface AuthTokenPayload {
  sub: string;
  name: string;
  role: UserRole;
  identifier: string;
  identifierType: 'email' | 'phone';
  affiliation: string;
  iat: number;
  exp: number;
}

// Per security guidelines: read secret from env with in-memory crypto.randomBytes fallback
const SESSION_SECRET =
  process.env.AUTH_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function normalizeIdentifier(raw: string): {
  valid: boolean;
  type: 'email' | 'phone';
  normalized: string;
  display: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      valid: false,
      type: 'email',
      normalized: '',
      display: '',
      error: 'Please enter a valid mobile number or email address.',
    };
  }

  if (trimmed.includes('@')) {
    const email = trimmed.toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    if (!emailRegex.test(email) || email.length > 160) {
      return {
        valid: false,
        type: 'email',
        normalized: '',
        display: trimmed,
        error: 'Please enter a valid email address.',
      };
    }
    return { valid: true, type: 'email', normalized: email, display: email };
  }

  // Phone number normalization (supports 10-digit Indian mobile numbers and +country code E.164)
  const digitsOnly = trimmed.replace(/[\s\-().]/g, '');
  const strippedPlus = digitsOnly.startsWith('+') ? digitsOnly.slice(1) : digitsOnly;
  if (!/^\d{10,15}$/.test(strippedPlus)) {
    return {
      valid: false,
      type: 'phone',
      normalized: '',
      display: trimmed,
      error: 'Enter a valid 10-digit mobile number (with optional country code) or an email address.',
    };
  }
  const normalizedPhone =
    strippedPlus.length === 10 ? `+91${strippedPlus}` : `+${strippedPlus}`;
  return {
    valid: true,
    type: 'phone',
    normalized: normalizedPhone,
    display: normalizedPhone,
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const expected = Buffer.from(keyHex, 'hex');
    const actual = crypto.scryptSync(password, salt, 64);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function verifyCoordinatorPasscode(candidate: string): boolean {
  const configured = process.env.COORDINATOR_PASSCODE?.trim();
  if (!configured) return false;
  const a = Buffer.from(candidate.trim(), 'utf8');
  const b = Buffer.from(configured, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signAuthToken(user: StoredUserAccount): string {
  const now = Date.now();
  const payload: AuthTokenPayload = {
    sub: user.id,
    name: user.displayName,
    role: user.role,
    identifier: user.identifier,
    identifierType: user.identifierType,
    affiliation: user.affiliation,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAuthToken(token: string): AuthTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(encoded)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as AuthTokenPayload;
    if (!payload.sub || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function toPublicSessionUser(user: StoredUserAccount) {
  return {
    id: user.id,
    name: user.displayName,
    role: user.role,
    affiliation: user.affiliation,
    identifier: user.identifier,
    identifierType: user.identifierType,
  };
}
