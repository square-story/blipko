import { Router } from "express";
import { cronController } from "../controllers/TelegramWebhookController";

export const cronRoutes: Router = Router();

// Backup and manual triggers (guarded by x-cron-secret).
cronRoutes.post("/tick", (req, res, next) =>
  cronController.handleTick(req, res, next),
);
