import { z } from "zod";
import { safeIdSchema, safeTextSchema } from "./common.schema";

export const createCommentSchema = z.object({
  text: safeTextSchema(1, 500, "Comment"),
  cardId: safeIdSchema,
}).strict();


export const updateCommentSchema = z.object({
  text: safeTextSchema(1, 500, "Comment"),
}).strict();



export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type UpdateCommentInput = z.infer<typeof updateCommentSchema>;