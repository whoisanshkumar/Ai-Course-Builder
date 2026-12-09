import express from "express";
import path from "node:path";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { randomUUID } from "node:crypto";
import { mongoLimiter, type LimiterFactory } from "./middleware/rate-limit.js";
import { log } from "./utils/log.js";
import { sendTokenMail } from "./services/mail.js";
import mongoose from "mongoose";
import type { Config } from "./config/env.js";
import { originGuard } from "./middleware/security.js";
import { authRoutes } from "./routes/auth.js";
import { courseRoutes } from "./routes/courses.js";
import { authenticate, type AuthRequest } from "./middleware/security.js";
import { Course, Progress, QuizAttempt } from "./models/index.js";
export function createApp(
  config: Config,
  options: { limiter?: LimiterFactory; sendMail?: typeof sendTokenMail } = {},
) {
  const limiter = options.limiter || mongoLimiter;
  const app = express();
  app.disable("x-powered-by");
  if (config.TRUST_PROXY === "true") app.set("trust proxy", 1);
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        callback(null, !!origin && config.origins.includes(origin));
      },
      credentials: true,
    }),
  );
  app.use((_req, res, next) => {
    res.locals.requestId = randomUUID();
    res.set("X-Request-Id", res.locals.requestId);
    next();
  });
  // No API response, including readiness and limiter failures, may be cached.
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    res.set("CDN-Cache-Control", "no-store");
    res.set("Vercel-CDN-Cache-Control", "no-store");
    next();
  });
  app.get("/api/health", (_req, res) =>
    res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({
      status: mongoose.connection.readyState === 1 ? "ok" : "unavailable",
    }),
  );
  // Rate-limit API requests, not immutable assets or the public landing page.
  app.use("/api", limiter({ scope: "global", windowMs: 60_000, limit: 120 }));
  app.use(express.json({ limit: "32kb" }));
  app.use(cookieParser());
  app.use("/api", originGuard(config));
  app.get("/api/dashboard", authenticate, async (req: AuthRequest, res) => {
    const userId = new mongoose.Types.ObjectId(req.auth!.userId);
    const [courses, attempts, progress] = await Promise.all([
      Course.countDocuments({ userId, generationStatus: "completed" }),
      QuizAttempt.countDocuments({ userId }),
      Progress.aggregate([
        { $match: { userId } },
        {
          $group: {
            _id: null,
            completedLessons: { $sum: { $size: "$completedLessons" } },
          },
        },
      ]),
    ]);
    res.json({
      courses,
      attempts,
      completedLessons: progress[0]?.completedLessons || 0,
    });
  });
  app.use("/api/auth", authRoutes(config, limiter, options.sendMail));
  app.use("/api/courses", courseRoutes(config));
  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));
  if (config.NODE_ENV === "production") {
    const root = path.resolve("dist");
    app.use(express.static(root));
    app.get("/{*path}", (_req, res) =>
      res.sendFile(path.join(root, "index.html")),
    );
  }
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const error = err as { type?: string; status?: number };
      if (error.type === "entity.parse.failed")
        return res.status(400).json({ error: "Invalid JSON" });
      if (error.type === "entity.too.large")
        return res.status(413).json({ error: "Request too large" });
      log("error", "request_failed", res.locals.requestId);
      return res.status(500).json({ error: "Internal server error" });
    },
  );
  return app;
}
