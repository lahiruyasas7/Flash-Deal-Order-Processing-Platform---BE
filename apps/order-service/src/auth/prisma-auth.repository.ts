import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  AuthRepository,
  LoginUser,
  NewRefreshSession,
  RegisteredCustomer,
  RotateRefreshSessionInput,
  RotateRefreshSessionResult,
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

  rotateRefreshSession(
    input: RotateRefreshSessionInput,
  ): Promise<RotateRefreshSessionResult> {
    return this.prisma.$transaction(async (transaction) => {
      const current = await transaction.refreshSession.findUnique({
        where: { refreshTokenHash: input.currentTokenHash },
        select: {
          id: true,
          userId: true,
          familyId: true,
          status: true,
          expiresAt: true,
          user: {
            select: {
              id: true,
              email: true,
              role: true,
            },
          },
        },
      });

      if (!current) {
        return { status: 'invalid' };
      }

      if (current.status === 'ROTATED' || current.status === 'REVOKED') {
        await this.revokeRefreshFamily(
          transaction,
          current.familyId,
          input.now,
        );
        await transaction.refreshSession.update({
          where: { id: current.id },
          data: { lastUsedAt: input.now },
        });
        return { status: 'reused' };
      }

      if (current.expiresAt <= input.now) {
        return { status: 'invalid' };
      }

      const claimed = await transaction.refreshSession.updateMany({
        where: {
          id: current.id,
          status: 'ACTIVE',
          expiresAt: { gt: input.now },
        },
        data: {
          status: 'ROTATED',
          lastUsedAt: input.now,
        },
      });

      if (claimed.count !== 1) {
        const latest = await transaction.refreshSession.findUnique({
          where: { id: current.id },
          select: { status: true, familyId: true },
        });

        if (
          latest &&
          (latest.status === 'ROTATED' || latest.status === 'REVOKED')
        ) {
          await this.revokeRefreshFamily(
            transaction,
            latest.familyId,
            input.now,
          );
          await transaction.refreshSession.update({
            where: { id: current.id },
            data: { lastUsedAt: input.now },
          });
          return { status: 'reused' };
        }

        return { status: 'invalid' };
      }

      await transaction.refreshSession.create({
        data: {
          id: input.nextSessionId,
          userId: current.userId,
          refreshTokenHash: input.nextTokenHash,
          familyId: current.familyId,
          expiresAt: input.nextExpiresAt,
        },
      });

      await transaction.refreshSession.update({
        where: { id: current.id },
        data: { replacedBySessionId: input.nextSessionId },
      });

      return {
        status: 'rotated',
        user: current.user,
      };
    });
  }

  async revokeRefreshSession(
    tokenHash: string,
    revokedAt: Date,
  ): Promise<void> {
    await this.prisma.$transaction(async (transaction) => {
      const session = await transaction.refreshSession.findUnique({
        where: { refreshTokenHash: tokenHash },
        select: { familyId: true },
      });

      if (!session) {
        return;
      }

      await this.revokeRefreshFamily(transaction, session.familyId, revokedAt);
    });
  }

  private async revokeRefreshFamily(
    transaction: Prisma.TransactionClient,
    familyId: string,
    now: Date,
  ): Promise<void> {
    await transaction.refreshSession.updateMany({
      where: {
        familyId,
        status: 'ACTIVE',
      },
      data: {
        status: 'REVOKED',
        revokedAt: now,
      },
    });
  }
}
