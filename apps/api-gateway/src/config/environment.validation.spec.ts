import { describe, expect, it } from '@jest/globals';
import { validateGatewayEnvironment } from './environment.validation.js';

describe('validateGatewayEnvironment', () => {
  const validEnvironment = {
    ORDER_SERVICE_URL: 'http://127.0.0.1:3001',
    REDIS_URL: 'redis://localhost:6379',
    AUTH_ALLOWED_ORIGINS: 'http://localhost:3000',
  };

  it('validates required service and browser configuration', () => {
    expect(validateGatewayEnvironment(validEnvironment)).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      ORDER_SERVICE_URL: validEnvironment.ORDER_SERVICE_URL,
      REDIS_URL: validEnvironment.REDIS_URL,
      AUTH_ALLOWED_ORIGINS: ['http://localhost:3000'],
    });
  });

  it('rejects unsupported Redis URL protocols', () => {
    expect(() =>
      validateGatewayEnvironment({
        ...validEnvironment,
        REDIS_URL: 'http://localhost:6379',
      }),
    ).toThrow();
  });

  it('normalizes a trailing slash on the upstream service origin', () => {
    expect(
      validateGatewayEnvironment({
        ...validEnvironment,
        ORDER_SERVICE_URL: 'http://127.0.0.1:3001/',
      }).ORDER_SERVICE_URL,
    ).toBe('http://127.0.0.1:3001');
  });

  it('rejects credentials, paths, and unsupported schemes in the upstream URL', () => {
    for (const ORDER_SERVICE_URL of [
      'ftp://127.0.0.1:3001',
      'http://user:password@127.0.0.1:3001',
      'http://127.0.0.1:3001/internal',
    ]) {
      expect(() =>
        validateGatewayEnvironment({
          ...validEnvironment,
          ORDER_SERVICE_URL,
        }),
      ).toThrow();
    }
  });

  it('rejects non-HTTPS production browser origins', () => {
    expect(() =>
      validateGatewayEnvironment({
        ...validEnvironment,
        NODE_ENV: 'production',
        AUTH_ALLOWED_ORIGINS: 'http://app.example.com',
      }),
    ).toThrow();
  });
});
