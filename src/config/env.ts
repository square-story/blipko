import { config as loadEnv } from "dotenv";
import { z } from "zod";

loadEnv();

const envSchema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().url(),
  GEMINI_API_KEY: z.string().min(1),
  GEMINI_MODEL: z.string().default("gemini-2.5-flash"),
  OPENAI_API_KEY: z.string().min(1),
  OPENAI_PARSER_MODEL: z.string().default("gpt-6-luna"),
  AI_DAILY_MESSAGE_LIMIT: z.coerce.number().int().min(0).max(10000).default(50),
  AI_TOKEN_RATES_USD: z
    .string()
    .default("{}")
    .transform((text) => JSON.parse(text))
    .pipe(
      z.record(
        z.string(),
        z.object({
          input: z.number().nonnegative(),
          output: z.number().nonnegative(),
        }),
      ),
    ),
  AI_VOICE_USD_PER_MINUTE: z.coerce.number().nonnegative().optional(),
  SARVAM_API_KEY: z.string().default(""),
  ADMIN_TELEGRAM_CHAT_ID: z
    .string()
    .regex(/^[1-9]\d*$/)
    .or(z.literal(""))
    .optional(),
  TELEGRAM_BOT_TOKEN: z.string(),
  TELEGRAM_WEBHOOK_SECRET: z.string().min(1),
  // Public URL of the web dashboard, used in the bot's onboarding hand-off.
  WEB_APP_URL: z.string().url().default("https://blipko.lol"),
  // Shared secret guarding the scheduled-jobs endpoint (POST /api/cron/tick).
  CRON_SECRET: z.string().min(1).default("dev-cron-secret"),
});

export const env = envSchema.parse(process.env);
