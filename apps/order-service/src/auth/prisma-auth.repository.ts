import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  AuthRepository,
  LoginUser,
  NewRefreshSession,
  RegisteredCustomer,
} from './auth.repository.js';

@Injectable()
export class PrismaAuthRepository implements AuthRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  createCustomer(
    email: string,
    passwordHash: string,
  ): Promise<RegisteredCustomer> {
    return this.prisma.user.create({
      data: {
        email,
        passwordHash,
        role: 'CUSTOMER',
      },
      select: {
        id: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });
  }

  findUserForLogin(email: string): Promise<LoginUser | null> {
    return this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        role: true,
        passwordHash: true,
      },
    });
  }

  async createRefreshSession(session: NewRefreshSession): Promise<void> {
    await this.prisma.refreshSession.create({
      data: session,
    });
  }
}
