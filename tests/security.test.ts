import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../server/src/app";
import { RateCounter } from "../server/src/models/index";
import { vi } from "vitest";
import type { Config } from "../server/src/config/env";
const config = {
  NODE_ENV: "test",
  origins: ["http://localhost:5173"],
  DAILY_GENERATION_LIMIT: 3,
  TRUST_PROXY: "false",
} as Config;
const app = createApp(config, { limiter: () => (_req, _res, next) => next() });
describe("API perimeter", () => {
  it("rejects cross-origin mutations", async () => {
    const r = await request(app)
      .post("/api/auth/login")
      .set("Origin", "https://attacker.example")
      .send({ email: "a@example.com", password: "hello" });
    expect(r.status).toBe(403);
  });
  it("rejects requests without an origin", async () => {
    expect((await request(app).post("/api/auth/login").send({})).status).toBe(
      403,
    );
  });
  it("rejects non-JSON state changes", async () => {
    const r = await request(app)
      .post("/api/auth/login")
      .set("Origin", "http://localhost:5173")
      .type("form")
      .send({ a: "b" });
    expect(r.status).toBe(415);
  });
  it("rejects unauthenticated access", async () => {
    const r = await request(app).get("/api/courses");
    expect(r.status).toBe(401);
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    expect(r.headers["x-powered-by"]).toBeUndefined();
  });
  it("validates input without reflecting it", async () => {
    const r = await request(app)
      .post("/api/auth/register")
      .set("Origin", "http://localhost:5173")
      .send({ name: "", email: { $ne: null }, password: "short" });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).not.toContain("$ne");
  });
  it("returns a generic error for invalid JSON", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .set("Origin", "http://localhost:5173")
      .set("Content-Type", "application/json")
      .send("{bad");
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Invalid JSON" });
  });
  it("fails closed without exposing database details when the shared limiter is unavailable", async () => {
    vi.spyOn(RateCounter, "findOneAndUpdate").mockRejectedValueOnce(
      new Error("private connection details") as never,
    );
    const result = await request(createApp(config)).get("/api/courses");
    expect(result.status).toBe(503);
    expect(JSON.stringify(result.body)).not.toContain(
      "private connection details",
    );
  });
  it("reports readiness failure when MongoDB is disconnected", async () => {
    expect((await request(app).get("/api/health")).status).toBe(503);
  });
});
