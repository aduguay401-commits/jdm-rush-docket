/**
 * Normalize a North American phone number to E.164 format (+1XXXXXXXXXX).
 * Handles: "2042304683", "12042304683", "+12042304683", "(204) 230-4683", etc.
 * Returns null if the number can't be normalized.
 */
export function normalizePhoneToE164(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');

  // A supplied country code takes precedence over North American inference.
  if (/^\+[0-9 ().-]+$/.test(raw.trim()) && /^[2-9]\d{6,14}$/.test(digits)) return '+' + digits;

  if (digits.length === 10) {
    return `+1${digits}`;
  }

  if (digits.length === 11 && digits.startsWith('1')) {
    return `+${digits}`;
  }

  // Already in E.164? Accept it.
  if (raw.startsWith('+') && /^\+\d{7,15}$/.test(raw)) {
    return raw;
  }

  return null;
}
