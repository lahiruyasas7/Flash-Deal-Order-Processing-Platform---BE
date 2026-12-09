import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import type { RedisClientType } from 'redis';

export const GATEWAY_REDIS_CLIENT = Symbol('GATEWAY_REDIS_CLIENT');

export interface RateLimitRecord {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

const RATE_LIMIT_KEY_PREFIX = 'flash-deal:gateway:auth-rate-limit:v1';
const RATE_LIMIT_SCRIPT = `
local key = KEYS[1]
local ttl = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local member = ARGV[3]
local redisTime = redis.call('TIME')
local now = tonumber(redisTime[1]) * 1000 + math.floor(tonumber(redisTime[2]) / 1000)

redis.call('ZREMRANGEBYSCORE', key, '-inf', now - ttl)
local hits = tonumber(redis.call('ZCARD', key))
local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
local resetMilliseconds = ttl
if oldest[2] then
  resetMilliseconds = math.max(1, tonumber(oldest[2]) + ttl - now)
end
local resetSeconds = math.ceil(resetMilliseconds / 1000)

if hits >= limit then
  return { hits + 1, resetSeconds, 1, resetSeconds }
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, ttl)
return { hits + 1, resetSeconds, 0, 0 }
`;

@Injectable()
export class RedisRateLimitService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisRateLimitService.name);
  private hasLoggedUnavailable = false;

  constructor(
    @Inject(GATEWAY_REDIS_CLIENT)
    private readonly client: RedisClientType,
  ) {
    this.client.on('error', () => this.logUnavailable());
    this.client.on('ready', () => {
      this.hasLoggedUnavailable = false;
    });
  }

  onModuleInit(): void {
    void this.client.connect().catch(() => this.logUnavailable());
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.isOpen) {
      await this.client.close();
    }
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
  ): Promise<RateLimitRecord> {
    if (
      !Number.isSafeInteger(ttl) ||
      ttl <= 0 ||
      !Number.isSafeInteger(limit) ||
      limit <= 0
    ) {
      throw new Error('Redis throttling requires positive integer limits.');
    }
    if (!this.client.isReady) {
      this.logUnavailable();
      throw this.unavailableException();
    }

    const hashedKey = createHash('sha256').update(key).digest('hex');
    const redisKey = `${RATE_LIMIT_KEY_PREFIX}:${hashedKey}`;

    try {
      const result = await this.client.eval(RATE_LIMIT_SCRIPT, {
        keys: [redisKey],
        arguments: [String(ttl), String(limit), randomUUID()],
      });
      const record = this.parseStorageRecord(result);
      this.hasLoggedUnavailable = false;
      return record;
    } catch {
      this.logUnavailable();
      throw this.unavailableException();
    }
  }

  private parseStorageRecord(result: unknown): RateLimitRecord {
    if (
      !Array.isArray(result) ||
      result.length !== 4 ||
      !result.every((value: unknown) => typeof value === 'number')
    ) {
      throw new Error('Redis returned an invalid rate-limit record.');
    }

    const [totalHits, timeToExpire, blocked, timeToBlockExpire] = result;
    if (
      !Number.isSafeInteger(totalHits) ||
      !Number.isSafeInteger(timeToExpire) ||
      (blocked !== 0 && blocked !== 1) ||
      !Number.isSafeInteger(timeToBlockExpire)
    ) {
      throw new Error('Redis returned an invalid rate-limit record.');
    }

    return {
      totalHits,
      timeToExpire,
      isBlocked: blocked === 1,
      timeToBlockExpire,
    };
  }

  private logUnavailable(): void {
    if (this.hasLoggedUnavailable) {
      return;
    }
    this.logger.error(
      'Redis rate-limit storage is unavailable; authentication requests will fail closed.',
    );
    this.hasLoggedUnavailable = true;
  }

  private unavailableException(): ServiceUnavailableException {
    return new ServiceUnavailableException(
      'Authentication requests are temporarily unavailable.',
    );
  }
}
