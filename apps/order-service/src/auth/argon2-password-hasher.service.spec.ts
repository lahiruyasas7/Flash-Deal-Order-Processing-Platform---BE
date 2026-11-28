import { describe, expect, it } from '@jest/globals';
import * as argon2 from 'argon2';
import { Argon2PasswordHasher } from './argon2-password-hasher.service.js';

describe('Argon2PasswordHasher', () => {
  it('creates a verifiable Argon2id hash', async () => {
    const password = 'a-valid-long-password';
    const hash = await new Argon2PasswordHasher().hash(password);

    expect(hash).not.toBe(password);
    expect(hash.startsWith('$argon2id$')).toBe(true);
    await expect(argon2.verify(hash, password)).resolves.toBe(true);
  });
});
