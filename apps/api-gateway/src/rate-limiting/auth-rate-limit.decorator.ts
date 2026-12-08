import { SetMetadata } from '@nestjs/common';

export const AUTH_RATE_LIMIT_KEY = 'auth-rate-limit';

export interface AuthRateLimitPolicy {
  limit: number;
  ttlMilliseconds: number;
}

export function AuthRateLimit(
  limit: number,
  ttlMilliseconds: number,
): MethodDecorator {
  return SetMetadata(AUTH_RATE_LIMIT_KEY, { limit, ttlMilliseconds });
}
