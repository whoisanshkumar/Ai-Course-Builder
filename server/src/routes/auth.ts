import type mongoose from "mongoose";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import type { Config } from "../config/env.js";
import { User, Session } from "../models/index.js";
import {
  authenticate,
  csrf,
  hash,
  randomToken,
  cookieOptions,
  type AuthRequest,
} from "../middleware/security.js";
import type { LimiterFactory } from "../middleware/rate-limit.js";
import { mailConfigured, sendTokenMail } from "../services/mail.js";
import { transaction } from "../services/transactions.js";
const email = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((s) => s.toLowerCase());
const password = z
  .string()
  .min(12)
  .max(72)
  .refine((s) => Buffer.byteLength(s, "utf8") <= 72);
const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
const genericVerification =
  "If the account can be verified, instructions will be sent.";
const genericReset = "If the account exists, reset instructions will be sent.";
export function authRoutes(
  config: Config,
  limiter: LimiterFactory,
  sendMail: typeof sendTokenMail = sendTokenMail,
) {
  const router = Router();
  for (const route of [
    "/register",
    "/login",
    "/forgot-password",
    "/reset-password",
    "/resend-verification",
    "/verify-email",
  ]) {
    router.use(
      route,
      limiter({ scope: `auth-ip-${route}`, windowMs: 15 * 60_000, limit: 20 }),
    );
  }
  for (const route of ["/login", "/forgot-password", "/resend-verification"]) {
    router.use(
      route,
      limiter({
        scope: `auth-account-${route}`,
        windowMs: 15 * 60_000,
        limit: 10,
        by: "account",
      }),
    );
  }
  async function createSession(
    res: import("express").Response,
    userId: mongoose.Types.ObjectId,
    credentialVersion: number,
  ) {
    const token = randomToken(),
      csrfToken = randomToken();
    await Session.create({
      userId,
      credentialVersion,
      tokenHash: hash(token),
      csrf: csrfToken,
      expiresAt: new Date(Date.now() + 7 * 86400000),
    });
    res.cookie("session", token, cookieOptions(config));
    return csrfToken;
  }
  router.post("/register", async (req, res) => {
    const parsed = z
      .object({ name: z.string().trim().min(1).max(100), email, password })
      .strict()
      .safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ error: "Invalid registration details" });
    if (!mailConfigured(config))
      return res
        .status(503)
        .json({ error: "Email verification is not configured" });
    const passHash = await bcrypt.hash(parsed.data.password, 12);
    const token = randomToken();
    try {
      await User.create({
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash: passHash,
        verificationHash: hash(token),
        verificationExpires: new Date(Date.now() + 24 * 60 * 60_000),
      });
      await sendMail(config, parsed.data.email, "verify", token);
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
    }
    return res.status(202).json({ message: genericVerification });
  });
  router.post("/resend-verification", async (req, res) => {
    const parsed = z.object({ email }).strict().safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ error: "Invalid email" });
    if (!mailConfigured(config))
      return res
        .status(503)
        .json({ error: "Email verification is not configured" });
    const token = randomToken();
    const tokenHash = hash(token);
    const user = await User.findOneAndUpdate(
      { email: parsed.data.email, emailVerified: false },
      {
        $set: {
          verificationHash: tokenHash,
          verificationExpires: new Date(Date.now() + 24 * 60 * 60_000),
        },
      },
      { new: true },
    );
    if (user) {
      const sent = await sendMail(config, user.email, "verify", token);
      if (!sent)
        await User.updateOne(
          { _id: user._id, verificationHash: tokenHash },
          { $unset: { verificationHash: 1, verificationExpires: 1 } },
        );
    }
    return res.json({ message: genericVerification });
  });
  router.post("/verify-email", async (req, res) => {
    const parsed = z
      .object({ token: tokenSchema })
      .strict()
      .safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ error: "Invalid verification request" });
    const user = await User.findOneAndUpdate(
      {
        verificationHash: hash(parsed.data.token),
        verificationExpires: { $gt: new Date() },
        emailVerified: false,
      },
      {
        $set: { emailVerified: true },
        $unset: { verificationHash: 1, verificationExpires: 1 },
      },
      { new: true },
    );
    if (!user)
      return res
        .status(400)
        .json({ error: "Verification link is invalid or expired" });
    return res.json({ message: "Email verified. Please log in." });
  });
  router.post("/login", async (req, res) => {
    const parsed = z
      .object({
        email,
        password: z
          .string()
          .min(1)
          .max(72)
          .refine((s) => Buffer.byteLength(s, "utf8") <= 72),
      })
      .strict()
      .safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ error: "Invalid login details" });
    const user = await User.findOne({ email: parsed.data.email }).select(
      "+passwordHash",
    );
    const valid = await bcrypt.compare(
      parsed.data.password,
      user?.passwordHash ||
        "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYVJQguXGPYs64b/8k.aDiQ3W7rFetCC",
    );
    if (!user || !valid)
      return res.status(401).json({ error: "Invalid email or password" });
    if (!user.emailVerified)
      return res
        .status(403)
        .json({ error: "Verify your email before logging in" });
    const csrfToken = await createSession(
      res,
      user._id,
      user.sessionVersion || 0,
    );
    return res.json({
      user: { id: user.id, name: user.name, email: user.email },
      csrfToken,
    });
  });
  router.get("/session", authenticate, async (req: AuthRequest, res) => {
    const user = await User.findById(req.auth!.userId).lean();
    if (!user)
      return res.status(401).json({ error: "Authentication required" });
    return res.json({
      user: { id: String(user._id), name: user.name, email: user.email },
      csrfToken: req.auth!.csrf,
    });
  });
  router.post("/logout", authenticate, csrf, async (req: AuthRequest, res) => {
    await Session.deleteOne({
      _id: req.auth!.sessionId,
      userId: req.auth!.userId,
    });
    res.clearCookie("session", { ...cookieOptions(config), maxAge: undefined });
    return res.json({ ok: true });
  });
  router.patch(
    "/profile",
    authenticate,
    csrf,
    async (req: AuthRequest, res) => {
      const parsed = z
        .object({ name: z.string().trim().min(1).max(100) })
        .strict()
        .safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json({ error: "Invalid name" });
      const user = await User.findByIdAndUpdate(
        req.auth!.userId,
        { name: parsed.data.name },
        { new: true, runValidators: true },
      );
      if (!user) return res.status(404).json({ error: "Not found" });
      return res.json({
        user: { id: user.id, name: user.name, email: user.email },
      });
    },
  );
  router.post("/forgot-password", async (req, res) => {
    const parsed = z.object({ email }).strict().safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ error: "Invalid email" });
    if (!mailConfigured(config))
      return res
        .status(503)
        .json({ error: "Password reset is not configured" });
    const token = randomToken(),
      tokenHash = hash(token);
    const user = await User.findOneAndUpdate(
      { email: parsed.data.email },
      {
        $set: {
          resetHash: tokenHash,
          resetExpires: new Date(Date.now() + 30 * 60_000),
        },
      },
      { new: true },
    );
    if (user) {
      const sent = await sendMail(config, user.email, "reset", token);
      if (!sent)
        await User.updateOne(
          { _id: user._id, resetHash: tokenHash },
          { $unset: { resetHash: 1, resetExpires: 1 } },
        );
    }
    return res.json({ message: genericReset });
  });
  router.post("/reset-password", async (req, res) => {
    const parsed = z
      .object({ token: tokenSchema, password })
      .strict()
      .safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ error: "Invalid reset request" });
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const changed = await transaction(async (session) => {
      const user = await User.findOneAndUpdate(
        {
          resetHash: hash(parsed.data.token),
          resetExpires: { $gt: new Date() },
        },
        {
          $set: { passwordHash },
          $inc: { sessionVersion: 1 },
          $unset: { resetHash: 1, resetExpires: 1 },
        },
        { new: true, session },
      );
      if (!user) return false;
      await Session.deleteMany({ userId: user._id }, { session });
      return true;
    });
    if (!changed)
      return res
        .status(400)
        .json({ error: "Reset link is invalid or expired" });
    return res.json({ message: "Password updated. Please log in." });
  });
  return router;
}
