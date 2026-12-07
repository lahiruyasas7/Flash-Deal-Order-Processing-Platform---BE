import { describe, expect, it } from '@jest/globals';
import { ForbiddenException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { AllowedOriginGuard } from './allowed-origin.guard.js';

describe('AllowedOriginGuard', () => {
  const makeContext = (origin?: string) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ headers: { origin } }),
      }),
    }) as ExecutionContext;

  it('allows an exact configured origin', () => {
    const guard = new AllowedOriginGuard({
      get: () => ['http://localhost:3000'],
    } as never);

    expect(guard.canActivate(makeContext('http://localhost:3000'))).toBe(true);
  });

  it.each([undefined, 'http://localhost:3001', 'null'])(
    'rejects missing or unconfigured origins: %s',
    (origin) => {
      const guard = new AllowedOriginGuard({
        get: () => ['http://localhost:3000'],
      } as never);

      expect(() => guard.canActivate(makeContext(origin))).toThrow(
        ForbiddenException,
      );
    },
  );
});
