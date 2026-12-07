import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Res,
  Req,
  UseGuards,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';
import type { AppEnvironment } from '../config/environment.validation.js';
import { AllowedOriginGuard } from './allowed-origin.guard.js';
import { AuthService } from './auth.service.js';
import {
  loginRequestSchema,
  refreshCredentialSchema,
  registerRequestSchema,
  type LoginRequest,
  type RegisterRequest,
} from './auth.schemas.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const REFRESH_COOKIE_NAME = 'refresh_token';

@Controller('api/v1/auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService<AppEnvironment, true>,
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  register(
    @Body(new ZodValidationPipe(registerRequestSchema))
    input: RegisterRequest,
  ) {
    return this.authService.register(input);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AllowedOriginGuard)
  async login(
    @Body(new ZodValidationPipe(loginRequestSchema))
    input: LoginRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.login(input);

    response.setHeader('Cache-Control', 'no-store');
    response.cookie(REFRESH_COOKIE_NAME, result.refreshCredential, {
      ...this.refreshCookieOptions(),
      expires: result.refreshExpiresAt,
    });

    return this.accessTokenResponse(result);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AllowedOriginGuard)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader('Cache-Control', 'no-store');

    const cookieResult = refreshCredentialSchema.safeParse(
      request.cookies?.[REFRESH_COOKIE_NAME],
    );
    if (!cookieResult.success) {
      this.clearRefreshCookie(response);
      throw new UnauthorizedException('Invalid or expired refresh credential.');
    }

    try {
      const result = await this.authService.refresh(cookieResult.data);
      response.cookie(REFRESH_COOKIE_NAME, result.refreshCredential, {
        ...this.refreshCookieOptions(),
        expires: result.refreshExpiresAt,
      });
      return this.accessTokenResponse(result);
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        this.clearRefreshCookie(response);
      }

      throw error;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AllowedOriginGuard)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    response.setHeader('Cache-Control', 'no-store');

    const cookieResult = refreshCredentialSchema.safeParse(
      request.cookies?.[REFRESH_COOKIE_NAME],
    );
    try {
      if (cookieResult.success) {
        await this.authService.logout(cookieResult.data);
      }
    } finally {
      this.clearRefreshCookie(response);
    }
  }

  private refreshCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.get('NODE_ENV') !== 'development',
      sameSite: 'lax',
      path: '/api/v1/auth',
    };
  }

  private clearRefreshCookie(response: Response): void {
    response.clearCookie(REFRESH_COOKIE_NAME, this.refreshCookieOptions());
  }

  private accessTokenResponse(result: {
    accessToken: string;
    expiresIn: number;
    user: { id: string; email: string; role: string };
  }) {
    return {
      data: {
        accessToken: result.accessToken,
        tokenType: 'Bearer',
        expiresIn: result.expiresIn,
        user: result.user,
      },
    };
  }
}
