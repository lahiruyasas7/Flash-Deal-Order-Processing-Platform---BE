import { describe, expect, it, jest } from '@jest/globals';
import type { Response } from 'express';
import { AuthController } from './auth.controller.js';

describe('AuthController login response', () => {
  it('sets the refresh credential as a protected cookie and omits it from JSON', async () => {
    const expiresAt = new Date('2026-12-05T00:00:00.000Z');
    const login = jest.fn(async () => ({
      accessToken: 'signed.access.token',
      expiresIn: 900,
      refreshCredential: 'opaque-refresh-secret',
      refreshExpiresAt: expiresAt,
      user: {
        id: 'b6dd2ad4-8f02-4496-a53c-6c2c82f81b5a',
        email: 'customer@example.com',
        role: 'CUSTOMER' as const,
      },
    }));
    const cookie = jest.fn();
    const setHeader = jest.fn();
    const controller = new AuthController(
      { login } as never,
      { get: () => 'production' } as never,
    );

    const response = { cookie, setHeader } as unknown as Response;
    const result = await controller.login(
      { email: 'customer@example.com', password: 'a-valid-long-password' },
      response,
    );

    expect(cookie).toHaveBeenCalledWith(
      'refresh_token',
      'opaque-refresh-secret',
      {
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/api/v1/auth',
        expires: expiresAt,
      },
    );
    expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(result).toEqual({
      data: {
        accessToken: 'signed.access.token',
        tokenType: 'Bearer',
        expiresIn: 900,
        user: {
          id: 'b6dd2ad4-8f02-4496-a53c-6c2c82f81b5a',
          email: 'customer@example.com',
          role: 'CUSTOMER',
        },
      },
    });
    expect(JSON.stringify(result)).not.toContain('opaque-refresh-secret');
  });
});
