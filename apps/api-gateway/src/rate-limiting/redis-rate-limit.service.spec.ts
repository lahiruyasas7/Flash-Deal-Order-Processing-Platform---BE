import { describe, expect, it, jest } from '@jest/globals';
import { ServiceUnavailableException } from '@nestjs/common';
import type { RedisClientType } from 'redis';
import { AuthProxyController } from '../auth/auth-proxy.controller.js';
import { AUTH_RATE_LIMIT_KEY } from './auth-rate-limit.decorator.js';
import { RedisRateLimitService } from './redis-rate-limit.service.js';

describe('RedisRateLimitService', () => {
  const routeLimits: Array<[keyof AuthProxyController, number, number]> = [
    ['register', 5, 60 * 60 * 1000],
    ['login', 10, 15 * 60 * 1000],
    ['refresh', 30, 15 * 60 * 1000],
    ['logout', 20, 15 * 60 * 1000],
  ];

  it.each(routeLimits)(
    'configures %s with its documented route limit',
    (route, limit, ttl) => {
      const handler = AuthProxyController.prototype[route] as object;
      expect(Reflect.getMetadata(AUTH_RATE_LIMIT_KEY, handler)).toEqual({
        limit,
        ttlMilliseconds: ttl,
      });
    },
  );

  function createService(connected = true) {
    const listeners = new Map<string, () => void>();
    const client = {
      isReady: connected,
      isOpen: connected,
      on: jest.fn((event: string, listener: () => void) => {
        listeners.set(event, listener);
        return client;
      }),
      eval: jest.fn(async () => [1, 900, 0, 0]),
      close: jest.fn(async () => undefined),
    };
    const service = new RedisRateLimitService(
      client as unknown as RedisClientType,
    );
    return { client, listeners, service };
  }

  it('uses the atomic Redis script and returns its sliding-window record', async () => {
    const { client, service } = createService();

    await expect(
      service.increment('hashed-request-key', 60_000, 10),
    ).resolves.toEqual({
      totalHits: 1,
      timeToExpire: 900,
      isBlocked: false,
      timeToBlockExpire: 0,
    });

    expect(client.eval).toHaveBeenCalledWith(
      expect.stringContaining('ZREMRANGEBYSCORE'),
      expect.objectContaining({
        keys: [
          expect.stringMatching(/^flash-deal:gateway:auth-rate-limit:v1:/),
        ],
        arguments: ['60000', '10', expect.any(String)],
      }),
    );
  });

  it('fails closed if Redis is disconnected', async () => {
    const { client, service } = createService(false);

    await expect(
      service.increment('request-key', 60_000, 10),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(client.eval).not.toHaveBeenCalled();
  });

  it('fails closed if the atomic increment fails', async () => {
    const { client, service } = createService();
    client.eval.mockRejectedValue(new Error('Redis unavailable'));

    await expect(
      service.increment('request-key', 60_000, 10),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('rejects invalid Redis responses rather than allowing a request', async () => {
    const { client, service } = createService();
    client.eval.mockResolvedValue([1, Number.NaN, 0, 0]);

    await expect(
      service.increment('request-key', 60_000, 10),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
