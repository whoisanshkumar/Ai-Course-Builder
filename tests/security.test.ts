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
    expect(result.headers["cache-control"]).toBe("no-store");
    expect(result.headers["vercel-cdn-cache-control"]).toBe("no-store");
    expect(JSON.stringify(result.body)).not.toContain(
      "private connection details",
    );
  });
  it("applies the shared limiter to API calls but not the public frontend", async () => {
    const blocked = createApp(config, {
      limiter: () => (_req, _res, next) => next(new Error("blocked")),
    });
    expect((await request(blocked).get("/assets/app.js")).status).toBe(404);
    expect((await request(blocked).get("/api/courses")).status).toBe(500);
  });
  it("rejects bodies above the 32kb API limit", async () => {
    const result = await request(app)
      .post("/api/auth/login")
      .set("Origin", "http://localhost:5173")
      .send({ password: "x".repeat(33_000) });
    expect(result.status).toBe(413);
  });
  it("requires authentication across protected course and dashboard endpoints", async () => {
    const id = "507f1f77bcf86cd799439013";
    for (const path of [
      "/api/dashboard",
      "/api/courses",
      `/api/courses/${id}`,
      `/api/courses/${id}/attempts`,
    ]) {
      expect((await request(app).get(path)).status, path).toBe(401);
    }
    for (const path of [
      "/api/courses/generate",
      `/api/courses/${id}/lessons/0/0/complete`,
      `/api/courses/${id}/modules/0/quiz`,
    ]) {
      expect(
        (
          await request(app)
            .post(path)
            .set("Origin", "http://localhost:5173")
            .send({})
        ).status,
        path,
      ).toBe(401);
    }
    expect(
      (
        await request(app)
          .patch(`/api/courses/${id}`)
          .set("Origin", "http://localhost:5173")
          .send({})
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .delete(`/api/courses/${id}`)
          .set("Origin", "http://localhost:5173")
          .send({})
      ).status,
    ).toBe(401);
  });
  it("reports readiness failure when MongoDB is disconnected", async () => {
    const response = await request(app).get("/api/health");
    expect(response.status).toBe(503);
    expect(response.headers["cache-control"]).toBe("no-store");
  });
});
