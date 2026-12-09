import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { Session, User } from "../models/index.js";
import type { Config } from "../config/env.js";
export const randomToken = () => randomBytes(32).toString("hex");
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export type AuthRequest = Request & {
  auth?: { userId: string; sessionId: string; csrf: string };
};
export function originGuard(config: Config) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const origin = req.get("origin");
    if (!origin || !config.origins.includes(origin))
      return res.status(403).json({ error: "Request origin not allowed" });
    if (!req.is("application/json"))
      return res.status(415).json({ error: "JSON required" });
    next();
  };
}
export async function authenticate(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  const token = req.cookies?.session;
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token))
    return res.status(401).json({ error: "Authentication required" });
  const session = await Session.findOne({
    tokenHash: hash(token),
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!session)
    return res.status(401).json({ error: "Authentication required" });
  const user = await User.findById(session.userId)
    .select("emailVerified sessionVersion")
    .lean();
  if (
    !user ||
    !user.emailVerified ||
    (user.sessionVersion || 0) !== (session.credentialVersion || 0)
  )
    return res.status(401).json({ error: "Authentication required" });
  req.auth = {
    userId: String(session.userId),
    sessionId: String(session._id),
    csrf: session.csrf,
  };
  next();
}
export function csrf(req: AuthRequest, res: Response, next: NextFunction) {
  const provided = req.get("x-csrf-token") || "";
  const expected = req.auth?.csrf || "";
  if (
    !provided ||
    Buffer.byteLength(provided) !== Buffer.byteLength(expected) ||
    !timingSafeEqual(Buffer.from(provided), Buffer.from(expected))
  )
    return res.status(403).json({ error: "Invalid CSRF token" });
  next();
}
export function cookieOptions(config: Config) {
  return {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}
