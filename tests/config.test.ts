import { afterEach, describe, expect, it, vi } from "vitest";
import { loadEnv } from "../server/src/config/env";

afterEach(() => vi.unstubAllEnvs());
function production(uri: string) {
  const values = {
    NODE_ENV: "production",
    MONGODB_URI: uri,
    CLIENT_ORIGINS: "https://app.example.com",
    PUBLIC_APP_URL: "https://app.example.com",
    GEMINI_API_KEY: "test",
    GEMINI_MODEL: "test",
    SMTP_HOST: "smtp.example.com",
    SMTP_USER: "test",
    SMTP_PASSWORD: "test",
    MAIL_FROM: "test@example.com",
  };
  Object.entries(values).forEach(([key, value]) => vi.stubEnv(key, value));
  return loadEnv();
}
describe("production configuration", () => {
  it("requires MongoDB TLS and rejects explicitly insecure settings", () => {
    for (const uri of [
      "mongodb://db.example.com/app",
      "mongodb+srv://db.example.com/app?tls=false",
      "mongodb+srv://db.example.com/app?tlsAllowInvalidCertificates=true",
      "mongodb://db.example.com/app?tls=true&tlsAllowInvalidHostnames=true",
    ]) {
      expect(() => production(uri)).toThrow(/MongoDB TLS/);
    }
  });
  it("allows SRV default TLS or explicitly enabled TLS", () => {
    expect(production("mongodb+srv://db.example.com/app").NODE_ENV).toBe(
      "production",
    );
    expect(production("mongodb://db.example.com/app?tls=true").NODE_ENV).toBe(
      "production",
    );
  });
});
