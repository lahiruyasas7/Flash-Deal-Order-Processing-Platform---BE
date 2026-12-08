import { createHash } from 'node:crypto';
import { describe, expect, it, jest } from '@jest/globals';
import { ConflictException } from '@nestjs/common';
import { SELF_DECLARED_DEPS_METADATA } from '@nestjs/common/constants';
import { JwtService } from '@nestjs/jwt';
import { Argon2PasswordHasher } from './argon2-password-hasher.service.js';
import { AuthService } from './auth.service.js';
import type { AuthRepository, RegisteredCustomer } from './auth.repository.js';
import type { LoginRequest, RegisterRequest } from './auth.schemas.js';

describe('AuthService', () => {
  it('uses runtime injection tokens for interface-typed dependencies', () => {
    const dependencies: Array<{ index: number; param: unknown }> =
      Reflect.getMetadata(SELF_DECLARED_DEPS_METADATA, AuthService);

    expect(dependencies).toContainEqual({
      index: 1,
      param: Argon2PasswordHasher,
    });
    expect(dependencies).toContainEqual({
      index: 2,
      param: JwtService,
    });
  });

  const registerInput: RegisterRequest = {
    email: 'customer@example.com',
    password: 'a-valid-long-password',
  };
  const loginInput: LoginRequest = {
    email: 'customer@example.com',
    password: 'a-valid-long-password',
  };
  const customer: RegisteredCustomer = {
    id: 'b6dd2ad4-8f02-4496-a53c-6c2c82f81b5a',
    email: loginInput.email,
    role: 'CUSTOMER',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  };
  const makeRepository = (
    overrides: Partial<AuthRepository> = {},
  ): AuthRepository => ({
    createCustomer: async () => customer,
    findUserForLogin: async () => null,
    createRefreshSession: async () => undefined,
    rotateRefreshSession: async () => ({ status: 'invalid' }),
    revokeRefreshSession: async () => undefined,
    ...overrides,
  });
  const passwordHasher = {
    hash: async (password: string) => `hash:${password}`,
    verify: async (password: string, passwordHash: string | null) =>
      password === loginInput.password && passwordHash !== null,
  };
  const jwtService = {
    signAsync: async (payload: { sub: string; role: string }) =>
      payload.sub ? 'signed.access.token' : '',
  };

  it('hashes the password and returns only the customer profile', async () => {
    const hashPassword = jest.fn(
      async (password: string) => `hash:${password}`,
    );
    const createCustomer = jest.fn<AuthRepository['createCustomer']>();
    createCustomer.mockResolvedValue(customer);
    const service = new AuthService(
      makeRepository({ createCustomer }),
      { ...passwordHasher, hash: hashPassword },
      jwtService,
    );

    await expect(service.register(registerInput)).resolves.toEqual({
      data: customer,
    });
    expect(hashPassword).toHaveBeenCalledWith(registerInput.password);
    expect(createCustomer).toHaveBeenCalledWith(
      registerInput.email,
      `hash:${registerInput.password}`,
    );
  });

  it('maps a unique-email race to a conflict response', async () => {
    const uniqueConstraintError = Object.assign(new Error('duplicate'), {
      code: 'P2002',
    });
    const service = new AuthService(
      makeRepository({
        createCustomer: async () => {
          throw uniqueConstraintError;
        },
      }),
      passwordHasher,
      jwtService,
    );

    const error = await service
      .register(registerInput)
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
      makeRepository({
        createCustomer: async () => {
          throw persistenceError;
        },
      }),
      passwordHasher,
      jwtService,
    );

    await expect(service.register(registerInput)).rejects.toBe(
      persistenceError,
    );
  });

  it('issues a JWT and persists only a hash of the opaque refresh credential', async () => {
    const createRefreshSession =
      jest.fn<AuthRepository['createRefreshSession']>();
    createRefreshSession.mockResolvedValue(undefined);
    const signAsync = jest.fn(async (payload: { sub: string; role: string }) =>
      payload.sub ? 'signed.access.token' : '',
    );
    const service = new AuthService(
      makeRepository({
        findUserForLogin: async () => ({
          id: customer.id,
          email: customer.email,
          role: customer.role,
          passwordHash: 'stored-argon-hash',
        }),
        createRefreshSession,
      }),
      {
        hash: passwordHasher.hash,
        verify: async (password, passwordHash) =>
          password === loginInput.password &&
          passwordHash === 'stored-argon-hash',
      },
      { signAsync },
    );

    const before = Date.now();
    const result = await service.login(loginInput);

    expect(signAsync).toHaveBeenCalledWith({
      sub: customer.id,
      role: customer.role,
    });
    expect(result.accessToken).toBe('signed.access.token');
    expect(result.expiresIn).toBe(900);
    expect(result.user).toEqual({
      id: customer.id,
      email: customer.email,
      role: customer.role,
    });
    expect(createRefreshSession).toHaveBeenCalledTimes(1);
    const session = createRefreshSession.mock.calls[0][0];
    expect(session.userId).toBe(customer.id);
    expect(session.refreshTokenHash).toBe(
      createHash('sha256').update(result.refreshCredential).digest('hex'),
    );
    expect(session.refreshTokenHash).not.toBe(result.refreshCredential);
    expect(session.familyId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(session.expiresAt.getTime()).toBeGreaterThanOrEqual(
      before + 7 * 24 * 60 * 60 * 1000,
    );
  });

  it('returns the same unauthorized error for an unknown account and wrong password', async () => {
    const invalidCredentials = {
      status: 401,
      response: {
        statusCode: 401,
        message: 'Invalid email or password.',
      },
    };
    const missingAccountVerify = jest.fn(
      async (password: string, passwordHash: string | null) =>
        password === loginInput.password && passwordHash !== null,
    );
    const missingAccountService = new AuthService(
      makeRepository({ findUserForLogin: async () => null }),
      { hash: passwordHasher.hash, verify: missingAccountVerify },
      jwtService,
    );
    const missingAccountError = await missingAccountService
      .login(loginInput)
      .catch((error: unknown) => error);

    expect(missingAccountError).toMatchObject(invalidCredentials);
    expect(missingAccountVerify).toHaveBeenCalledWith(
      loginInput.password,
      null,
    );

    const wrongPasswordService = new AuthService(
      makeRepository({
        findUserForLogin: async () => ({
          id: customer.id,
          email: customer.email,
          role: customer.role,
          passwordHash: 'stored-argon-hash',
        }),
      }),
      {
        hash: passwordHasher.hash,
        verify: async () => false,
      },
      jwtService,
    );
    const wrongPasswordError = await wrongPasswordService
      .login(loginInput)
      .catch((error: unknown) => error);

    expect(wrongPasswordError).toMatchObject(invalidCredentials);
  });

  it('rotates a refresh credential and stores only its hash', async () => {
    const rotateRefreshSession =
      jest.fn<AuthRepository['rotateRefreshSession']>();
    rotateRefreshSession.mockResolvedValue({
      status: 'rotated',
      user: {
        id: customer.id,
        email: customer.email,
        role: customer.role,
      },
    });
    const signAsync = jest.fn(async (payload: { sub: string; role: string }) =>
      payload.sub ? 'refreshed.access.token' : '',
    );
    const service = new AuthService(
      makeRepository({ rotateRefreshSession }),
      passwordHasher,
      { signAsync },
    );
    const currentCredential = 'C'.repeat(43);
    const before = Date.now();

    const result = await service.refresh(currentCredential);

    expect(rotateRefreshSession).toHaveBeenCalledTimes(1);
    const rotation = rotateRefreshSession.mock.calls[0][0];
    expect(rotation.currentTokenHash).toBe(
      createHash('sha256').update(currentCredential).digest('hex'),
    );
    expect(rotation.nextTokenHash).toBe(
      createHash('sha256').update(result.refreshCredential).digest('hex'),
    );
    expect(rotation.nextTokenHash).not.toBe(result.refreshCredential);
    expect(rotation.nextSessionId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(rotation.nextExpiresAt.getTime()).toBeGreaterThanOrEqual(
      before + 7 * 24 * 60 * 60 * 1000,
    );
    expect(signAsync).toHaveBeenCalledWith({
      sub: customer.id,
      role: customer.role,
    });
    expect(result.accessToken).toBe('refreshed.access.token');
    expect(result.user).toEqual({
      id: customer.id,
      email: customer.email,
      role: customer.role,
    });
  });

  it.each(['invalid', 'reused'] as const)(
    'rejects a refresh result marked %s',
    async (status) => {
      const service = new AuthService(
        makeRepository({
          rotateRefreshSession: async () => ({ status }),
        }),
        passwordHasher,
        jwtService,
      );

      await expect(service.refresh('C'.repeat(43))).rejects.toMatchObject({
        status: 401,
        response: {
          statusCode: 401,
          message: 'Invalid or expired refresh credential.',
        },
      });
    },
  );

  it('hashes the presented logout credential before revoking its active session', async () => {
    const revokeRefreshSession =
      jest.fn<AuthRepository['revokeRefreshSession']>();
    revokeRefreshSession.mockResolvedValue(undefined);
    const service = new AuthService(
      makeRepository({ revokeRefreshSession }),
      passwordHasher,
      jwtService,
    );
    const credential = 'C'.repeat(43);

    await expect(service.logout(credential)).resolves.toBeUndefined();
    expect(revokeRefreshSession).toHaveBeenCalledWith(
      createHash('sha256').update(credential).digest('hex'),
      expect.any(Date),
    );
  });

  it('does not access persistence when logout has no credential', async () => {
    const revokeRefreshSession =
      jest.fn<AuthRepository['revokeRefreshSession']>();
    revokeRefreshSession.mockResolvedValue(undefined);
    const service = new AuthService(
      makeRepository({ revokeRefreshSession }),
      passwordHasher,
      jwtService,
    );

    await expect(service.logout(undefined)).resolves.toBeUndefined();
    expect(revokeRefreshSession).not.toHaveBeenCalled();
  });

  it('surfaces persistence failures during logout', async () => {
    const persistenceError = new Error('database unavailable');
    const service = new AuthService(
      makeRepository({
        revokeRefreshSession: async () => {
          throw persistenceError;
        },
      }),
      passwordHasher,
      jwtService,
    );

    await expect(service.logout('C'.repeat(43))).rejects.toBe(persistenceError);
  });
});
