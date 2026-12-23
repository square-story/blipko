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
  SARVAM_API_KEY: z.string().default(""),
  TELEGRAM_BOT_TOKEN: z.string(),
  TELEGRAM_WEBHOOK_SECRET: z.string().min(1),
  // Public URL of the web dashboard, used in the bot's onboarding hand-off.
  WEB_APP_URL: z.string().url().default("https://blipko.lol"),
  // Shared secret guarding the scheduled-jobs endpoint (POST /api/cron/tick).
  CRON_SECRET: z.string().min(1).default("dev-cron-secret"),
});

export const env = envSchema.parse(process.env);
