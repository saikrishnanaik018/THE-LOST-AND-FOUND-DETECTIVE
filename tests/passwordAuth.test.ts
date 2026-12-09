import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  isValidUsername,
  normalizeUsername,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../src/lib/passwordAuth';

describe('Password Hashing & Session Token Security', () => {
  it('normalizes and validates social-style usernames cleanly', () => {
    expect(normalizeUsername('  @Sai.Krishna_01 ')).toBe('sai.krishna_01');
    expect(isValidUsername('sai.krishna_01')).toBe(true);
    expect(isValidUsername('ab')).toBe(false);
    expect(isValidUsername('bad handle!')).toBe(false);
  });

  it('hashes and verifies matching passwords while rejecting mismatches', () => {
    const hash = hashPassword('MySecurePass123!');
    expect(hash).toContain(':');
    expect(verifyPassword('MySecurePass123!', hash)).toBe(true);
    expect(verifyPassword('WrongPass', hash)).toBe(false);
    expect(verifyPassword('MySecurePass123!', 'malformed')).toBe(false);
  });

  it('signs and verifies HMAC session tokens while rejecting tampered or expired tokens', () => {
    const secret = 'test-signing-secret-0123456789abcdef';
    const token = signSessionToken(
      {
        sub: 42,
        uid: 'user-saikrishna',
        username: 'saikrishna',
        email: 'saikrishna@example.com',
        name: 'Sai Krishna',
        role: 'security_admin',
      },
      secret,
      3600
    );

    const decoded = verifySessionToken(token, secret);
    expect(decoded).not.toBeNull();
    expect(decoded?.sub).toBe(42);
    expect(decoded?.username).toBe('saikrishna');
    expect(decoded?.role).toBe('security_admin');

    const tampered = token.slice(0, -3) + 'xyz';
    expect(verifySessionToken(tampered, secret)).toBeNull();
    expect(verifySessionToken(token, 'different-secret')).toBeNull();

    const expired = signSessionToken(
      {
        sub: 1,
        uid: 'user-a',
        username: 'usera',
        email: 'a@example.com',
        name: 'User A',
        role: 'member',
      },
      secret,
      -10
    );
    expect(verifySessionToken(expired, secret)).toBeNull();
  });
});
