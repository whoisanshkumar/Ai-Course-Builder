import nodemailer from "nodemailer";
import type { Config } from "../config/env.js";
import { log } from "../utils/log.js";
export function mailConfigured(config: Config) {
  return !!(
    config.SMTP_HOST &&
    config.SMTP_USER &&
    config.SMTP_PASSWORD &&
    config.MAIL_FROM
  );
}
export async function sendTokenMail(
  config: Config,
  to: string,
  kind: "verify" | "reset",
  token: string,
) {
  const url = new URL(
    kind === "verify" ? "/verify-email" : "/reset-password",
    config.PUBLIC_APP_URL,
  );
  // Fragments are not transmitted in HTTP requests or server access logs.
  url.hash = token;
  const transport = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_PORT === 465,
    requireTLS: config.SMTP_PORT !== 465,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD },
  });
  try {
    await transport.sendMail({
      from: config.MAIL_FROM,
      to,
      subject:
        kind === "verify"
          ? "Verify your AI Course Builder email"
          : "Reset your AI Course Builder password",
      text: `${kind === "verify" ? "Verify your email" : "Reset your password"}: ${url.toString()}\nIf you did not request this, ignore this message.`,
    });
    return true;
  } catch {
    log(
      "error",
      kind === "verify" ? "verification_mail_failed" : "reset_mail_failed",
    );
    return false;
  } finally {
    transport.close();
  }
}
