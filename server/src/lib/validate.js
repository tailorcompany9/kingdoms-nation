const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_RE = /^[A-Za-z0-9_]{3,24}$/;

// A short list of the passwords that get accounts taken over first.
const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password123', '123456789', '1234567890', 'qwerty123',
  'iloveyou', 'admin123', 'welcome123', 'kingdoms', 'kingdoms123', 'letmein123',
  'aaaaaaaaaa', '1111111111', '0123456789', 'abcd123456',
]);

export function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

export function isEmail(value) {
  const v = normalizeEmail(value);
  return v.length <= 254 && EMAIL_RE.test(v);
}

export function isUsername(value) {
  return USERNAME_RE.test(String(value || ''));
}

export function passwordIssues(password) {
  const pw = String(password || '');
  const issues = [];
  if (pw.length < 10) issues.push('password_too_short');
  if (pw.length > 200) issues.push('password_too_long');
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) issues.push('password_needs_letter_and_digit');
  if (COMMON_PASSWORDS.has(pw.toLowerCase())) issues.push('password_too_common');
  return issues;
}

export function cleanText(value, { min = 0, max = 500 } = {}) {
  const text = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (text.length < min || text.length > max) return null;
  return text;
}

export function oneOf(value, allowed, fallback = null) {
  return allowed.includes(value) ? value : fallback;
}
