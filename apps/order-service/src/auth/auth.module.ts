import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import type { AppEnvironment } from '../config/environment.validation.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AllowedOriginGuard } from './allowed-origin.guard.js';
import { Argon2PasswordHasher } from './argon2-password-hasher.service.js';
import { AUTH_REPOSITORY } from './auth.repository.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PrismaAuthRepository } from './prisma-auth.repository.js';

@Module({
  imports: [
    PrismaModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnvironment, true>) => ({
        secret: config.get('ACCESS_TOKEN_SECRET'),
        signOptions: {
          algorithm: 'HS256',
          expiresIn: '15m',
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    AllowedOriginGuard,
    Argon2PasswordHasher,
    PrismaAuthRepository,
    {
      provide: AUTH_REPOSITORY,
      useExisting: PrismaAuthRepository,
    },
  ],
})
export class AuthModule {}
