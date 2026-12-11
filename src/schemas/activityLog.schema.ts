import { z } from "zod";
import { safeIdSchema, safeTextSchema } from "./common.schema";


export const createActivitySchema = z.object({
  action: safeTextSchema(1, 300, "Action"),
  boardId: safeIdSchema,
  cardId: safeIdSchema.optional(),
}).strict();



export type CreateActivityInput = z.infer<typeof createActivitySchema>;