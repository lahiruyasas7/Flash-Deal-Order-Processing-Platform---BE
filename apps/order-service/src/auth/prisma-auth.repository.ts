import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthRepository, RegisteredCustomer } from './auth.repository.js';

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
}
