import { z } from "zod";
import { safeIdSchema, safePositionSchema, safeTextSchema } from "./common.schema";

export const createListSchema = z.object({
  title: safeTextSchema(3, 100, "Title"),
  boardId: safeIdSchema,
  position: safePositionSchema,
}).strict();

export const updateListSchema = z.object({
  title: safeTextSchema(3, 100, "Title").optional(),
  position: safePositionSchema.optional(),
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: "At least one field must be provided for update",
});

export type CreateListInput = z.infer<typeof createListSchema>;
export type UpdateListInput = z.infer<typeof updateListSchema>;