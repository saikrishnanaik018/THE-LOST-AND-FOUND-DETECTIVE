import { isValidUsername, normalizeUsername } from '../lib/passwordAuth';

/** Result returned by form and field validation helpers. */
export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
  firstError: string | null;
}

export interface IntakeValidationInput {
  type: 'lost' | 'found' | string;
  description: string;
  latitude: number;
  longitude: number;
  occurredAt: string;
  imageMimeType?: string;
}

export interface AuthValidationInput {
  mode: 'login' | 'signup';
  username: string;
  password: string;
  displayName?: string;
  email?: string;
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
]);

const MAX_IMAGE_FILE_BYTES = 12 * 1024 * 1024;
const MIN_DESCRIPTION_LENGTH = 10;
const MAX_DESCRIPTION_LENGTH = 2000;

/**
 * Safely extracts a readable message from an unknown thrown value without `any` casts.
 */
export function getErrorMessage(err: unknown, fallback = 'An unexpected error occurred.'): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  if (typeof err === 'string' && err.trim()) {
    return err;
  }
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) {
      return msg;
    }
  }
  return fallback;
}

/**
 * Validates an uploaded image file for accepted image MIME type and max file size.
 */
export function validateImageFile(file: { type: string; size: number }): ValidationResult {
  const errors: Record<string, string> = {};
  const mime = (file.type || '').toLowerCase();

  if (!mime.startsWith('image/') || (mime && !ALLOWED_IMAGE_MIME_TYPES.has(mime))) {
    errors.image = 'Please select a valid image file (PNG, JPG, WebP, or GIF).';
  } else if (file.size <= 0) {
    errors.image = 'The selected image file appears to be empty.';
  } else if (file.size > MAX_IMAGE_FILE_BYTES) {
    errors.image = 'Image file exceeds the 12 MB upload limit.';
  }

  const firstError = Object.values(errors)[0] ?? null;
  return { valid: !firstError, errors, firstError };
}

/**
 * Validates all fields of a Lost or Found intake report prior to analysis or submission.
 */
export function validateIntakeSubmission(input: IntakeValidationInput): ValidationResult {
  const errors: Record<string, string> = {};
  const trimmedDesc = (input.description || '').trim();

  if (input.type !== 'lost' && input.type !== 'found') {
    errors.type = 'Report type must be either Lost or Found.';
  }

  if (!trimmedDesc) {
    errors.description = 'Please describe the item before submitting.';
  } else if (trimmedDesc.length < MIN_DESCRIPTION_LENGTH) {
    errors.description = `Please enter at least ${MIN_DESCRIPTION_LENGTH} characters describing distinguishing details.`;
  } else if (trimmedDesc.length > MAX_DESCRIPTION_LENGTH) {
    errors.description = `Description must be under ${MAX_DESCRIPTION_LENGTH} characters.`;
  }

  if (
    !Number.isFinite(input.latitude) ||
    input.latitude < -90 ||
    input.latitude > 90 ||
    !Number.isFinite(input.longitude) ||
    input.longitude < -180 ||
    input.longitude > 180
  ) {
    errors.location = 'Selected GPS coordinates are invalid. Pick a valid location on the map.';
  }

  const parsedDate = new Date(input.occurredAt);
  if (!input.occurredAt || Number.isNaN(parsedDate.getTime())) {
    errors.occurredAt = 'Please enter a valid date and time.';
  } else if (parsedDate.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
    errors.occurredAt = 'Incident timestamp cannot be further than 24 hours in the future.';
  }

  if (input.imageMimeType && !input.imageMimeType.toLowerCase().startsWith('image/')) {
    errors.image = 'Unsupported image format.';
  }

  const firstError = Object.values(errors)[0] ?? null;
  return { valid: !firstError, errors, firstError };
}

/**
 * Validates login or sign-up credentials using username/password constraints.
 */
export function validateAuthCredentials(input: AuthValidationInput): ValidationResult {
  const errors: Record<string, string> = {};
  const cleanUser = normalizeUsername(input.username || '');

  if (!cleanUser) {
    errors.username = 'Username is required.';
  } else if (input.mode === 'signup' && !isValidUsername(cleanUser)) {
    errors.username = 'Username must be 3–30 characters using letters, numbers, dots, or underscores.';
  }

  if (!input.password) {
    errors.password = 'Password is required.';
  } else if (input.mode === 'signup' && input.password.length < 6) {
    errors.password = 'Password must be at least 6 characters.';
  }

  if (input.mode === 'signup' && input.email && input.email.trim()) {
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim());
    if (!emailValid) {
      errors.email = 'Enter a valid email address or leave it blank.';
    }
  }

  if (input.mode === 'signup' && input.displayName && input.displayName.trim().length > 80) {
    errors.displayName = 'Full name must be 80 characters or fewer.';
  }

  const firstError = Object.values(errors)[0] ?? null;
  return { valid: !firstError, errors, firstError };
}

/**
 * Validates a claimant verification response before sending to evaluation.
 */
export function validateVerificationAnswer(answer: string): ValidationResult {
  const errors: Record<string, string> = {};
  const trimmed = (answer || '').trim();
  if (!trimmed) {
    errors.answer = 'Please enter a specific detail before submitting.';
  } else if (trimmed.length < 2) {
    errors.answer = 'Answer is too short to evaluate.';
  } else if (trimmed.length > 600) {
    errors.answer = 'Answer must be 600 characters or fewer.';
  }
  const firstError = Object.values(errors)[0] ?? null;
  return { valid: !firstError, errors, firstError };
}
