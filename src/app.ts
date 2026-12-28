import express, { Application, NextFunction, Request, Response } from "express";
import rateLimit from "express-rate-limit";

import { checkScheduler } from "./presentation/controllers/adminAlerts";
import { env } from "./config/env";
import { publishAiLimit } from "./data/repositories/aiQuota";
import { prisma } from "./data/prisma/client";
import { telegramRoutes } from "./presentation/routes/telegramRoutes";
import { cronRoutes } from "./presentation/routes/cronRoutes";
import {
  cronController,
  telegramWebhookController,
} from "./presentation/controllers/TelegramWebhookController";
import { logger } from "./utils/logger";

const app: Application = express();
app.set("trust proxy", 1);

app.use(express.json({ limit: "32kb" }));

app.get("/health", (_req, res) =>
  res.status(200).json({ success: true, message: "OK", data: null }),
);

const webhookLimiter = rateLimit({
  windowMs: 60_000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
});

app.use("/api/webhooks", webhookLimiter);
app.use("/api/webhooks/telegram", telegramRoutes);
// Authenticated backup and manual job triggers.
app.use("/api/cron", cronRoutes);

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  logger.error("Unhandled request error", { err });
  res.status(500).json({
    success: false,
    message: "Internal Server Error",
    data: null,
  });
});

const port = env.PORT;

if (process.env.NODE_ENV !== "test") {
  const started = Date.now();
  if (env.ADMIN_TELEGRAM_CHAT_ID) {
    setInterval(
      () => void checkScheduler(prisma, started),
      10 * 60_000,
    ).unref();
  }
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<unknown> | undefined;
  const server = app.listen(port, () => {
    if (process.env.RAILWAY_ENVIRONMENT_NAME === "production") {
      const poll = () => {
        if (running) return;
        running = cronController
          .runScheduled()
          .catch((err) => logger.error("Scheduled tick failed", { err }))
          .finally(() => {
            running = undefined;
          });
      };
      poll();
      timer = setInterval(poll, 60_000).unref();
    }
    process.stdout.write(`🚀 Blipko budget bot listening on port ${port}\n`);
    publishAiLimit(prisma, env.AI_DAILY_MESSAGE_LIMIT).catch((err) =>
      logger.error("Could not publish the AI message limit", { err }),
    );
    if (!env.SARVAM_API_KEY.trim()) {
      logger.warn(
        "SARVAM_API_KEY not set — voice transcription disabled; users will be asked to type instead.",
      );
    }
    telegramWebhookController
      .registerBotCommands()
      .catch((err) => logger.error("registerBotCommands failed", { err }));
  });

  function shutdown() {
    logger.info("Shutting down gracefully");
    clearInterval(timer);
    server.close(async () => {
      await running;
      await prisma.$disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  }

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
  process.on("unhandledRejection", (reason) => {
    logger.error("Unhandled rejection", { reason });
  });
}

export { app };
