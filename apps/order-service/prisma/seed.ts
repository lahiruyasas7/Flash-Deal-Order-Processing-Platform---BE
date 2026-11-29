import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { validateDatabaseEnvironment } from '../src/config/environment.validation.js';
import { provisionInitialAdministrator } from '../src/prisma/initial-admin-provisioning.js';
import { Argon2PasswordHasher } from '../src/auth/argon2-password-hasher.service.js';
import {
  normalizedEmailSchema,
  passwordSchema,
} from '../src/auth/auth.schemas.js';
import { ZodError } from 'zod';

async function runSeed(): Promise<void> {
  const { ORDER_DATABASE_URL } = validateDatabaseEnvironment(process.env);
  const emailResult = normalizedEmailSchema.safeParse(
    process.env.INITIAL_ADMIN_EMAIL,
  );
  if (!emailResult.success) {
    throw new Error('INITIAL_ADMIN_EMAIL must be a valid email address.');
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: ORDER_DATABASE_URL }),
  });
  const passwordHasher = new Argon2PasswordHasher();

  try {
    await prisma.$connect();

    const result = await provisionInitialAdministrator({
      email: emailResult.data,
      loadPassword: () => {
        const passwordResult = passwordSchema.safeParse(
          process.env.INITIAL_ADMIN_PASSWORD,
        );
        if (!passwordResult.success) {
          throw new Error(
            'INITIAL_ADMIN_PASSWORD must be between 15 and 128 characters.',
          );
        }

        return passwordResult.data;
      },
      hashPassword: (password) => passwordHasher.hash(password),
      store: {
        findUserRole: async (email) =>
          prisma.user.findUnique({
            where: { email },
            select: { role: true },
          }),
        createAdmin: async (email, passwordHash) => {
          await prisma.user.create({
            data: {
              email,
              passwordHash,
              role: 'ADMIN',
            },
          });
        },
      },
    });

    console.info(
      result === 'created'
        ? 'Initial administrator provisioned.'
        : 'Initial administrator is already provisioned; no changes made.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

void runSeed().catch((error: unknown) => {
  if (error instanceof ZodError) {
    console.error(
      'Initial administrator provisioning failed: database configuration is invalid.',
    );
  } else if (error instanceof Error) {
    console.error(
      `Initial administrator provisioning failed: ${error.message}`,
    );
  } else {
    console.error('Initial administrator provisioning failed.');
  }

  process.exitCode = 1;
});
