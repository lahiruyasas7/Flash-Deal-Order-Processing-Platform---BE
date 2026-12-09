import { z } from 'zod';

const originsSchema = z
  .string()
  .transform((value) => value.split(',').map((origin) => origin.trim()))
  .pipe(z.array(z.string().min(1)).min(1))
  .refine(
    (origins) =>
      origins.every((origin) => {
        try {
          const parsed = new URL(origin);
          const localHttpOrigin =
            parsed.protocol === 'http:' &&
            ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
          return (
            parsed.origin === origin &&
            (parsed.protocol === 'https:' || localHttpOrigin)
          );
        } catch {
          return false;
        }
      }),
    'AUTH_ALLOWED_ORIGINS must contain exact HTTPS origins (HTTP is allowed only for localhost).',
  );

const environmentSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  ORDER_SERVICE_URL: z
    .string()
    .url()
    .refine((value) => {
      try {
        const url = new URL(value);
        return (
          ['http:', 'https:'].includes(url.protocol) &&
          !url.username &&
          !url.password &&
          (url.pathname === '/' || url.pathname === '') &&
          !url.search &&
          !url.hash
        );
      } catch {
        return false;
      }
    }, 'ORDER_SERVICE_URL must be an HTTP(S) origin without credentials or a path.')
    .transform((value) => value.replace(/\/$/, '')),
  REDIS_URL: z
    .string()
    .url()
    .refine(
      (value) => ['redis:', 'rediss:'].includes(new URL(value).protocol),
      {
        message: 'REDIS_URL must use the redis:// or rediss:// protocol.',
      },
    ),
  AUTH_ALLOWED_ORIGINS: originsSchema,
});

export type GatewayEnvironment = z.infer<typeof environmentSchema>;

export function validateGatewayEnvironment(
  config: Record<string, unknown>,
): GatewayEnvironment {
  return environmentSchema.parse(config);
}
