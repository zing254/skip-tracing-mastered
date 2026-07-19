import { z } from "zod";

export const uuid = z.string().uuid();

export const emailSchema = z.string().email().max(255);

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128);

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required"),
});

export const traceRunSchema = z.object({
  traceType: z.enum(["individual", "retrace"]).default("individual"),
  permissiblePurpose: z
    .string()
    .min(5)
    .max(255)
    .default("Collection of debt (FCRA §604(a)(3)(A))"),
});

export const caseNoteSchema = z.object({
  note: z.string().trim().min(1).max(4000),
});

export const accountStatusSchema = z.object({
  status: z.enum(["pending", "in_progress", "located", "unresolved", "closed"]),
  notes: z.string().max(4000).optional(),
});

export const complianceResolveSchema = z.object({
  resolved: z.boolean().default(true),
  notes: z.string().max(4000).optional(),
});

export const batchCreateSchema = z.object({
  fileName: z.string().max(255).optional(),
});

export const accountFiltersSchema = z.object({
  status: z
    .enum(["all", "pending", "in_progress", "located", "unresolved", "closed"])
    .default("all"),
  search: z.string().max(120).optional(),
  bank: uuid.optional(),
  sort: z.enum(["priority", "balance", "daysNoContact", "updatedAt"]).default("priority"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type AccountFilters = z.infer<typeof accountFiltersSchema>;
