import { describe, expect, it } from '@jest/globals';
import { validateEnvironment } from './environment.validation.js';

describe('validateEnvironment', () => {
  const validEnvironment = {
    ORDER_DATABASE_URL:
      'postgresql://user:password@localhost:5432/order_service',
    ACCESS_TOKEN_SECRET: 'local-development-secret-32-bytes-minimum',
    AUTH_ALLOWED_ORIGINS: 'http://localhost:3000',
  };

  it('applies defaults and accepts the Order Service database URL', () => {
    expect(validateEnvironment(validEnvironment)).toEqual({
      NODE_ENV: 'development',
      PORT: 3001,
      ORDER_DATABASE_URL: validEnvironment.ORDER_DATABASE_URL,
      ACCESS_TOKEN_SECRET: validEnvironment.ACCESS_TOKEN_SECRET,
      AUTH_ALLOWED_ORIGINS: ['http://localhost:3000'],
    });
  });

  it('coerces and validates the port', () => {
    expect(
      validateEnvironment({ ...validEnvironment, PORT: '3100' }).PORT,
    ).toBe(3100);
    expect(() =>
      validateEnvironment({ ...validEnvironment, PORT: '70000' }),
    ).toThrow();
  });

  it('rejects a database URL with a non-PostgreSQL scheme', () => {
    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        ORDER_DATABASE_URL: 'mysql://user:password@localhost:3306/orders',
      }),
    ).toThrow();
  });

  it('rejects an absent or too-short access-token signing secret', () => {
    expect(() =>
      validateEnvironment({
        ORDER_DATABASE_URL: validEnvironment.ORDER_DATABASE_URL,
        ACCESS_TOKEN_SECRET: 'too-short',
      }),
    ).toThrow();
    expect(() =>
      validateEnvironment({
        ORDER_DATABASE_URL: validEnvironment.ORDER_DATABASE_URL,
      }),
    ).toThrow();
  });

  it('accepts a comma-separated origin list and rejects unsafe origins', () => {
    expect(
      validateEnvironment({
        ...validEnvironment,
        AUTH_ALLOWED_ORIGINS: 'http://localhost:3000, https://app.example.com',
      }).AUTH_ALLOWED_ORIGINS,
    ).toEqual(['http://localhost:3000', 'https://app.example.com']);

    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        AUTH_ALLOWED_ORIGINS: 'http://app.example.com/path',
      }),
    ).toThrow();
    expect(() =>
      validateEnvironment({
        ...validEnvironment,
        AUTH_ALLOWED_ORIGINS: 'https://app.example.com/',
      }),
    ).toThrow();
  });
});
