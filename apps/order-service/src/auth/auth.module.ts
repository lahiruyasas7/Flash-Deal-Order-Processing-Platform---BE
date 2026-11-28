import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { Argon2PasswordHasher } from './argon2-password-hasher.service.js';
import { AUTH_REPOSITORY } from './auth.repository.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PrismaAuthRepository } from './prisma-auth.repository.js';

@Module({
  imports: [PrismaModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    Argon2PasswordHasher,
    PrismaAuthRepository,
    {
      provide: AUTH_REPOSITORY,
      useExisting: PrismaAuthRepository,
    },
  ],
})
export class AuthModule {}
