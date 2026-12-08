import {
  Body,
  Controller,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthRateLimit } from '../rate-limiting/auth-rate-limit.decorator.js';
import { AuthRateLimitGuard } from '../rate-limiting/auth-rate-limit.guard.js';
import type { Request, Response } from 'express';
import {
  AuthProxyService,
  type AuthProxyRequest,
  type AuthProxyResponse,
} from './auth-proxy.service.js';

const AUTH_PATHS = {
  register: '/api/v1/auth/register',
  login: '/api/v1/auth/login',
  refresh: '/api/v1/auth/refresh',
  logout: '/api/v1/auth/logout',
} as const;

@Controller('api/v1/auth')
@UseGuards(AuthRateLimitGuard)
export class AuthProxyController {
  constructor(
    @Inject(AuthProxyService)
    private readonly authProxy: Pick<AuthProxyService, 'forward'>,
  ) {}

  @Post('register')
  @AuthRateLimit(5, 60 * 60 * 1000)
  register(
    @Req() request: Request,
    @Res() response: Response,
    @Body() body: unknown,
  ): Promise<void> {
    return this.proxy(AUTH_PATHS.register, request, response, body);
  }

  @Post('login')
  @AuthRateLimit(10, 15 * 60 * 1000)
  login(
    @Req() request: Request,
    @Res() response: Response,
    @Body() body: unknown,
  ): Promise<void> {
    return this.proxy(AUTH_PATHS.login, request, response, body);
  }

  @Post('refresh')
  @AuthRateLimit(30, 15 * 60 * 1000)
  refresh(
    @Req() request: Request,
    @Res() response: Response,
    @Body() body: unknown,
  ): Promise<void> {
    return this.proxy(AUTH_PATHS.refresh, request, response, body);
  }

  @Post('logout')
  @AuthRateLimit(20, 15 * 60 * 1000)
  logout(
    @Req() request: Request,
    @Res() response: Response,
    @Body() body: unknown,
  ): Promise<void> {
    return this.proxy(AUTH_PATHS.logout, request, response, body);
  }

  private async proxy(
    path: AuthProxyRequest['path'],
    request: Request,
    response: Response,
    body: unknown,
  ): Promise<void> {
    const result = await this.authProxy.forward({
      path,
      body,
      headers: {
        accept: request.headers.accept,
        contentType: request.headers['content-type'],
        cookie: request.headers.cookie,
        origin: request.headers.origin,
      },
    });

    this.sendUpstreamResponse(response, result);
  }

  private sendUpstreamResponse(
    response: Response,
    upstream: AuthProxyResponse,
  ): void {
    response.status(upstream.status);
    if (upstream.headers.contentType) {
      response.setHeader('Content-Type', upstream.headers.contentType);
    }
    if (upstream.headers.cacheControl) {
      response.setHeader('Cache-Control', upstream.headers.cacheControl);
    }
    if (upstream.headers.setCookie) {
      response.setHeader('Set-Cookie', upstream.headers.setCookie);
    }
    response.end(upstream.body);
  }
}
