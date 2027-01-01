import { describe, expect, it } from 'vitest';
import { isValidEmail, isPasswordTooLong } from './validation';

describe('isValidEmail', () => {
  it('accepts common addresses', () => {
    expect(isValidEmail('user@example.com')).toBe(true);
    expect(isValidEmail('a.b+tag@sub.domain.io')).toBe(true);
  });

  it('rejects malformed addresses', () => {
    expect(isValidEmail('')).toBe(false);
    expect(isValidEmail('plain')).toBe(false);
    expect(isValidEmail('user@host')).toBe(false);
    expect(isValidEmail('user @example.com')).toBe(false);
    expect(isValidEmail('user@exa mple.com')).toBe(false);
  });
});

it('accepts 72 UTF-8 bytes but rejects even one extra byte', () => {
  const full = 'я'.repeat(34) + '😀';
  expect(isPasswordTooLong(full)).toBe(false);
  expect(isPasswordTooLong(`${full}a`)).toBe(true);
  expect(isPasswordTooLong('a'.repeat(73))).toBe(true);
});
