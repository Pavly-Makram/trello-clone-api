import { z } from "zod";
import { safeIdSchema, safePositionSchema } from "./common.schema";

export const createListSchema = z.object({
  title: z.string().trim().min(3, "Title is too short!").max(100, "Title is too long!"),
  boardId: safeIdSchema,
  position: safePositionSchema,
}).strict();

export const updateListSchema = z.object({
  title: z.string().trim().min(3, "Title is too short!").max(100, "Title is too long!").optional(),
  position: safePositionSchema.optional(),
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: "At least one field must be provided for update",
});

export type CreateListInput = z.infer<typeof createListSchema>;
export type UpdateListInput = z.infer<typeof updateListSchema>;