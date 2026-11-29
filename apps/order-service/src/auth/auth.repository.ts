import type { UserRole } from '../generated/prisma/client.js';

export interface RegisteredCustomer {
  id: string;
  email: string;
  role: UserRole;
  createdAt: Date;
}

export interface LoginUser {
  id: string;
  email: string;
  role: UserRole;
  passwordHash: string;
}

export interface NewRefreshSession {
  userId: string;
  refreshTokenHash: string;
  familyId: string;
  expiresAt: Date;
}

export interface AuthRepository {
  createCustomer(
    email: string,
    passwordHash: string,
  ): Promise<RegisteredCustomer>;
  findUserForLogin(email: string): Promise<LoginUser | null>;
  createRefreshSession(session: NewRefreshSession): Promise<void>;
}

export const AUTH_REPOSITORY = Symbol('AUTH_REPOSITORY');
