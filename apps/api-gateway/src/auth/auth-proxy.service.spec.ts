import { describe, expect, it, jest } from '@jest/globals';
import { BadGatewayException, GatewayTimeoutException } from '@nestjs/common';
import { AuthProxyService } from './auth-proxy.service.js';
import type { AuthProxyRequest } from './auth-proxy.service.js';

describe('AuthProxyService', () => {
  const request: AuthProxyRequest = {
    path: '/api/v1/auth/login',
    body: { email: 'customer@example.com', password: 'secret-password' },
    headers: {
      accept: 'application/json',
      contentType: 'application/json',
      cookie: 'refresh_token=opaque-value',
      origin: 'http://localhost:3000',
    },
  };

  it('forwards only required auth headers and preserves upstream response headers/body', async () => {
    const data = Buffer.from(
      JSON.stringify({ data: { accessToken: 'access-token' } }),
    );
    const axiosRequest = jest.fn(async () => ({
      status: 200,
      data,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'set-cookie': [
          'refresh_token=next-value; HttpOnly; Path=/api/v1/auth',
          'preference=dark; Path=/',
        ],
        'x-internal-service': 'must-not-forward',
      },
    }));
    const service = new AuthProxyService({
      axiosRef: { request: axiosRequest },
    } as never);

    const result = await service.forward(request);

    expect(axiosRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        url: request.path,
        data: request.body,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Cookie: 'refresh_token=opaque-value',
          Origin: 'http://localhost:3000',
        },
        timeout: 5000,
        maxRedirects: 0,
        validateStatus: expect.any(Function),
      }),
    );
    expect(result).toEqual({
      status: 200,
      body: data,
      headers: {
        contentType: 'application/json; charset=utf-8',
        cacheControl: 'no-store',
        setCookie: [
          'refresh_token=next-value; HttpOnly; Path=/api/v1/auth',
          'preference=dark; Path=/',
        ],
      },
    });
    expect(result.headers).not.toHaveProperty('x-internal-service');
  });

  it('returns upstream client errors without converting their status', async () => {
    const axiosRequest = jest.fn(async () => ({
      status: 401,
      data: Buffer.from('{"statusCode":401}'),
      headers: { 'content-type': 'application/json' },
    }));
    const service = new AuthProxyService({
      axiosRef: { request: axiosRequest },
    } as never);

    await expect(service.forward(request)).resolves.toMatchObject({
      status: 401,
      body: Buffer.from('{"statusCode":401}'),
    });
  });

  it('preserves a single upstream Set-Cookie header', async () => {
    const axiosRequest = jest.fn(async () => ({
      status: 200,
      data: Buffer.from('{"ok":true}'),
      headers: {
        'set-cookie': 'refresh_token=new-value; HttpOnly; Path=/api/v1/auth',
      },
    }));
    const service = new AuthProxyService({
      axiosRef: { request: axiosRequest },
    } as never);

    await expect(service.forward(request)).resolves.toMatchObject({
      headers: {
        setCookie: ['refresh_token=new-value; HttpOnly; Path=/api/v1/auth'],
      },
    });
  });

  it('returns a gateway timeout when the Order Service request times out', async () => {
    const timeoutError = Object.assign(new Error('timeout'), {
      isAxiosError: true,
      code: 'ECONNABORTED',
    });
    const axiosRequest = jest.fn(async () => {
      throw timeoutError;
    });
    const service = new AuthProxyService({
      axiosRef: { request: axiosRequest },
    } as never);

    await expect(service.forward(request)).rejects.toBeInstanceOf(
      GatewayTimeoutException,
    );
  });

  it('returns bad gateway for upstream connection errors', async () => {
    const connectionError = Object.assign(new Error('connection refused'), {
      isAxiosError: true,
      code: 'ECONNREFUSED',
    });
    const axiosRequest = jest.fn(async () => {
      throw connectionError;
    });
    const service = new AuthProxyService({
      axiosRef: { request: axiosRequest },
    } as never);

    await expect(service.forward(request)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });

  it('does not hide unexpected programming errors', async () => {
    const unexpectedError = new Error('unexpected');
    const axiosRequest = jest.fn(async () => {
      throw unexpectedError;
    });
    const service = new AuthProxyService({
      axiosRef: { request: axiosRequest },
    } as never);

    await expect(service.forward(request)).rejects.toBe(unexpectedError);
  });
});
