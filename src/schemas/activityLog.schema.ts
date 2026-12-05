import { z } from "zod";
import { safeIdSchema } from "./common.schema";


export const createActivitySchema = z.object({
  action: z.string().trim().min(1, "Action must have at least length 1").max(300, "Action is too long !"),
  boardId: safeIdSchema,
  cardId: safeIdSchema.optional(),
}).strict();



export type CreateActivityInput = z.infer<typeof createActivitySchema>;