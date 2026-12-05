import { z } from "zod";
import { safeIdSchema, safePositionSchema } from "./common.schema";



export const createNewCardSchema = z.object({
  title: z.string().trim().min(3, "Title is too short !").max(100, "Title is too long !"),
  description: z.string().trim().min(3, "Description is too short !").max(400, "Description is too long !").optional(),
  position: safePositionSchema,
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  listId: safeIdSchema,
  dueDate: z.coerce.date().optional(),
}).strict();



export const updateCardSchema = z.object({
  title: z.string().trim().min(3, "Title is too short !").max(100, "Title is too long !").optional(),
  description: z.string().trim().min(3, "Description is too short !").max(400, "Description is too long !").optional(),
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