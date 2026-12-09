import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { content, input } from "./fixtures";
vi.mock("../server/src/services/ai.js", () => ({
  generateCourse: vi.fn(async () => content),
}));
import { createApp } from "../server/src/app";
import {
  User,
  Course,
  Session,
  Progress,
  QuizAttempt,
  Quota,
} from "../server/src/models/index";
import type { Config } from "../server/src/config/env";
const uri = process.env.TEST_MONGODB_URI;
const config = {
  NODE_ENV: "test",
  origins: ["http://localhost:5173"],
  DAILY_GENERATION_LIMIT: 3,
  TRUST_PROXY: "false",
  GEMINI_API_KEY: "test",
  GEMINI_MODEL: "mocked",
} as Config;
const app = createApp(config);
const origin = "http://localhost:5173";
describe.skipIf(!uri)("MongoDB API integration (mocked Gemini)", () => {
  const a = request.agent(app),
    b = request.agent(app);
  let tokenA = "",
    tokenB = "",
    id = "";
  beforeAll(async () => {
    const dbName = new URL(uri!).pathname.slice(1);
    if (!dbName.endsWith("_test"))
      throw new Error("TEST_MONGODB_URI database name must end in _test");
    await mongoose.connect(uri!);
    await Promise.all(
      [User, Course, Session, Progress, QuizAttempt, Quota].map((m) =>
        m.init(),
      ),
    );
    await mongoose.connection.dropDatabase();
    await Promise.all(
      [User, Course, Session, Progress, QuizAttempt, Quota].map((m) =>
        m.createIndexes(),
      ),
    );
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  it("registers users and sets HttpOnly sessions", async () => {
    const r = await a
      .post("/api/auth/register")
      .set("Origin", origin)
      .send({
        name: "Alice",
        email: "alice@example.com",
        password: "correct horse battery",
      });
    expect(r.status).toBe(201);
    expect(String(r.headers["set-cookie"])).toContain("HttpOnly");
    tokenA = r.body.csrfToken;
    const s = await b
      .post("/api/auth/register")
      .set("Origin", origin)
      .send({
        name: "Bob",
        email: "bob@example.com",
        password: "correct horse battery",
      });
    expect(s.status).toBe(201);
    tokenB = s.body.csrfToken;
  });
  it("enforces CSRF and creates one persisted course per idempotency key", async () => {
    expect(
      (await a.post("/api/courses/generate").set("Origin", origin).send(input))
        .status,
    ).toBe(403);
    const key = "1234567890123456";
    const r = await a
      .post("/api/courses/generate")
      .set("Origin", origin)
      .set("X-CSRF-Token", tokenA)
      .set("Idempotency-Key", key)
      .send(input);
    expect(r.status).toBe(201);
    id = r.body.id;
    const again = await a
      .post("/api/courses/generate")
      .set("Origin", origin)
      .set("X-CSRF-Token", tokenA)
      .set("Idempotency-Key", key)
      .send(input);
    expect(again.body.id).toBe(id);
    expect(await Course.countDocuments()).toBe(1);
  });
  it("isolates user data and hides answer keys", async () => {
    expect((await b.get(`/api/courses/${id}`)).status).toBe(404);
    expect(
      (
        await b
          .post(`/api/courses/${id}/lessons/0/0/complete`)
          .set("Origin", origin)
          .set("X-CSRF-Token", tokenB)
          .send({})
      ).status,
    ).toBe(404);
    const r = await a.get(`/api/courses/${id}`);
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.body)).not.toContain("correctAnswer");
    expect(JSON.stringify(r.body)).not.toContain("explanation");
  });
  it("persists progress and evaluates quizzes server-side", async () => {
    const progress = await a
      .post(`/api/courses/${id}/lessons/0/0/complete`)
      .set("Origin", origin)
      .set("X-CSRF-Token", tokenA)
      .send({});
    expect(progress.body.overallProgress).toBe(100);
    const q = await a
      .post(`/api/courses/${id}/modules/0/quiz`)
      .set("Origin", origin)
      .set("X-CSRF-Token", tokenA)
      .send({ answers: ["Types"] });
    expect(q.body.score).toBe(100);
    expect(await QuizAttempt.countDocuments()).toBe(1);
    expect(
      (await a.get(`/api/courses/${id}`)).body.progress.overallProgress,
    ).toBe(100);
  });
  it("invalidates logout sessions", async () => {
    expect(
      (
        await a
          .post("/api/auth/logout")
          .set("Origin", origin)
          .set("X-CSRF-Token", tokenA)
          .send({})
      ).status,
    ).toBe(200);
    expect((await a.get("/api/auth/session")).status).toBe(401);
  });
});
