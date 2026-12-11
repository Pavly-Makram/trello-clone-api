import { z } from "zod";
import { safeIdSchema, safePositionSchema, safeTextSchema } from "./common.schema";


export const createNewCardSchema = z.object({
  title: safeTextSchema(3, 100, "Title"),
  description: safeTextSchema(3, 400, "Description").optional(),
  position: safePositionSchema,
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  listId: safeIdSchema,
  dueDate: z.coerce.date().optional(),
}).strict();



export const updateCardSchema = z.object({
  title: safeTextSchema(3, 100, "Title").optional(),
  description: safeTextSchema(3, 400, "Description").optional(),
  position: safePositionSchema.optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  dueDate: z.coerce.date().nullable().optional(),
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: "At least one field must be provided for update",
});



export const moveCardSchema = z.object({
  listId: safeIdSchema,
  position: safePositionSchema,
}).strict();



export const cardAssigneeSchema = z.object({
  userId: safeIdSchema,
}).strict();



export type CreateNewCardInput = z.infer<typeof createNewCardSchema>;
export type UpdateCardInput = z.infer<typeof updateCardSchema>;
export type MoveCardInput = z.infer<typeof moveCardSchema>;
export type CardAssigneeInput = z.infer<typeof cardAssigneeSchema>;