import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { AUTH_REPOSITORY, type AuthRepository } from './auth.repository.js';
import { Argon2PasswordHasher } from './argon2-password-hasher.service.js';
import type { RegisterRequest } from './auth.schemas.js';

function isUniqueConstraintViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(AUTH_REPOSITORY) private readonly repository: AuthRepository,
    private readonly passwordHasher: Argon2PasswordHasher,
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
}
