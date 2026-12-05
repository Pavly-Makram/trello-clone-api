import { z } from "zod";
import { safeIdSchema } from "./common.schema";


export const createCommentSchema = z.object({
  text: z.string().trim().min(1, "Comment must have at least length 1").max(500, "Comment is too long !"),
  cardId: safeIdSchema,
}).strict();


export const updateCommentSchema = z.object({
  text: z.string().trim().min(1, "Comment must have at least length 1").max(500, "Comment is too long !"),
}).strict();



export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type UpdateCommentInput = z.infer<typeof updateCommentSchema>;