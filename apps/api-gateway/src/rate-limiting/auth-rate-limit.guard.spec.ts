import { describe, expect, it, jest } from '@jest/globals';
import { SELF_DECLARED_DEPS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthProxyController } from '../auth/auth-proxy.controller.js';
import { AuthRateLimitGuard } from './auth-rate-limit.guard.js';
import { RedisRateLimitService } from './redis-rate-limit.service.js';

describe('AuthRateLimitGuard', () => {
  it('uses the Redis rate-limit service as its runtime injection token', () => {
    const dependencies: Array<{ index: number; param: unknown }> =
      Reflect.getMetadata(SELF_DECLARED_DEPS_METADATA, AuthRateLimitGuard);

    expect(dependencies).toContainEqual({
      index: 1,
      param: RedisRateLimitService,
    });
  });

  function createContext(handler: AuthProxyController['login']): {
    context: ExecutionContext;
    setHeader: jest.Mock;
  } {
    const setHeader = jest.fn();
    const request = { ip: '192.0.2.10' } as Request;
    const response = { setHeader } as unknown as Response;
    const context = {
      getHandler: () => handler,
      getClass: () => AuthProxyController,
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext;
    return { context, setHeader };
  }

  it('allows requests within the configured limit and sets limit headers', async () => {
    const increment = jest.fn(async () => ({
      totalHits: 1,
      timeToExpire: 900,
      isBlocked: false,
      timeToBlockExpire: 0,
    }));
    const guard = new AuthRateLimitGuard(new Reflector(), { increment } as Pick<
      RedisRateLimitService,
      'increment'
    >);
    const { context, setHeader } = createContext(
      AuthProxyController.prototype.login,
    );

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(increment).toHaveBeenCalledWith(
      expect.stringContaining('192.0.2.10'),
      15 * 60 * 1000,
      10,
    );
    expect(setHeader).toHaveBeenCalledWith('X-RateLimit-Limit', 10);
    expect(setHeader).toHaveBeenCalledWith('X-RateLimit-Remaining', 9);
    expect(setHeader).toHaveBeenCalledWith('X-RateLimit-Reset', 900);
    expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });

  it('returns 429 with Retry-After when the route limit is exceeded', async () => {
    const increment = jest.fn(async () => ({
      totalHits: 11,
      timeToExpire: 300,
      isBlocked: true,
      timeToBlockExpire: 300,
    }));
    const guard = new AuthRateLimitGuard(new Reflector(), { increment } as Pick<
      RedisRateLimitService,
      'increment'
    >);
    const { context, setHeader } = createContext(
      AuthProxyController.prototype.login,
    );

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      status: 429,
    });
    expect(setHeader).toHaveBeenCalledWith('Retry-After', 300);
    expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });
});
