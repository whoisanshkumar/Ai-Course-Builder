import "dotenv/config";
import { z } from "zod";
const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGODB_URI: z.string().min(1),
  CLIENT_ORIGINS: z.string().min(1),
  GEMINI_API_KEY: z.string().default(""),
  GEMINI_MODEL: z.string().default(""),
  DAILY_GENERATION_LIMIT: z.coerce.number().int().min(1).max(100).default(3),
  TRUST_PROXY: z.enum(["true", "false"]).default("false"),
  SMTP_HOST: z.string().default(""),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: z.string().default(""),
  SMTP_PASSWORD: z.string().default(""),
  MAIL_FROM: z.string().default(""),
  PUBLIC_APP_URL: z.string().url().default("http://localhost:5173"),
});
export function loadEnv() {
  const env = envSchema.parse(process.env);
  const origins = env.CLIENT_ORIGINS.split(",").map((s) => s.trim());
  for (const origin of origins) {
    const url = new URL(origin);
    if (
      url.origin !== origin ||
      (env.NODE_ENV === "production" && url.protocol !== "https:")
    )
      throw new Error(
        "CLIENT_ORIGINS must contain exact HTTPS origins in production",
      );
  }
  if (
    env.NODE_ENV === "production" &&
    new URL(env.PUBLIC_APP_URL).protocol !== "https:"
  )
    throw new Error("PUBLIC_APP_URL must use HTTPS");
  const appUrl = new URL(env.PUBLIC_APP_URL);
  if (appUrl.origin !== env.PUBLIC_APP_URL || !origins.includes(appUrl.origin))
    throw new Error("PUBLIC_APP_URL must be an allowed exact origin");
  if (!/^mongodb(?:\+srv)?:\/\//.test(env.MONGODB_URI))
    throw new Error("Invalid MongoDB URI");
  if (env.NODE_ENV === "production") {
    const query = new URLSearchParams(env.MONGODB_URI.split("?")[1] || "");
    const options = Array.from(query.entries()).map(
      ([key, value]) => [key.toLowerCase(), value.toLowerCase()] as const,
    );
    const disabled = options.some(
      ([key, value]) => ["tls", "ssl"].includes(key) && value === "false",
    );
    const insecure = options.some(
      ([key, value]) =>
        [
          "tlsinsecure",
          "tlsallowinvalidcertificates",
          "tlsallowinvalidhostnames",
          "tlsdisablecertificaterevocationcheck",
        ].includes(key) && value === "true",
    );
    const explicitTls = options.some(
      ([key, value]) => ["tls", "ssl"].includes(key) && value === "true",
    );
    if (
      disabled ||
      insecure ||
      (!env.MONGODB_URI.startsWith("mongodb+srv://") && !explicitTls)
    )
      throw new Error(
        "MongoDB TLS with certificate and hostname verification is required in production",
      );
  }
  if (
    env.NODE_ENV === "production" &&
    (!env.GEMINI_API_KEY ||
      !env.GEMINI_MODEL ||
      !env.SMTP_HOST ||
      !env.SMTP_USER ||
      !env.SMTP_PASSWORD ||
      !env.MAIL_FROM)
  )
    throw new Error("Production AI and mail configuration required");
  return { ...env, origins };
}
export type Config = ReturnType<typeof loadEnv>;
