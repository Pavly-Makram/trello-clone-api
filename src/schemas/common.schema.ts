import { z } from "zod";
const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const DANGEROUS_URI_REGEX = /\b(?:javascript|vbscript)\s{0,10}:|data\s{0,10}:\s{0,10}text\/html/i;


export const safeIdSchema = z.coerce
  .number()
  .int("ID must be an integer")
  .positive("ID must be a positive integer")
  .max(2_147_483_647, "ID is out of range");

export const safePositionSchema = z.coerce
  .number()
  .finite("Position must be a finite number")
  .positive("Position must be a positive number")
  .max(1_000_000_000, "Position is too large");

export const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(500, "URL is too long")
  .url("Must be a valid URL")
  .refine(
    (val) => {
      try {
        const parsed = new URL(val);
        return parsed.protocol === "https:" || parsed.protocol === "http:";
      } catch {
        return false;
      }
    },
    { message: "URL must start with http:// or https://" }
  );

// 4. Safe Email & Password
export const safeEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Email is too long")
  .email("Invalid email format");

export const safePasswordSchema = z
  .string()
  .min(6, "Password must be at least 6 characters")
  .max(72, "Password cannot exceed 72 characters");

export const idParamSchema = z.object({ id: safeIdSchema });
export const doubleIdParamSchema = z.object({ id: safeIdSchema, userId: safeIdSchema });

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().positive().max(10_000, "Page too high").default(1),
  limit: z.coerce.number().int().positive().max(100, "Limit cannot exceed 100").default(10),
});

export const searchUserQuerySchema = paginationQuerySchema.extend({
  query: z.string().trim().max(100, "Search query too long").optional(),
});

export const getBoardsQuerySchema = paginationQuerySchema.extend({
  title: z.string().trim().max(100, "Title filter too long").optional(),
  role: z.enum(["OWNER", "MEMBER"]).optional(),
});

export const getCardsQuerySchema = paginationQuerySchema.extend({
  title: z.string().trim().max(100, "Title filter too long").optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  listId: safeIdSchema.optional(),
  userId: safeIdSchema.optional(),
  dueDate: z.coerce.date().nullable().optional(),
});

export const getActivityBoardQuerySchema = paginationQuerySchema.extend({
  action: z.string().trim().min(1).max(300).optional(),
  userId: safeIdSchema.optional(),
});

export const safeTextSchema = (min: number, max: number, fieldName: string = "Text") =>
  z.string()
    .trim()
    .min(min, `${fieldName} must be at least ${min} characters`)
    .max(max, `${fieldName} cannot exceed ${max} characters`)
    .refine((val) => !CONTROL_CHARS_REGEX.test(val), {
      message: `${fieldName} contains invalid control characters`,
    })
    .refine((val) => !DANGEROUS_URI_REGEX.test(val.replace(/[\t\r\n]+/g, "")), {
      message: `${fieldName} contains unsafe URI scheme`,
    });

export type IdParamInput = z.infer<typeof idParamSchema>;
export type DoubleIdParamInput = z.infer<typeof doubleIdParamSchema>;
export type PaginationQueryInput = z.infer<typeof paginationQuerySchema>;
export type SearchUserQueryInput = z.infer<typeof searchUserQuerySchema>;
export type GetBoardsQueryInput = z.infer<typeof getBoardsQuerySchema>;
export type GetCardsQueryInput = z.infer<typeof getCardsQuerySchema>;
export type GetActivityBoardQueryInput = z.infer<typeof getActivityBoardQuerySchema>;