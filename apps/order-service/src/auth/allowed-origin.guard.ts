import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { AppEnvironment } from '../config/environment.validation.js';

@Injectable()
export class AllowedOriginGuard implements CanActivate {
  constructor(
    @Inject(ConfigService)
    private readonly config: ConfigService<AppEnvironment, true>,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const origin = request.headers.origin;
    const allowedOrigins = this.config.get('AUTH_ALLOWED_ORIGINS');

    if (!origin || !allowedOrigins.includes(origin)) {
      throw new ForbiddenException('Origin is not allowed.');
    }

    return true;
  }
}
