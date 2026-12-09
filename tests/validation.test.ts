import { describe, expect, it } from 'vitest';
import {
  getErrorMessage,
  validateAuthCredentials,
  validateImageFile,
  validateIntakeSubmission,
  validateVerificationAnswer,
} from '../src/services/validation';
import { sanitizeFoundItemForClient } from '../src/agents/verificationLogic';

describe('Form Validation, Sanitization & Error Extraction', () => {
  it('validates intake reports and rejects empty, short, oversized, future, or invalid coordinate inputs', () => {
    const valid = validateIntakeSubmission({
      type: 'lost',
      description: 'Silver Fuji camera left inside padded black pouch at library.',
      latitude: 37.8719,
      longitude: -122.2595,
      occurredAt: new Date(Date.now() - 3600_000).toISOString(),
      imageMimeType: 'image/jpeg',
    });
    expect(valid.valid).toBe(true);
    expect(valid.firstError).toBeNull();

    const emptyDesc = validateIntakeSubmission({
      type: 'lost',
      description: '   ',
      latitude: 37.87,
      longitude: -122.25,
      occurredAt: new Date().toISOString(),
    });
    expect(emptyDesc.valid).toBe(false);
    expect(emptyDesc.errors.description).toContain('describe the item');

    const tooShort = validateIntakeSubmission({
      type: 'found',
      description: 'Keys',
      latitude: 37.87,
      longitude: -122.25,
      occurredAt: new Date().toISOString(),
    });
    expect(tooShort.valid).toBe(false);
    expect(tooShort.errors.description).toContain('at least 10');

    const invalidCoords = validateIntakeSubmission({
      type: 'lost',
      description: 'Black Sony headphones dropped near the quad fountain.',
      latitude: 140,
      longitude: Number.NaN,
      occurredAt: new Date().toISOString(),
    });
    expect(invalidCoords.valid).toBe(false);
    expect(invalidCoords.errors.location).toContain('invalid');

    const farFuture = validateIntakeSubmission({
      type: 'lost',
      description: 'Black Sony headphones dropped near the quad fountain.',
      latitude: 37.87,
      longitude: -122.25,
      occurredAt: new Date(Date.now() + 72 * 3600_000).toISOString(),
    });
    expect(farFuture.valid).toBe(false);
    expect(farFuture.errors.occurredAt).toContain('future');

    const badType = validateIntakeSubmission({
      type: 'stolen',
      description: 'Black Sony headphones dropped near the quad fountain.',
      latitude: 37.87,
      longitude: -122.25,
      occurredAt: 'not-a-date',
      imageMimeType: 'application/pdf',
    });
    expect(badType.valid).toBe(false);
    expect(badType.errors.type).toBeTruthy();
    expect(badType.errors.occurredAt).toBeTruthy();
    expect(badType.errors.image).toBeTruthy();
  });

  it('validates uploaded image MIME type and size boundaries', () => {
    expect(validateImageFile({ type: 'image/jpeg', size: 1024 }).valid).toBe(true);
    expect(validateImageFile({ type: 'image/webp', size: 512_000 }).valid).toBe(true);

    const badMime = validateImageFile({ type: 'application/pdf', size: 1024 });
    expect(badMime.valid).toBe(false);
    expect(badMime.firstError).toContain('valid image file');

    const emptyFile = validateImageFile({ type: 'image/png', size: 0 });
    expect(emptyFile.valid).toBe(false);
    expect(emptyFile.firstError).toContain('empty');

    const oversized = validateImageFile({ type: 'image/jpeg', size: 15 * 1024 * 1024 });
    expect(oversized.valid).toBe(false);
    expect(oversized.firstError).toContain('12 MB');
  });

  it('validates login and sign-up credentials cleanly', () => {
    expect(
      validateAuthCredentials({
        mode: 'login',
        username: 'saikrishna',
        password: 'mypassword',
      }).valid
    ).toBe(true);

    const emptyLogin = validateAuthCredentials({
      mode: 'login',
      username: '',
      password: '',
    });
    expect(emptyLogin.valid).toBe(false);
    expect(emptyLogin.errors.username).toBeTruthy();
    expect(emptyLogin.errors.password).toBeTruthy();

    const invalidSignup = validateAuthCredentials({
      mode: 'signup',
      username: 'x!',
      password: '123',
      email: 'not-an-email',
      displayName: 'a'.repeat(90),
    });
    expect(invalidSignup.valid).toBe(false);
    expect(invalidSignup.errors.username).toBeTruthy();
    expect(invalidSignup.errors.password).toBeTruthy();
    expect(invalidSignup.errors.email).toBeTruthy();
    expect(invalidSignup.errors.displayName).toBeTruthy();
  });

  it('validates claimant verification answers and sanitizes locked found-item evidence', () => {
    expect(validateVerificationAnswer('').valid).toBe(false);
    expect(validateVerificationAnswer('a').valid).toBe(false);
    expect(validateVerificationAnswer('a'.repeat(601)).valid).toBe(false);
    expect(validateVerificationAnswer('Teal mountain sticker on hinge').valid).toBe(true);

    const foundItem = {
      id: 12,
      type: 'found',
      imageUrl: '/src/assets/images/secret.jpg',
      serialNumber: 'SN-999',
      hiddenDetails: [
        {
          id: 'hd1',
          label: 'Hinge sticker',
          answer: 'Teal geometric mountain sticker',
          questionPrompt: 'What sticker is inside the right earcup hinge?',
        },
      ],
    };

    const locked = sanitizeFoundItemForClient(foundItem, false);
    expect(locked.imageUrl).toBe('');
    expect(locked.photoLocked).toBe(true);
    expect(locked.serialNumber).toBe('');
    expect(locked.hiddenDetails).toEqual([]);

    const unlocked = sanitizeFoundItemForClient(foundItem, true);
    expect(unlocked.imageUrl).toBe('/src/assets/images/secret.jpg');
    expect(unlocked.photoLocked).toBe(false);
    expect(unlocked.serialNumber).toBe('SN-999');
    expect(unlocked.hiddenDetails).toEqual([]);
  });

  it('safely extracts readable error messages from unknown thrown values', () => {
    expect(getErrorMessage(new Error('Database timeout'))).toBe('Database timeout');
    expect(getErrorMessage('Direct failure string')).toBe('Direct failure string');
    expect(getErrorMessage({ message: 'Structured object message' })).toBe('Structured object message');
    expect(getErrorMessage(null, 'Custom fallback')).toBe('Custom fallback');
  });
});
