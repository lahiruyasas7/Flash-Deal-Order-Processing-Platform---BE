import { describe, expect, it, jest } from '@jest/globals';
import { PrismaAuthRepository } from './prisma-auth.repository.js';

describe('PrismaAuthRepository refresh rotation', () => {
  const now = new Date('2026-11-29T12:00:00.000Z');
  const currentSession = {
    id: 'b6dd2ad4-8f02-4496-a53c-6c2c82f81b5a',
    userId: '4a808911-d3c8-4ed8-b632-35167c5dc042',
    familyId: '9a9c2804-3c33-4cd7-9e54-11e19018778a',
    status: 'ACTIVE',
    expiresAt: new Date('2026-12-01T12:00:00.000Z'),
    user: {
      id: '4a808911-d3c8-4ed8-b632-35167c5dc042',
      email: 'customer@example.com',
      role: 'CUSTOMER',
    },
  };

  it('creates a successor in the same family and links the rotated session', async () => {
    const findUnique = jest.fn(async () => currentSession);
    const updateMany = jest.fn(async () => ({ count: 1 }));
    const create = jest.fn(async () => ({}));
    const update = jest.fn(async () => ({}));
    const transaction = {
      refreshSession: { findUnique, updateMany, create, update },
    };
    const repository = new PrismaAuthRepository({
      $transaction: async (
        callback: (tx: typeof transaction) => Promise<unknown>,
      ) => callback(transaction),
    } as never);

    await expect(
      repository.rotateRefreshSession({
        currentTokenHash: 'current-hash',
        nextSessionId: 'ed8c2023-759f-43fe-a45d-befb488f0c25',
        nextTokenHash: 'next-hash',
        now,
        nextExpiresAt: new Date('2026-12-06T12:00:00.000Z'),
      }),
    ).resolves.toEqual({
      status: 'rotated',
      user: currentSession.user,
    });

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: currentSession.id,
        status: 'ACTIVE',
        expiresAt: { gt: now },
      },
      data: { status: 'ROTATED', lastUsedAt: now },
    });
    expect(create).toHaveBeenCalledWith({
      data: {
        id: 'ed8c2023-759f-43fe-a45d-befb488f0c25',
        userId: currentSession.userId,
        refreshTokenHash: 'next-hash',
        familyId: currentSession.familyId,
        expiresAt: new Date('2026-12-06T12:00:00.000Z'),
      },
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: currentSession.id },
      data: { replacedBySessionId: 'ed8c2023-759f-43fe-a45d-befb488f0c25' },
    });
  });

  it('revokes active sessions when an already-rotated credential is reused', async () => {
    const findUnique = jest.fn(async () => ({
      ...currentSession,
      status: 'ROTATED',
    }));
    const updateMany = jest.fn(async () => ({ count: 2 }));
    const update = jest.fn(async () => ({}));
    const transaction = {
      refreshSession: {
        findUnique,
        updateMany,
        create: jest.fn(async () => ({})),
        update,
      },
    };
    const repository = new PrismaAuthRepository({
      $transaction: async (
        callback: (tx: typeof transaction) => Promise<unknown>,
      ) => callback(transaction),
    } as never);

    await expect(
      repository.rotateRefreshSession({
        currentTokenHash: 'reused-hash',
        nextSessionId: 'ed8c2023-759f-43fe-a45d-befb488f0c25',
        nextTokenHash: 'unused-next-hash',
        now,
        nextExpiresAt: new Date('2026-12-06T12:00:00.000Z'),
      }),
    ).resolves.toEqual({ status: 'reused' });

    expect(updateMany).toHaveBeenCalledWith({
      where: { familyId: currentSession.familyId, status: 'ACTIVE' },
      data: { status: 'REVOKED', revokedAt: now },
    });
    expect(update).toHaveBeenCalledWith({
      where: { id: currentSession.id },
      data: { lastUsedAt: now },
    });
  });

  it('detects a concurrent rotation after the conditional claim fails', async () => {
    const findUnique = jest
      .fn<() => Promise<typeof currentSession | null>>()
      .mockResolvedValueOnce(currentSession)
      .mockResolvedValueOnce({ ...currentSession, status: 'ROTATED' });
    const updateMany = jest
      .fn<() => Promise<{ count: number }>>()
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValueOnce({ count: 1 });
    const update = jest.fn(async () => ({}));
    const transaction = {
      refreshSession: {
        findUnique,
        updateMany,
        create: jest.fn(async () => ({})),
        update,
      },
    };
    const repository = new PrismaAuthRepository({
      $transaction: async (
        callback: (tx: typeof transaction) => Promise<unknown>,
      ) => callback(transaction),
    } as never);

    await expect(
      repository.rotateRefreshSession({
        currentTokenHash: 'raced-hash',
        nextSessionId: 'ed8c2023-759f-43fe-a45d-befb488f0c25',
        nextTokenHash: 'unused-next-hash',
        now,
        nextExpiresAt: new Date('2026-12-06T12:00:00.000Z'),
      }),
    ).resolves.toEqual({ status: 'reused' });

    expect(updateMany).toHaveBeenNthCalledWith(2, {
      where: { familyId: currentSession.familyId, status: 'ACTIVE' },
      data: { status: 'REVOKED', revokedAt: now },
    });
  });

  it('revokes active sessions in the matching family on logout', async () => {
    const findUnique = jest.fn(async () => ({
      familyId: currentSession.familyId,
    }));
    const updateMany = jest.fn(async () => ({ count: 1 }));
    const transaction = {
      refreshSession: { findUnique, updateMany },
    };
    const repository = new PrismaAuthRepository({
      $transaction: async (
        callback: (tx: typeof transaction) => Promise<unknown>,
      ) => callback(transaction),
    } as never);

    await repository.revokeRefreshSession('presented-hash', now);

    expect(findUnique).toHaveBeenCalledWith({
      where: { refreshTokenHash: 'presented-hash' },
      select: { familyId: true },
    });
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        familyId: currentSession.familyId,
        status: 'ACTIVE',
      },
      data: {
        status: 'REVOKED',
        revokedAt: now,
      },
    });
  });

  it('does not revoke any sessions when the credential is unknown', async () => {
    const findUnique = jest.fn(async () => null);
    const updateMany = jest.fn(async () => ({ count: 0 }));
    const transaction = {
      refreshSession: { findUnique, updateMany },
    };
    const repository = new PrismaAuthRepository({
      $transaction: async (
        callback: (tx: typeof transaction) => Promise<unknown>,
      ) => callback(transaction),
    } as never);

    await repository.revokeRefreshSession('unknown-hash', now);

    expect(updateMany).not.toHaveBeenCalled();
  });
});
