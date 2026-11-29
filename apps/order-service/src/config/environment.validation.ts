import { z } from 'zod';

const databaseEnvironmentSchema = z.object({
  ORDER_DATABASE_URL: z
    .string()
    .url()
    .refine(
      (value) =>
        value.startsWith('postgresql://') || value.startsWith('postgres://'),
      'ORDER_DATABASE_URL must use the postgresql:// or postgres:// scheme.',
    ),
});

const environmentSchema = databaseEnvironmentSchema.extend({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  ACCESS_TOKEN_SECRET: z
    .string()
    .refine(
      (value) => Buffer.byteLength(value, 'utf8') >= 32,
      'ACCESS_TOKEN_SECRET must contain at least 32 bytes.',
    ),
});

export type AppEnvironment = z.infer<typeof environmentSchema>;
export type DatabaseEnvironment = z.infer<typeof databaseEnvironmentSchema>;

export function validateEnvironment(
  config: Record<string, unknown>,
): AppEnvironment {
  return environmentSchema.parse(config);
}

export function validateDatabaseEnvironment(
  config: Record<string, unknown>,
): DatabaseEnvironment {
  return databaseEnvironmentSchema.parse(config);
}
