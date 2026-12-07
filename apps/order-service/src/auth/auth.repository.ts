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
  id?: string;
  userId: string;
  refreshTokenHash: string;
  familyId: string;
  expiresAt: Date;
}

export interface RotateRefreshSessionInput {
  currentTokenHash: string;
  nextSessionId: string;
  nextTokenHash: string;
  now: Date;
  nextExpiresAt: Date;
}

export type RotateRefreshSessionResult =
  | {
      status: 'rotated';
      user: Pick<LoginUser, 'id' | 'email' | 'role'>;
    }
  | { status: 'invalid' | 'reused' };

export interface AuthRepository {
  createCustomer(
    email: string,
    passwordHash: string,
  ): Promise<RegisteredCustomer>;
  findUserForLogin(email: string): Promise<LoginUser | null>;
  createRefreshSession(session: NewRefreshSession): Promise<void>;
  rotateRefreshSession(
    input: RotateRefreshSessionInput,
  ): Promise<RotateRefreshSessionResult>;
  revokeRefreshSession(tokenHash: string, revokedAt: Date): Promise<void>;
}

export const AUTH_REPOSITORY = Symbol('AUTH_REPOSITORY');
