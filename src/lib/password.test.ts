import { describe, expect, it } from 'vitest';
import { isPasswordAcceptable, passwordRules, passwordStrength } from './password';

const failing = (pw: string, ctx = {}) => passwordRules(pw, ctx).filter((r) => !r.ok).map((r) => r.id);

describe('passwordRules', () => {
  it('accepts a long mixed password', () => {
    expect(failing('Heron-Wing-42')).toEqual([]);
  });

  it('flags short, single-case and letters-only passwords', () => {
    expect(failing('short')).toEqual(['length', 'case', 'digit']);
    expect(failing('alllowercase1')).toEqual(['case']);
    expect(failing('NoNumbersHere')).toEqual(['digit']);
  });

  it('rejects the user\'s name or email name inside the password', () => {
    const ctx = { email: 'm.reed@rehab.example', firstName: 'Marcus', lastName: 'Reed' };
    expect(failing('Marcus2026!!', ctx)).toEqual(['personal']);
    expect(failing('xxREEDxx-2026', ctx)).toEqual(['personal']);
    expect(failing('Heron-Wing-42', ctx)).toEqual([]);
  });

  it('rejects common passwords even with digits and symbols added', () => {
    expect(failing('Password123!')).toContain('common');
    expect(failing('Wildlife2026')).toContain('common');
  });

  it('requires a change from the current password', () => {
    expect(failing('Heron-Wing-42', { current: 'Heron-Wing-42' })).toEqual(['changed']);
    expect(isPasswordAcceptable('Heron-Wing-43', { current: 'Heron-Wing-42' })).toBe(true);
  });
});

describe('passwordStrength', () => {
  it('is 0 whenever a rule fails', () => {
    expect(passwordStrength('')).toBe(0);
    expect(passwordStrength('password')).toBe(0);
  });

  it('grows with length and variety', () => {
    const fair = passwordStrength('Heronwing42');
    const strong = passwordStrength('Heron-Wing-42-Splint!');
    expect(fair).toBeGreaterThanOrEqual(1);
    expect(strong).toBe(4);
    expect(strong).toBeGreaterThan(fair);
  });

  it('penalises heavy repetition', () => {
    expect(passwordStrength('Aaaaaaaaaaaa1')).toBeLessThan(passwordStrength('Abcdefghijk1'));
  });
});
