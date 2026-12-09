import type mongoose from "mongoose";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import nodemailer from "nodemailer";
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
  .refine(
    (s) => Buffer.byteLength(s, "utf8") <= 72,
    "Password must be at most 72 UTF-8 bytes",
  );
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many requests. Try again later." },
});
export function authRoutes(config: Config) {
  const router = Router();
  router.use(authLimiter);
  async function createSession(
    res: import("express").Response,
    userId: mongoose.Types.ObjectId,
  ) {
    const token = randomToken(),
      csrfToken = randomToken();
    await Session.create({
      userId,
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
    const { name, email: address, password: pass } = parsed.data;
    const passwordHash = await bcrypt.hash(pass, 12);
    try {
      const user = await User.create({ name, email: address, passwordHash });
      const csrfToken = await createSession(res, user._id);
      return res
        .status(201)
        .json({
          user: { id: user.id, name: user.name, email: user.email },
          csrfToken,
        });
    } catch (e) {
      if ((e as { code?: number }).code === 11000)
        return res
          .status(409)
          .json({ error: "Unable to register with this email" });
      throw e;
    }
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
    const csrfToken = await createSession(res, user._id);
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
    res.json({ ok: true });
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
    if (
      !config.SMTP_HOST ||
      !config.MAIL_FROM ||
      !config.SMTP_USER ||
      !config.SMTP_PASSWORD
    )
      return res
        .status(503)
        .json({ error: "Password reset is not configured" });
    const user = await User.findOne({ email: parsed.data.email });
    if (user) {
      const token = randomToken();
      user.resetHash = hash(token);
      user.resetExpires = new Date(Date.now() + 30 * 60000);
      await user.save();
      const transport = nodemailer.createTransport({
        host: config.SMTP_HOST,
        port: config.SMTP_PORT,
        secure: config.SMTP_PORT === 465,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
        auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD },
      });
      const url = new URL("/reset-password", config.PUBLIC_APP_URL);
      url.searchParams.set("token", token);
      try {
        await transport.sendMail({
          from: config.MAIL_FROM,
          to: user.email,
          subject: "Reset your AI Course Builder password",
          text: `Reset your password within 30 minutes: ${url.toString()}\nIf you did not request this, ignore this message.`,
        });
      } catch {
        await User.updateOne(
          { _id: user._id },
          { $unset: { resetHash: 1, resetExpires: 1 } },
        ); /* Do not reveal account existence or mail errors. */
      }
    }
    return res.json({
      message: "If the account exists, reset instructions will be sent.",
    });
  });
  router.post("/reset-password", async (req, res) => {
    const parsed = z
      .object({ token: z.string().regex(/^[a-f0-9]{64}$/), password })
      .strict()
      .safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ error: "Invalid reset request" });
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await User.findOneAndUpdate(
      { resetHash: hash(parsed.data.token), resetExpires: { $gt: new Date() } },
      { $set: { passwordHash }, $unset: { resetHash: 1, resetExpires: 1 } },
      { new: true },
    );
    if (!user)
      return res
        .status(400)
        .json({ error: "Reset link is invalid or expired" });
    await Session.deleteMany({ userId: user._id });
    return res.json({ message: "Password updated. Please log in." });
  });
  return router;
}
