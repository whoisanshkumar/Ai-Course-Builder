import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../server/src/app";
import { Course, Session, User } from "../server/src/models/index";
import { content } from "./fixtures";
import type { Config } from "../server/src/config/env";
const app = createApp(
  {
    NODE_ENV: "test",
    origins: ["http://localhost:5173"],
    DAILY_GENERATION_LIMIT: 3,
    TRUST_PROXY: "false",
  } as Config,
  { limiter: () => (_req, _res, next) => next() },
);
describe("owner-scoped API response", () => {
  it("uses session ownership in queries and strips answer keys", async () => {
    vi.spyOn(Session, "findOne").mockReturnValue({
      lean: async () => ({
        _id: "507f1f77bcf86cd799439012",
        userId: "507f1f77bcf86cd799439011",
        csrf: "abc",
      }),
    } as any);
    vi.spyOn(User, "findById").mockReturnValue({
      select: () => ({
        lean: async () => ({ emailVerified: true, sessionVersion: 0 }),
      }),
    } as any);
    const find = vi.spyOn(Course, "findOne").mockReturnValue({
      lean: async () => ({
        _id: "507f1f77bcf86cd799439013",
        generationStatus: "completed",
        topic: "Types",
        content,
      }),
    } as any);
    const { Progress } = await import("../server/src/models/index");
    vi.spyOn(Progress, "findOne").mockReturnValue({
      lean: async () => null,
    } as any);
    const r = await request(app)
      .get("/api/courses/507f1f77bcf86cd799439013")
      .set("Cookie", `session=${"a".repeat(64)}`);
    expect(r.status).toBe(200);
    expect(find).toHaveBeenCalledWith({
      _id: "507f1f77bcf86cd799439013",
      userId: "507f1f77bcf86cd799439011",
    });
    expect(JSON.stringify(r.body)).not.toContain("correctAnswer");
    expect(JSON.stringify(r.body)).not.toContain("explanation");
  });
  it("does not report a successful edit if the course was deleted concurrently", async () => {
    vi.spyOn(Session, "findOne").mockReturnValue({
      lean: async () => ({
        _id: "507f1f77bcf86cd799439012",
        userId: "507f1f77bcf86cd799439011",
        csrf: "abc",
      }),
    } as any);
    vi.spyOn(User, "findById").mockReturnValue({
      select: () => ({
        lean: async () => ({ emailVerified: true, sessionVersion: 0 }),
      }),
    } as any);
    vi.spyOn(Course, "findOne").mockReturnValue({
      lean: async () => ({
        _id: "507f1f77bcf86cd799439013",
        generationStatus: "completed",
        content,
      }),
    } as any);
    const update = vi
      .spyOn(Course, "updateOne")
      .mockResolvedValue({ matchedCount: 0 } as any);
    const result = await request(app)
      .patch("/api/courses/507f1f77bcf86cd799439013")
      .set("Cookie", `session=${"a".repeat(64)}`)
      .set("Origin", "http://localhost:5173")
      .set("x-csrf-token", "abc")
      .send({ title: "Edited", description: "Description" });
    expect(result.status).toBe(404);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "507f1f77bcf86cd799439011",
        generationStatus: "completed",
      }),
      expect.anything(),
      { runValidators: true },
    );
  });
  it("returns 404 when an owner-scoped query finds nothing", async () => {
    vi.spyOn(Session, "findOne").mockReturnValue({
      lean: async () => ({
        _id: "507f1f77bcf86cd799439012",
        userId: "507f1f77bcf86cd799439011",
        csrf: "abc",
      }),
    } as any);
    vi.spyOn(User, "findById").mockReturnValue({
      select: () => ({
        lean: async () => ({ emailVerified: true, sessionVersion: 0 }),
      }),
    } as any);
    vi.spyOn(Course, "findOne").mockReturnValue({
      lean: async () => null,
    } as any);
    expect(
      (
        await request(app)
          .get("/api/courses/507f1f77bcf86cd799439013")
          .set("Cookie", `session=${"a".repeat(64)}`)
      ).status,
    ).toBe(404);
  });
});
