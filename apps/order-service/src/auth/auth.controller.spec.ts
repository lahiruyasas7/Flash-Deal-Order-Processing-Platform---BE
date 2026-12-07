import { describe, expect, it, jest } from '@jest/globals';
import type { Request, Response } from 'express';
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

  it('rotates the cookie without returning the refresh credential in JSON', async () => {
    const expiresAt = new Date('2026-12-05T00:00:00.000Z');
    const refresh = jest.fn(async () => ({
      accessToken: 'refreshed.access.token',
      expiresIn: 900,
      refreshCredential: 'B'.repeat(43),
      refreshExpiresAt: expiresAt,
      user: {
        id: 'b6dd2ad4-8f02-4496-a53c-6c2c82f81b5a',
        email: 'customer@example.com',
        role: 'CUSTOMER' as const,
      },
    }));
    const cookie = jest.fn();
    const clearCookie = jest.fn();
    const setHeader = jest.fn();
    const controller = new AuthController(
      { refresh } as never,
      { get: () => 'development' } as never,
    );

    const result = await controller.refresh(
      {
        cookies: { refresh_token: 'A'.repeat(43) },
      } as unknown as Request,
      { cookie, clearCookie, setHeader } as unknown as Response,
    );

    expect(refresh).toHaveBeenCalledWith('A'.repeat(43));
    expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(cookie).toHaveBeenCalledWith(
      'refresh_token',
      'B'.repeat(43),
      expect.objectContaining({
        httpOnly: true,
        secure: false,
        sameSite: 'lax',
        path: '/api/v1/auth',
        expires: expiresAt,
      }),
    );
    expect(result).toEqual({
      data: {
        accessToken: 'refreshed.access.token',
        tokenType: 'Bearer',
        expiresIn: 900,
        user: {
          id: 'b6dd2ad4-8f02-4496-a53c-6c2c82f81b5a',
          email: 'customer@example.com',
          role: 'CUSTOMER',
        },
      },
    });
    expect(JSON.stringify(result)).not.toContain('B'.repeat(43));
    expect(clearCookie).not.toHaveBeenCalled();
  });

  it('rejects a missing refresh cookie and clears it', async () => {
    const refresh = jest.fn();
    const clearCookie = jest.fn();
    const controller = new AuthController(
      { refresh } as never,
      { get: () => 'development' } as never,
    );

    await expect(
      controller.refresh(
        { cookies: {} } as unknown as Request,
        { clearCookie, setHeader: jest.fn() } as unknown as Response,
      ),
    ).rejects.toMatchObject({
      status: 401,
      response: {
        statusCode: 401,
        message: 'Invalid or expired refresh credential.',
      },
    });

    expect(refresh).not.toHaveBeenCalled();
    expect(clearCookie).toHaveBeenCalledWith(
      'refresh_token',
      expect.objectContaining({
        httpOnly: true,
        sameSite: 'lax',
        path: '/api/v1/auth',
      }),
    );
  });

  it('revokes the presented refresh session and clears its cookie on logout', async () => {
    const logout = jest.fn(async () => undefined);
    const clearCookie = jest.fn();
    const setHeader = jest.fn();
    const controller = new AuthController(
      { logout } as never,
      { get: () => 'production' } as never,
    );

    await expect(
      controller.logout(
        {
          cookies: { refresh_token: 'C'.repeat(43) },
        } as unknown as Request,
        { clearCookie, setHeader } as unknown as Response,
      ),
    ).resolves.toBeUndefined();

    expect(logout).toHaveBeenCalledWith('C'.repeat(43));
    expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(clearCookie).toHaveBeenCalledWith('refresh_token', {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/api/v1/auth',
    });
  });

  it.each([undefined, 'malformed'])(
    'clears the cookie idempotently when logout has no valid credential: %s',
    async (credential) => {
      const logout = jest.fn(async () => undefined);
      const clearCookie = jest.fn();
      const controller = new AuthController(
        { logout } as never,
        { get: () => 'development' } as never,
      );

      await expect(
        controller.logout(
          {
            cookies: credential ? { refresh_token: credential } : {},
          } as unknown as Request,
          { clearCookie, setHeader: jest.fn() } as unknown as Response,
        ),
      ).resolves.toBeUndefined();

      expect(logout).not.toHaveBeenCalled();
      expect(clearCookie).toHaveBeenCalledWith(
        'refresh_token',
        expect.objectContaining({
          httpOnly: true,
          secure: false,
          sameSite: 'lax',
          path: '/api/v1/auth',
        }),
      );
    },
  );

  it('clears the cookie even when session revocation fails and propagates the failure', async () => {
    const persistenceError = new Error('database unavailable');
    const logout = jest.fn(async () => {
      throw persistenceError;
    });
    const clearCookie = jest.fn();
    const controller = new AuthController(
      { logout } as never,
      { get: () => 'development' } as never,
    );

    await expect(
      controller.logout(
        {
          cookies: { refresh_token: 'C'.repeat(43) },
        } as unknown as Request,
        { clearCookie, setHeader: jest.fn() } as unknown as Response,
      ),
    ).rejects.toBe(persistenceError);

    expect(clearCookie).toHaveBeenCalled();
  });
});
