import type { RequestHandler } from "express";
import { ipKeyGenerator } from "express-rate-limit";
import { RateCounter } from "../models/index.js";
import { hash } from "./security.js";

export type LimitSpec = {
  scope: string;
  windowMs: number;
  limit: number;
  by?: "ip" | "account";
};
export type LimiterFactory = (spec: LimitSpec) => RequestHandler;

// Fixed-window counters are shared across API instances. The key is a SHA-256
// digest, so account names and IPs are not stored. Database failure fails closed.
export const mongoLimiter: LimiterFactory =
  ({ scope, windowMs, limit, by = "ip" }) =>
  async (req, res, next) => {
    const raw =
      by === "account" && typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase().slice(0, 254)
        : ipKeyGenerator(req.ip || "unknown");
    const now = Date.now();
    const reset = Math.floor(now / windowMs) * windowMs + windowMs;
    const key = hash(`${scope}:${reset}:${raw}`);
    let counter;
    try {
      try {
        counter = await RateCounter.findOneAndUpdate(
          { key },
          {
            $inc: { hits: 1 },
            $setOnInsert: { expiresAt: new Date(reset + 60_000) },
          },
          { upsert: true, new: true },
        );
      } catch (error) {
        // Concurrent first requests may race on the unique index.
        if ((error as { code?: number }).code !== 11000) throw error;
        counter = await RateCounter.findOneAndUpdate(
          { key },
          { $inc: { hits: 1 } },
          { new: true },
        );
      }
      if (!counter) throw new Error("RATE_COUNTER_UNAVAILABLE");
      res.set("RateLimit-Limit", String(limit));
      res.set("RateLimit-Remaining", String(Math.max(0, limit - counter.hits)));
      res.set("RateLimit-Reset", String(Math.ceil((reset - now) / 1000)));
      if (counter.hits > limit) {
        res.set("Retry-After", String(Math.ceil((reset - now) / 1000)));
        return res
          .status(429)
          .json({ error: "Too many requests. Try again later." });
      }
      return next();
    } catch {
      return res.status(503).json({ error: "Service temporarily unavailable" });
    }
  };
