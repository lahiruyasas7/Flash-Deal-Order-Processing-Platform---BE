import { describe, expect, it } from '@jest/globals';
import {
  loginRequestSchema,
  normalizedEmailSchema,
  passwordSchema,
  refreshCredentialSchema,
  registerRequestSchema,
} from './auth.schemas.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

describe('registration request validation', () => {
  it('trims and lowercases a valid email address', () => {
    expect(normalizedEmailSchema.parse('  Customer@Example.com  ')).toBe(
      'customer@example.com',
    );
  });

  it('enforces email and password limits and rejects unexpected fields', () => {
    expect(() => normalizedEmailSchema.parse('not-an-email')).toThrow();
    expect(() => passwordSchema.parse('x'.repeat(14))).toThrow();
    expect(passwordSchema.parse('x'.repeat(15))).toBe('x'.repeat(15));
    expect(passwordSchema.parse('x'.repeat(128))).toBe('x'.repeat(128));
    expect(() => passwordSchema.parse('x'.repeat(129))).toThrow();
    expect(() =>
      registerRequestSchema.parse({
        email: 'customer@example.com',
        password: 'a-valid-long-password',
        role: 'ADMIN',
      }),
    ).toThrow();
  });

  it('returns the normalized request and rejects invalid bodies through the pipe', () => {
    const pipe = new ZodValidationPipe(registerRequestSchema);

    expect(
      pipe.transform({
        email: 'Customer@Example.com',
        password: 'a-valid-long-password',
      }),
    ).toEqual({
      email: 'customer@example.com',
      password: 'a-valid-long-password',
    });
    expect(() =>
      pipe.transform({ email: 'invalid', password: 'short' }),
    ).toThrow('Validation failed');
  });

  it('validates login email and password without changing the password', () => {
    expect(
      loginRequestSchema.parse({
        email: 'Customer@Example.com',
        password: ' exact password ',
      }),
    ).toEqual({
      email: 'customer@example.com',
      password: ' exact password ',
    });
    expect(() =>
      loginRequestSchema.parse({
        email: 'customer@example.com',
        password: '',
      }),
    ).toThrow();
  });

  it('accepts only the opaque refresh credential format in the cookie', () => {
    expect(refreshCredentialSchema.parse('A'.repeat(43))).toBe('A'.repeat(43));
    expect(() => refreshCredentialSchema.parse('invalid')).toThrow();
    expect(() => refreshCredentialSchema.parse('A'.repeat(44))).toThrow();
  });
});
