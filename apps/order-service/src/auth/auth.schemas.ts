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

export type RegisterRequest = z.output<typeof registerRequestSchema>;
