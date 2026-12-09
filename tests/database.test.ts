import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import bcrypt from "bcryptjs";
import { hash } from "../server/src/middleware/security";
import { content, input } from "./fixtures";
const sent = vi.hoisted(() => new Map<string, string>());
vi.mock("../server/src/services/mail.js", () => ({
  mailConfigured: () => true,
  sendTokenMail: async (
    _config: unknown,
    to: string,
    kind: string,
    token: string,
  ) => {
    sent.set(`${kind}:${to}`, token);
    return true;
  },
}));
import { createApp } from "../server/src/app";
import {
  User,
  Course,
  Session,
  Progress,
  QuizAttempt,
  Quota,
  GenerationJob,
  RateCounter,
} from "../server/src/models/index";
import { processOneGeneration } from "../server/src/services/generation";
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
const models = [
  User,
  Course,
  Session,
  Progress,
  QuizAttempt,
  Quota,
  GenerationJob,
  RateCounter,
];
describe.skipIf(!uri)(
  "MongoDB replica-set integration (mocked email and Gemini)",
  () => {
    const a = request.agent(app),
      b = request.agent(app);
    let tokenA = "",
      tokenB = "",
      id = "";
    let connected = false;
    beforeAll(async () => {
      const dbName = new URL(uri!).pathname.slice(1);
      if (!dbName.endsWith("_test"))
        throw new Error("TEST_MONGODB_URI database name must end in _test");
      await mongoose.connect(uri!);
      connected = true;
      const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
      if (!hello.setName && hello.msg !== "isdbgrid")
        throw new Error("Tests require a replica set");
      await mongoose.connection.dropDatabase();
      await Promise.all(models.map((m) => m.createIndexes()));
    }, 30000);
    afterAll(async () => {
      if (connected) {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
      }
    });
    it("registers without a session, verifies email, and logs in", async () => {
      for (const [agent, name, address] of [
        [a, "Alice", "alice@example.com"],
        [b, "Bob", "bob@example.com"],
      ] as const) {
        const registered = await agent
          .post("/api/auth/register")
          .set("Origin", origin)
          .send({ name, email: address, password: "correct horse battery" });
        expect(registered.status).toBe(202);
        expect(registered.headers["set-cookie"]).toBeUndefined();
        expect(
          (
            await agent
              .post("/api/auth/login")
              .set("Origin", origin)
              .send({ email: address, password: "correct horse battery" })
          ).status,
        ).toBe(403);
        const verified = await agent
          .post("/api/auth/verify-email")
          .set("Origin", origin)
          .send({ token: sent.get(`verify:${address}`) });
        expect(verified.status).toBe(200);
        expect(
          (
            await agent
              .post("/api/auth/verify-email")
              .set("Origin", origin)
              .send({ token: sent.get(`verify:${address}`) })
          ).status,
        ).toBe(400);
        const logged = await agent
          .post("/api/auth/login")
          .set("Origin", origin)
          .send({ email: address, password: "correct horse battery" });
        expect(logged.status).toBe(200);
        expect(String(logged.headers["set-cookie"])).toContain("HttpOnly");
        if (name === "Alice") tokenA = logged.body.csrfToken;
        else tokenB = logged.body.csrfToken;
      }
    }, 30000);
    it("hashes passwords, prevents duplicate accounts and rejects expired sessions", async () => {
      const alice = await User.findOne({ email: "alice@example.com" }).select(
        "+passwordHash",
      );
      expect(alice?.passwordHash).not.toBe("correct horse battery");
      expect(
        await bcrypt.compare("correct horse battery", alice!.passwordHash),
      ).toBe(true);
      const duplicate = await request(app)
        .post("/api/auth/register")
        .set("Origin", origin)
        .send({
          name: "Impostor",
          email: "ALICE@example.com",
          password: "another secure password",
        });
      expect(duplicate.status).toBe(202);
      expect(await User.countDocuments({ email: "alice@example.com" })).toBe(1);
      expect((await User.findById(alice!._id))?.name).toBe("Alice");
      const expiredToken = "f".repeat(64);
      await Session.create({
        userId: alice!._id,
        tokenHash: hash(expiredToken),
        csrf: "csrf",
        expiresAt: new Date(Date.now() - 60_000),
      });
      expect(
        (
          await request(app)
            .get("/api/auth/session")
            .set("Cookie", `session=${expiredToken}`)
        ).status,
      ).toBe(401);
    }, 30000);
    it("enforces CSRF, atomically queues once and persists generated content", async () => {
      expect(
        (
          await a
            .post("/api/courses/generate")
            .set("Origin", origin)
            .send(input)
        ).status,
      ).toBe(403);
      const key = "1234567890123456";
      const r = await a
        .post("/api/courses/generate")
        .set("Origin", origin)
        .set("X-CSRF-Token", tokenA)
        .set("Idempotency-Key", key)
        .send(input);
      expect(r.status).toBe(202);
      id = r.body.id;
      const again = await a
        .post("/api/courses/generate")
        .set("Origin", origin)
        .set("X-CSRF-Token", tokenA)
        .set("Idempotency-Key", key)
        .send(input);
      expect(again.status).toBe(202);
      expect(again.body.id).toBe(id);
      const conflicting = await a
        .post("/api/courses/generate")
        .set("Origin", origin)
        .set("X-CSRF-Token", tokenA)
        .set("Idempotency-Key", key)
        .send({ ...input, topic: "Different request" });
      expect(conflicting.status).toBe(409);
      const pending = await a.get(`/api/courses/${id}`);
      expect(pending.status).toBe(200);
      expect(pending.body.job.state).toBe("queued");
      expect(pending.body.request.topic).toBe(input.topic);
      expect((await b.get(`/api/courses/${id}`)).status).toBe(404);
      expect(await Course.countDocuments()).toBe(1);
      expect(await GenerationJob.countDocuments({ state: "queued" })).toBe(1);
      expect(await Quota.findOne().then((q) => q?.count)).toBe(1);
      expect(await processOneGeneration(config, async () => content)).toBe(
        true,
      );
      expect((await Course.findById(id))?.generationStatus).toBe("completed");
      expect(await GenerationJob.countDocuments({ state: "completed" })).toBe(
        1,
      );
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
      expect((await b.get(`/api/courses/${id}/attempts`)).status).toBe(404);
      expect(
        (
          await b
            .patch(`/api/courses/${id}`)
            .set("Origin", origin)
            .set("X-CSRF-Token", tokenB)
            .send({ title: "Other", description: "Other" })
        ).status,
      ).toBe(404);
      expect(
        (
          await b
            .delete(`/api/courses/${id}`)
            .set("Origin", origin)
            .set("X-CSRF-Token", tokenB)
            .send({})
        ).status,
      ).toBe(404);
      expect(
        (
          await b
            .post(`/api/courses/${id}/modules/0/quiz`)
            .set("Origin", origin)
            .set("X-CSRF-Token", tokenB)
            .send({ answers: ["Types"] })
        ).status,
      ).toBe(404);
      const r = await a.get(`/api/courses/${id}`);
      expect(r.status).toBe(200);
      expect(JSON.stringify(r.body)).not.toContain("correctAnswer");
      expect(JSON.stringify(r.body)).not.toContain("explanation");
    });
    it("persists progress and evaluates quizzes server-side", async () => {
      const p = await a
        .post(`/api/courses/${id}/lessons/0/0/complete`)
        .set("Origin", origin)
        .set("X-CSRF-Token", tokenA)
        .send({});
      expect(p.body.overallProgress).toBe(100);
      const q = await a
        .post(`/api/courses/${id}/modules/0/quiz`)
        .set("Origin", origin)
        .set("X-CSRF-Token", tokenA)
        .send({ answers: ["Types"] });
      expect(q.body.score).toBe(100);
      expect(q.body.results[0].explanation).toBe(
        content.modules[0].quiz.questions[0].explanation,
      );
      const invalid = await a
        .post(`/api/courses/${id}/modules/0/quiz`)
        .set("Origin", origin)
        .set("X-CSRF-Token", tokenA)
        .send({ answers: ["not an option"] });
      expect(invalid.status).toBe(400);
      const wrong = await a
        .post(`/api/courses/${id}/modules/0/quiz`)
        .set("Origin", origin)
        .set("X-CSRF-Token", tokenA)
        .send({ answers: ["Nothing"] });
      expect(wrong.status).toBe(200);
      expect(wrong.body.score).toBe(0);
      expect(wrong.body.results[0].correct).toBe(false);
      expect(await QuizAttempt.countDocuments()).toBe(2);
      const library = await a.get("/api/courses");
      expect(
        library.body.items.find((item: { id: string }) => item.id === id)
          .overallProgress,
      ).toBe(100);
      expect(JSON.stringify(library.body)).not.toContain("correctAnswer");

      expect(
        (await a.get(`/api/courses/${id}`)).body.progress.overallProgress,
      ).toBe(100);
    });
    it("rolls back a failed cascading deletion", async () => {
      const spy = vi
        .spyOn(QuizAttempt, "deleteMany")
        .mockRejectedValueOnce(new Error("sensitive internal details"));
      const result = await a
        .delete(`/api/courses/${id}`)
        .set("Origin", origin)
        .set("X-CSRF-Token", tokenA)
        .send({});
      spy.mockRestore();
      expect(result.status).toBe(500);
      expect(JSON.stringify(result.body)).not.toContain("sensitive");
      expect(await Course.countDocuments({ _id: id })).toBe(1);
      expect(await Progress.countDocuments({ courseId: id })).toBe(1);
    });
    it("recovers an expired worker lease and completes a queued job", async () => {
      const r = await a
        .post("/api/courses/generate")
        .set("Origin", origin)
        .set("X-CSRF-Token", tokenA)
        .set("Idempotency-Key", "another-key-123456789")
        .send({ ...input, topic: "A different topic" });
      expect(r.status).toBe(202);
      await GenerationJob.updateOne(
        { courseId: r.body.id },
        {
          $set: {
            state: "running",
            leaseUntil: new Date(Date.now() - 1000),
            leaseToken: "old-lease",
            attempts: 1,
          },
        },
      );
      await processOneGeneration(config, async () => content);
      expect((await Course.findById(r.body.id))?.generationStatus).toBe(
        "completed",
      );
      expect(
        (await GenerationJob.findOne({ courseId: r.body.id }))?.attempts,
      ).toBe(2);
    });
    it("fences a stale worker after a lease is stolen", async () => {
      const queued = await a
        .post("/api/courses/generate")
        .set("Origin", origin)
        .set("X-CSRF-Token", tokenA)
        .set("Idempotency-Key", "fenced-worker-key-123456")
        .send({ ...input, topic: "Another separate topic" });
      expect(queued.status).toBe(202);
      let release!: () => void;
      let started!: () => void;
      const ready = new Promise<void>((resolve) => {
        started = resolve;
      });
      const wait = new Promise<void>((resolve) => {
        release = resolve;
      });
      const worker = processOneGeneration(config, async () => {
        started();
        await wait;
        return content;
      });
      await ready;
      await GenerationJob.updateOne(
        { courseId: queued.body.id },
        {
          $set: {
            leaseToken: "new-owner",
            leaseUntil: new Date(Date.now() - 1000),
          },
        },
      );
      release();
      await worker;
      expect((await Course.findById(queued.body.id))?.generationStatus).toBe(
        "generating",
      );
      await processOneGeneration(config, async () => content);
      expect((await Course.findById(queued.body.id))?.generationStatus).toBe(
        "completed",
      );
    });
    it("atomically enforces quota under concurrent enqueue", async () => {
      const requests = Array.from({ length: 3 }, (_, i) =>
        b
          .post("/api/courses/generate")
          .set("Origin", origin)
          .set("X-CSRF-Token", tokenB)
          .set("Idempotency-Key", `quota-concurrent-key-${i}-123456`)
          .send({ ...input, topic: `Concurrent topic ${i}` }),
      );
      const responses = await Promise.all(requests);
      expect(responses.map((r) => r.status)).toEqual([202, 202, 202]);
      const denied = await b
        .post("/api/courses/generate")
        .set("Origin", origin)
        .set("X-CSRF-Token", tokenB)
        .set("Idempotency-Key", "quota-over-limit-key-123456")
        .send({ ...input, topic: "Over limit" });
      expect(denied.status).toBe(429);
      const bob = await User.findOne({ email: "bob@example.com" });
      expect((await Quota.findOne({ userId: bob!._id }))?.count).toBe(3);
      expect(await Course.countDocuments({ userId: bob!._id })).toBe(3);
      expect(await GenerationJob.countDocuments({ userId: bob!._id })).toBe(3);
    }, 30000);
    it("paginates owned courses and preserves progress across reconnect", async () => {
      const alice = await User.findOne({ email: "alice@example.com" });
      const docs = Array.from({ length: 13 }, (_, i) => ({
        userId: alice!._id,
        idempotencyKey: `pagination-${i}`,
        requestHash: `pagination-${i}`,
        topic: `Pagination ${i}`,
        learningObjectives: "Test",
        generationStatus: "completed",
        content,
        request: input,
      }));
      await Course.insertMany(docs);
      const page1 = await a.get("/api/courses?page=1");
      const page2 = await a.get("/api/courses?page=2");
      expect(page1.status).toBe(200);
      expect(page1.body.items).toHaveLength(12);
      expect(page1.body.hasMore).toBe(true);
      const firstIds = new Set(
        page1.body.items.map((item: { id: string }) => item.id),
      );
      expect(page2.body.items.length).toBeGreaterThan(0);
      expect(
        page2.body.items.every(
          (item: { id: string }) => !firstIds.has(item.id),
        ),
      ).toBe(true);
      await mongoose.disconnect();
      await mongoose.connect(uri!);
      const after = await a.get(`/api/courses/${id}`);
      expect(after.status).toBe(200);
      expect(after.body.progress.overallProgress).toBe(100);
      expect(
        (await a.get(`/api/courses/${id}/attempts`)).body.attempts,
      ).toHaveLength(2);
      await Course.deleteMany({
        userId: alice!._id,
        idempotencyKey: { $in: docs.map((d) => d.idempotencyKey) },
      });
    }, 30000);
    it("atomically resets password and invalidates existing sessions", async () => {
      const r = await a
        .post("/api/auth/forgot-password")
        .set("Origin", origin)
        .send({ email: "alice@example.com" });
      expect(r.status).toBe(200);
      const token = sent.get("reset:alice@example.com");
      const reset = await a
        .post("/api/auth/reset-password")
        .set("Origin", origin)
        .send({ token, password: "new correct password 123" });
      expect(reset.status).toBe(200);
      expect((await a.get("/api/auth/session")).status).toBe(401);
      expect(
        (
          await a
            .post("/api/auth/reset-password")
            .set("Origin", origin)
            .send({ token, password: "new correct password 123" })
        ).status,
      ).toBe(400);
      expect(
        (
          await a.post("/api/auth/login").set("Origin", origin).send({
            email: "alice@example.com",
            password: "correct horse battery",
          })
        ).status,
      ).toBe(401);
      expect(
        (
          await a.post("/api/auth/login").set("Origin", origin).send({
            email: "alice@example.com",
            password: "new correct password 123",
          })
        ).status,
      ).toBe(200);
    }, 30000);
    it("shares rate limits across independent application instances", async () => {
      await RateCounter.deleteMany({});
      const second = createApp(config);
      for (let i = 0; i < 20; i++) {
        const r = await request(i % 2 ? app : second)
          .post("/api/auth/resend-verification")
          .set("Origin", origin)
          .send({ email: `invalid${i}` });
        expect(r.status).toBe(400);
      }
      const blocked = await request(second)
        .post("/api/auth/resend-verification")
        .set("Origin", origin)
        .send({ email: "invalid" });
      expect(blocked.status).toBe(429);
    });
    it("throttles repeated attempts for one account", async () => {
      const second = createApp(config);
      for (let i = 0; i < 10; i++) {
        const r = await request(i % 2 ? app : second)
          .post("/api/auth/login")
          .set("Origin", origin)
          .send({ email: "throttle@example.com", password: "" });
        expect(r.status).toBe(400);
      }
      const blocked = await request(second)
        .post("/api/auth/login")
        .set("Origin", origin)
        .send({ email: "throttle@example.com", password: "" });
      expect(blocked.status).toBe(429);
    });
    it("invalidates logout sessions", async () => {
      const session = await a.get("/api/auth/session");
      const csrfToken = session.body.csrfToken;
      expect(
        (
          await a
            .post("/api/auth/logout")
            .set("Origin", origin)
            .set("X-CSRF-Token", csrfToken)
            .send({})
        ).status,
      ).toBe(200);
      expect((await a.get("/api/auth/session")).status).toBe(401);
    });
  },
);
