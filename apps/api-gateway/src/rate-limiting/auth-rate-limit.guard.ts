import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import {
  RedisRateLimitService,
  type RateLimitRecord,
} from './redis-rate-limit.service.js';
import {
  AUTH_RATE_LIMIT_KEY,
  type AuthRateLimitPolicy,
} from './auth-rate-limit.decorator.js';

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(RedisRateLimitService)
    private readonly rateLimit: Pick<RedisRateLimitService, 'increment'>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const policy = this.reflector.get<AuthRateLimitPolicy>(
      AUTH_RATE_LIMIT_KEY,
      context.getHandler(),
    );
    if (!policy) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    response.setHeader('Cache-Control', 'no-store');
    const tracker = request.ip;
    if (!tracker) {
      throw new Error('Unable to determine request IP for rate limiting.');
    }

    const result = await this.rateLimit.increment(
      `${context.getClass().name}-${context.getHandler().name}-${tracker}`,
      policy.ttlMilliseconds,
      policy.limit,
    );

    this.setRateLimitHeaders(response, policy, result);
    if (result.isBlocked) {
      response.setHeader('Retry-After', result.timeToBlockExpire);
      throw new HttpException(
        'Too many requests.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }

  private setRateLimitHeaders(
    response: Response,
    policy: AuthRateLimitPolicy,
    result: RateLimitRecord,
  ): void {
    response.setHeader('X-RateLimit-Limit', policy.limit);
    response.setHeader(
      'X-RateLimit-Remaining',
      Math.max(0, policy.limit - result.totalHits),
    );
    response.setHeader('X-RateLimit-Reset', result.timeToExpire);
  }
}
