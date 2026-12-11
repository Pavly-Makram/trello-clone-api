import { z } from "zod";
import { safeTextSchema , safeIdSchema } from "./common.schema";


const hexColorSchema = z
  .string()
  .trim()
  .max(7)
  .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a valid hex code like #0079bf");

export const createNewBoardSchema = z.object({
  title: safeTextSchema(3, 100, "Title"),
  description: safeTextSchema(3, 400, "Description").optional(),
  color: hexColorSchema.default("#0079bf"),
}).strict();

export const updateBoardSchema = z.object({
  title: safeTextSchema(3, 100, "Title").optional(),
  description: safeTextSchema(3, 400, "Description").optional(),
  color: hexColorSchema.optional(),
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: "At least one field must be provided",
});

export const addBoardMemberSchema = z.object({
  userId: safeIdSchema,
  role: z.enum(["MEMBER", "VIEWER", "ADMIN"]).default("MEMBER"),
}).strict();

export const updateBoardMemberSchema = z.object({
  role: z.enum(["MEMBER", "VIEWER", "ADMIN"]),
}).strict();

// Types
export type CreateNewBoardInput = z.infer<typeof createNewBoardSchema>;
export type UpdateBoardInput = z.infer<typeof updateBoardSchema>;
export type AddBoardMemberInput = z.infer<typeof addBoardMemberSchema>;
export type UpdateBoardMemberInput = z.infer<typeof updateBoardMemberSchema>;