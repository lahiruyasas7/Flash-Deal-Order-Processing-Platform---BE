import { z } from 'zod';

export const normalizedEmailSchema = z
  .string()
  .trim()
  .max(254)
  .email()
  .transform((email) => email.toLowerCase());

export const passwordSchema = z.string().min(15).max(128);

export const registerRequestSchema = z
  .object({
    email: normalizedEmailSchema,
    password: passwordSchema,
  })
  .strict();

export const loginRequestSchema = z
  .object({
    email: normalizedEmailSchema,
    password: z.string().min(1).max(128),
  })
  .strict();

export const refreshCredentialSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export type RegisterRequest = z.output<typeof registerRequestSchema>;
export type LoginRequest = z.output<typeof loginRequestSchema>;
