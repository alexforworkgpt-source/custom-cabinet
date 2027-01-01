const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email);
}

export function isPasswordTooLong(password: string): boolean {
  return new TextEncoder().encode(password).byteLength > 72;
}
