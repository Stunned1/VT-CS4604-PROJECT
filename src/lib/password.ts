// Password rules for changing a password, shared by the form and its tests.
// Supabase Auth still applies its own server-side minimum; these are stricter.

export const MIN_PASSWORD_LENGTH = 10;

/** Passwords too predictable to allow, compared case-insensitively after removing digits/symbols. */
const COMMON = new Set([
  'password', 'passw', 'qwerty', 'qwertyuiop', 'letmein', 'welcome', 'admin', 'iloveyou',
  'monkey', 'dragon', 'sunshine', 'football', 'baseball', 'abc', 'abcdef', 'rehab', 'wildlife',
]);

export interface PasswordContext {
  /** The signed-in user's email; its name part must not appear in the password. */
  email?: string;
  firstName?: string;
  lastName?: string;
  /** The current password; the new one must differ. */
  current?: string;
}

export interface PasswordRule {
  id: 'length' | 'case' | 'digit' | 'personal' | 'common' | 'changed';
  label: string;
  ok: boolean;
}

/** Every rule the new password must pass, in display order. */
export function passwordRules(pw: string, ctx: PasswordContext = {}): PasswordRule[] {
  const lower = pw.toLowerCase();
  const personal = [ctx.email?.split('@')[0], ctx.firstName, ctx.lastName]
    .map((s) => s?.trim().toLowerCase() ?? '')
    .filter((s) => s.length >= 3);
  const letters = lower.replace(/[^a-z]/g, '');
  return [
    { id: 'length', label: `At least ${MIN_PASSWORD_LENGTH} characters`, ok: pw.length >= MIN_PASSWORD_LENGTH },
    { id: 'case', label: 'Upper- and lowercase letters', ok: /[a-z]/.test(pw) && /[A-Z]/.test(pw) },
    { id: 'digit', label: 'A number or symbol', ok: /[^A-Za-z]/.test(pw) },
    { id: 'personal', label: 'Does not contain your name or email', ok: !personal.some((p) => lower.includes(p)) },
    { id: 'common', label: 'Not a common password', ok: pw.length === 0 || !COMMON.has(letters) },
    { id: 'changed', label: 'Different from your current password', ok: !ctx.current || pw !== ctx.current },
  ];
}

export type Strength = 0 | 1 | 2 | 3 | 4;
export const STRENGTH_LABELS = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'] as const;

/**
 * Rough strength from length and character variety. 0 whenever a rule fails,
 * so the meter never calls a rejected password "good".
 */
export function passwordStrength(pw: string, ctx: PasswordContext = {}): Strength {
  if (!pw || passwordRules(pw, ctx).some((r) => !r.ok)) return 0;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(pw)).length;
  const unique = new Set(pw).size;
  let score = 1;
  if (pw.length >= 14) score++;
  if (pw.length >= 18) score++;
  if (classes >= 3) score++;
  if (classes === 4 && pw.length >= 12) score++;
  if (unique < pw.length / 2) score--; // lots of repeats, e.g. "Aaaaaaaaaa1"
  return Math.max(1, Math.min(4, score)) as Strength;
}

export function isPasswordAcceptable(pw: string, ctx: PasswordContext = {}): boolean {
  return passwordRules(pw, ctx).every((r) => r.ok);
}
