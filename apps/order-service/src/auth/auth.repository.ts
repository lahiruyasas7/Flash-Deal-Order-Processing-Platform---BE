import type { UserRole } from '../generated/prisma/client.js';

export interface RegisteredCustomer {
  id: string;
  email: string;
  role: UserRole;
  createdAt: Date;
}

export interface AuthRepository {
  createCustomer(
    email: string,
    passwordHash: string,
  ): Promise<RegisteredCustomer>;
}

export const AUTH_REPOSITORY = Symbol('AUTH_REPOSITORY');
