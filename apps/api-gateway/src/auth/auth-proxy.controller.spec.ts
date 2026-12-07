import { describe, expect, it, jest } from '@jest/globals';
import type { Request, Response } from 'express';
import { AuthProxyController } from './auth-proxy.controller.js';
import type { AuthProxyRequest } from './auth-proxy.service.js';

describe('AuthProxyController', () => {
  const endpoints: Array<
    [keyof AuthProxyController, AuthProxyRequest['path']]
  > = [
    ['register', '/api/v1/auth/register'],
    ['login', '/api/v1/auth/login'],
    ['refresh', '/api/v1/auth/refresh'],
    ['logout', '/api/v1/auth/logout'],
  ];

  it.each(endpoints)(
    'forwards %s to the matching Order Service endpoint',
    async (endpoint, path) => {
      const forward = jest.fn(async () => ({
        status: 200,
        body: Buffer.from('{"ok":true}'),
        headers: {
          contentType: 'application/json',
          cacheControl: 'no-store',
          setCookie: ['refresh_token=new-value; HttpOnly'],
        },
      }));
      const controller = new AuthProxyController({ forward });
      const setHeader = jest.fn();
      const end = jest.fn();
      const status = jest.fn(() => ({ end }));
      const response = { status, setHeader, end } as unknown as Response;
      const request = {
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          cookie: 'refresh_token=old-value',
          origin: 'http://localhost:3000',
        },
      } as Request;
      const body = { email: 'customer@example.com' };

      await controller[endpoint](request, response, body);

      expect(forward).toHaveBeenCalledWith({
        path,
        body,
        headers: {
          accept: 'application/json',
          contentType: 'application/json',
          cookie: 'refresh_token=old-value',
          origin: 'http://localhost:3000',
        },
      });
      expect(status).toHaveBeenCalledWith(200);
      expect(setHeader).toHaveBeenCalledWith(
        'Content-Type',
        'application/json',
      );
      expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(setHeader).toHaveBeenCalledWith('Set-Cookie', [
        'refresh_token=new-value; HttpOnly',
      ]);
      expect(end).toHaveBeenCalledWith(Buffer.from('{"ok":true}'));
    },
  );
});
