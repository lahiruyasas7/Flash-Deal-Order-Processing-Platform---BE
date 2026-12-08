import {
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { UserRole } from '../generated/prisma/client.js';
import { AUTH_REPOSITORY, type AuthRepository } from './auth.repository.js';
import { Argon2PasswordHasher } from './argon2-password-hasher.service.js';
import type { LoginRequest, RegisterRequest } from './auth.schemas.js';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password.';
const INVALID_REFRESH_MESSAGE = 'Invalid or expired refresh credential.';

interface AccessTokenClaims {
  sub: string;
  role: UserRole;
}

interface AccessTokenSigner {
  signAsync(payload: AccessTokenClaims): Promise<string>;
}

function isUniqueConstraintViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

function hashRefreshCredential(refreshCredential: string): string {
  return createHash('sha256').update(refreshCredential).digest('hex');
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(AUTH_REPOSITORY) private readonly repository: AuthRepository,
    @Inject(Argon2PasswordHasher)
    private readonly passwordHasher: Pick<
      Argon2PasswordHasher,
      'hash' | 'verify'
    >,
    @Inject(JwtService)
    private readonly jwtService: AccessTokenSigner,
  ) {}

  async register(input: RegisterRequest) {
    const passwordHash = await this.passwordHasher.hash(input.password);

    try {
      const customer = await this.repository.createCustomer(
        input.email,
        passwordHash,
      );
      return { data: customer };
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException('Email is already registered.');
      }

      throw error;
    }
  }

  async login(input: LoginRequest) {
    const user = await this.repository.findUserForLogin(input.email);
    const passwordMatches = await this.passwordHasher.verify(
      input.password,
      user?.passwordHash ?? null,
    );

    if (!user || !passwordMatches) {
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }

    const refreshCredential = randomBytes(32).toString('base64url');
    const refreshTokenHash = hashRefreshCredential(refreshCredential);
    const refreshExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
    const familyId = randomUUID();

    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      role: user.role,
    });

    await this.repository.createRefreshSession({
      userId: user.id,
      refreshTokenHash,
      familyId,
      expiresAt: refreshExpiresAt,
    });

    return {
      accessToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      refreshCredential,
      refreshExpiresAt,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
      },
    };
  }

  async refresh(refreshCredential: string) {
    const now = new Date();
    const nextRefreshCredential = randomBytes(32).toString('base64url');
    const nextRefreshExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS);
    const rotation = await this.repository.rotateRefreshSession({
      currentTokenHash: hashRefreshCredential(refreshCredential),
      nextSessionId: randomUUID(),
      nextTokenHash: hashRefreshCredential(nextRefreshCredential),
      now,
      nextExpiresAt: nextRefreshExpiresAt,
    });

    if (rotation.status !== 'rotated') {
      throw new UnauthorizedException(INVALID_REFRESH_MESSAGE);
    }

    const accessToken = await this.jwtService.signAsync({
      sub: rotation.user.id,
      role: rotation.user.role,
    });

    return {
      accessToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      refreshCredential: nextRefreshCredential,
      refreshExpiresAt: nextRefreshExpiresAt,
      user: rotation.user,
    };
  }

  async logout(refreshCredential: string | undefined): Promise<void> {
    if (!refreshCredential) {
      return;
    }

    await this.repository.revokeRefreshSession(
      hashRefreshCredential(refreshCredential),
      new Date(),
    );
  }
}
