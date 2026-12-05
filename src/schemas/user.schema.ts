import { z } from "zod";
import { safeHttpUrlSchema } from "./common.schema";

export const updateUserProfileSchema = z.object({
  username: z.string().trim().min(3).max(30).regex(/^[a-zA-Z0-9_]+$/).optional(),
  avatar: safeHttpUrlSchema.optional(),
}).strict().refine(
  (data) => Object.keys(data).length > 0,
  { message: "At least one field must be provided for update" }
);

export type UpdateUserProfileInput = z.infer<typeof updateUserProfileSchema>;