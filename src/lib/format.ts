/** "2026-10-02" -> "Oct 2, 2026" (date-only values are not shifted by time zone). */
export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  return new Date(value).toLocaleString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

/** Today's date as YYYY-MM-DD in the user's local time zone. */
export function todayISO(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export function speciesLabel(common: string | null | undefined, scientific: string | null | undefined): string {
  return common || scientific || 'Unknown species';
}

export function sexLabel(sex: string): string {
  return sex === 'M' ? 'Male' : sex === 'F' ? 'Female' : 'Unknown';
}

export function initials(first: string, last: string): string {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

/** Returns an error string, or '' when the value is acceptable. */
export function validatePhone(phone: string): string {
  if (!phone.trim()) return '';
  return /^[0-9+() .-]{7,20}$/.test(phone.trim()) ? '' : 'Use 7–20 digits, spaces or + ( ) . -';
}
