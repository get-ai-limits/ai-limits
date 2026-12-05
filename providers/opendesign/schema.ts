import { z } from "zod";

export const OPEN_DESIGN_RESPONSE_LIMIT = 1024 * 1024;
const opaqueId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const timestamp = z.string().datetime({ offset: true }).nullable().optional();
const credits = z.string().regex(/^\d{1,128}$/);

export const openDesignWorkspaceSchema = z.object({
  appUserId: opaqueId,
  userId: opaqueId,
  workspaceId: opaqueId,
  workspaceMemberId: opaqueId,
  workspaceType: z.enum(["personal", "team"]),
  role: z.enum(["owner", "admin", "member"]),
  memberStatus: z.literal("active"),
  lifecycleState: z.enum(["active"]),
  billingState: z.enum(["free", "active", "past_due", "canceled", "inactive"]).optional(),
  planId: z.string().nullable().optional(),
  personalMembershipTier: z.string().nullable().optional(),
});

export const openDesignWindowSchema = z.object({
  kind: z.enum(["5h", "7d"]),
  windowStart: timestamp,
  resetsAt: timestamp,
  remainingCredits: credits,
  limitCredits: credits,
});

export const openDesignWindowAmountSchema = openDesignWindowSchema.pick({
  kind: true,
  remainingCredits: true,
  limitCredits: true,
});

export const openDesignWindowTimingSchema = openDesignWindowSchema.pick({
  kind: true,
  windowStart: true,
  resetsAt: true,
});

export const openDesignSnapshotSchema = z.object({
  billingMode: z.literal("shared"),
  workspaceId: opaqueId,
  workspaceMemberId: opaqueId,
  appUserId: opaqueId.optional(),
  plan: z.object({
    tier: z.enum(["free", "go", "plus", "pro", "max", "team_basic", "team_plus", "team_pro", "team_max"]),
    status: z.enum(["free", "active", "past_due", "canceled", "cancel_scheduled", "expired"]),
  }).optional(),
  designPlanWindows: z.array(z.unknown()).max(100).nullable().optional(),
});

export type OpenDesignWorkspace = z.infer<typeof openDesignWorkspaceSchema>;
export type OpenDesignSnapshot = z.infer<typeof openDesignSnapshotSchema>;
export type OpenDesignWindow = z.infer<typeof openDesignWindowAmountSchema>;
