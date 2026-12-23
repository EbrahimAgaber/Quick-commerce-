/**
 * Security and Sanitization Utilities
 */

/**
 * Validates that a URL uses safe protocols (http: or https:).
 * Blocks javascript:, data:, vbscript:, and relative malicious vectors.
 */
export function isValidSafeUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;

  // Disallow javascript:, data:, vbscript: with any casing or control characters
  const normalized = trimmed.toLowerCase().replace(/[\x00-\x1F\x7F-\x9F]/g, '');
  if (
    normalized.startsWith('javascript:') ||
    normalized.startsWith('data:') ||
    normalized.startsWith('vbscript:') ||
    normalized.startsWith('file:')
  ) {
    return false;
  }

  try {
    const parsed = new URL(trimmed, window.location.origin);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Normalizes phone numbers (handles Arabic-Indic digits ٠-٩ and strips non-digits).
 */
export function normalizePhoneNumber(phone: string): string {
  if (!phone) return '';
  const arabicIndicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  let normalized = phone.trim();
  for (let i = 0; i < 10; i++) {
    normalized = normalized.replaceAll(arabicIndicDigits[i], i.toString());
  }
  // Strip everything except leading + and digits
  return normalized.replace(/[^\d+]/g, '');
}

/**
 * Normalizes Arabic-Indic digits in strings to Western Arabic numerals (0-9).
 */
export function normalizeArabicDigits(str: string): string {
  if (!str) return '';
  const arabicIndicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  let res = str;
  for (let i = 0; i < 10; i++) {
    res = res.replaceAll(arabicIndicDigits[i], i.toString());
  }
  return res;
}

/**
 * Platform Owner email hint (configured via env, never hardcoded in client bundle).
 * Authoritative RBAC is enforced server-side via Firebase Auth custom claim `role: 'platform_owner'`.
 */
export const PLATFORM_OWNER_EMAIL = (import.meta.env?.VITE_PLATFORM_OWNER_EMAIL || '').trim();

/**
 * Returns true if the given user corresponds to the platform super-owner via custom claim or configured email.
 */
export function isPlatformSuperOwner(
  userOrEmail?: { email?: string | null; role?: string | null } | string | null
): boolean {
  if (!userOrEmail) return false;
  if (typeof userOrEmail === 'object' && userOrEmail.role === 'platform_owner') {
    return true;
  }
  const email = typeof userOrEmail === 'string' ? userOrEmail : userOrEmail.email;
  if (!email || typeof email !== 'string' || !PLATFORM_OWNER_EMAIL) return false;
  return email.trim().toLowerCase() === PLATFORM_OWNER_EMAIL.toLowerCase();
}
