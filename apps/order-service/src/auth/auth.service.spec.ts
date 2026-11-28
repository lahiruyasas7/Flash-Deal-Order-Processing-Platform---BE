import { describe, expect, it, jest } from '@jest/globals';
import { ConflictException } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import type { RegisterRequest } from './auth.schemas.js';
import type { RegisteredCustomer } from './auth.repository.js';

describe('AuthService', () => {
  const input: RegisterRequest = {
    email: 'customer@example.com',
    password: 'a-valid-long-password',
  };
  const createdCustomer: RegisteredCustomer = {
    id: 'b6dd2ad4-8f02-4496-a53c-6c2c82f81b5a',
    email: input.email,
    role: 'CUSTOMER',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  it('hashes the password and returns only the customer profile', async () => {
    const hashPassword = jest.fn(
      async (password: string) => `hash:${password}`,
    );
    const createCustomer = jest.fn(async () => createdCustomer);
    const service = new AuthService({ createCustomer }, { hash: hashPassword });

    await expect(service.register(input)).resolves.toEqual({
      data: createdCustomer,
    });
    expect(hashPassword).toHaveBeenCalledWith(input.password);
    expect(createCustomer).toHaveBeenCalledWith(
      input.email,
      `hash:${input.password}`,
    );
  });

  it('maps a unique-email race to a conflict response', async () => {
    const uniqueConstraintError = Object.assign(new Error('duplicate'), {
      code: 'P2002',
    });
    const service = new AuthService(
      {
        createCustomer: async () => {
          throw uniqueConstraintError;
        },
      },
      { hash: async () => 'hash' },
    );

    const error = await service
      .register(input)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictException);
    if (error instanceof ConflictException) {
      expect(error.getStatus()).toBe(409);
      expect(error.getResponse()).toEqual({
        message: 'Email is already registered.',
        error: 'Conflict',
        statusCode: 409,
      });
    }
  });

  it('rethrows unexpected persistence errors', async () => {
    const persistenceError = new Error('database unavailable');
    const service = new AuthService(
      {
        createCustomer: async () => {
          throw persistenceError;
        },
      },
      { hash: async () => 'hash' },
    );

    await expect(service.register(input)).rejects.toBe(persistenceError);
  });
});
