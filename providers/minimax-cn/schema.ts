import { z } from "zod";

// Documented MiniMax CN M Plan usage contract:
// GET https://api.minimax.cn/backend/account/token_plan/remains_percent
// Extra fields are kept loose and ignored by the adapter.
const optionalText = z.string().nullable().optional();
const optionalStatus = z.number().int().nullable().optional();
const optionalTimestamp = z.number().finite().nullable().optional();

export const minimaxCnRemainSchema = z.object({
  model_name: z.string(),
  current_interval_used_percent: optionalText,
  current_interval_total_percent: optionalText,
  current_interval_status: optionalStatus,
  end_time: optionalTimestamp,
  remains_time: optionalTimestamp,
  current_weekly_used_percent: optionalText,
  current_weekly_total_percent: optionalText,
  current_weekly_status: optionalStatus,
  weekly_end_time: optionalTimestamp,
  weekly_remains_time: optionalTimestamp,
});

export const minimaxCnEnvelopeSchema = z.object({
  model_remains: z.array(z.unknown()).nullable().optional(),
  base_resp: z
    .object({
      status_code: z.number().int().optional(),
      status_msg: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

export type MinimaxCnRemain = z.infer<typeof minimaxCnRemainSchema>;
export type MinimaxCnEnvelope = z.infer<typeof minimaxCnEnvelopeSchema>;
