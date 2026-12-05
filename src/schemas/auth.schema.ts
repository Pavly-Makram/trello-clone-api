import { z } from "zod";
import { safeEmailSchema, safePasswordSchema, safeHttpUrlSchema } from "./common.schema";

export const registerSchema = z.object({
  email: safeEmailSchema,
  username: z.string().trim().min(3).max(30).regex(/^[a-zA-Z0-9_]+$/, "Username can only contain letters, numbers, and underscores"),
  password: safePasswordSchema,
  avatar: safeHttpUrlSchema.optional(),
}).strict();

export const loginSchema = z.object({
  email: safeEmailSchema,
  password: z.string().min(1, "Password is required").max(72, "Password too long"),
}).strict();

export const forgotPasswordSchema = z.object({
  email: safeEmailSchema,
}).strict();

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, "Reset token is required").max(200, "Invalid token length"),
  newPassword: safePasswordSchema,
}).strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;