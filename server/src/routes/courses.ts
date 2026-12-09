import { Router } from "express";
import { z } from "zod";
import mongoose from "mongoose";
import type { Config } from "../config/env.js";
import {
  Course,
  Progress,
  QuizAttempt,
  GenerationJob,
} from "../models/index.js";
import {
  authenticate,
  csrf,
  hash,
  type AuthRequest,
} from "../middleware/security.js";
import { enqueueGeneration } from "../services/generation.js";
import { transaction } from "../services/transactions.js";
import {
  generationInput,
  courseOutput,
  type CourseContent,
} from "../validators/course.js";
function safeContent(content: CourseContent) {
  return {
    ...content,
    modules: content.modules.map((m) => ({
      ...m,
      quiz: {
        questions: m.quiz.questions.map(({ question, options }) => ({
          question,
          options,
        })),
      },
    })),
  };
}
function progressView(content: CourseContent, completed: string[]) {
  let total = 0;
  let done = 0;
  let modules = 0;
  content.modules.forEach((m, mi) => {
    let moduleDone = 0;
    m.lessons.forEach((_, li) => {
      total++;
      if (completed.includes(`${mi}:${li}`)) {
        done++;
        moduleDone++;
      }
    });
    if (moduleDone === m.lessons.length) modules++;
  });
  return {
    completedLessons: completed,
    completedModules: modules,
    overallProgress: total ? Math.round((done / total) * 100) : 0,
  };
}
export function courseRoutes(config: Config) {
  const router = Router();
  router.use(authenticate);
  router.get("/", async (req: AuthRequest, res) => {
    const page = Math.max(
      1,
      Math.min(1000, Number.parseInt(String(req.query.page || "1"), 10) || 1),
    );
    const limit = 12;
    const found = await Course.find({ userId: req.auth!.userId })
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit + 1)
      .select(
        "topic generationStatus content.title content.description content.difficulty content.modules.lessons.title createdAt failureCode",
      )
      .lean();
    const hasMore = found.length > limit;
    const items = found.slice(0, limit);
    const progress = await Progress.find({
      userId: req.auth!.userId,
      courseId: { $in: items.map((item) => item._id) },
    })
      .select("courseId completedLessons")
      .lean();
    const progressByCourse = new Map(
      progress.map((p) => [String(p.courseId), p.completedLessons.length]),
    );
    res.json({
      items: items.map((c) => ({
        id: String(c._id),
        topic: c.topic,
        status: c.generationStatus,
        title: c.content?.title,
        description: c.content?.description,
        difficulty: c.content?.difficulty,
        createdAt: c.createdAt,
        error: c.failureCode,
        overallProgress:
          c.generationStatus === "completed" && c.content?.modules
            ? Math.round(
                Math.min(
                  1,
                  (progressByCourse.get(String(c._id)) || 0) /
                    Math.max(
                      1,
                      c.content.modules.reduce(
                        (n, m) => n + m.lessons.length,
                        0,
                      ),
                    ),
                ) * 100,
              )
            : undefined,
      })),
      page,
      hasMore,
    });
  });
  router.post("/generate", csrf, async (req: AuthRequest, res) => {
    const parsed = generationInput.safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({
        error: "Invalid course details",
        details: parsed.error.flatten().fieldErrors,
      });
    const key = req.get("idempotency-key");
    if (!key || !/^[a-zA-Z0-9_-]{16,100}$/.test(key))
      return res
        .status(400)
        .json({ error: "A valid idempotency key is required" });
    if (!config.GEMINI_API_KEY || !config.GEMINI_MODEL)
      return res
        .status(503)
        .json({ error: "Course generation is not configured" });
    const requestHash = hash(JSON.stringify(parsed.data));
    try {
      const job = await enqueueGeneration(
        req.auth!.userId,
        key,
        requestHash,
        parsed.data,
        config.DAILY_GENERATION_LIMIT,
      );
      return res.status(202).json({ id: job.id, status: "generating" });
    } catch (e) {
      if (e instanceof Error && e.message === "QUOTA_EXCEEDED")
        return res
          .status(429)
          .json({ error: "Daily generation limit reached" });
      if ((e as { code?: number }).code !== 11000) throw e;
      const existing = await Course.findOne({
        userId: req.auth!.userId,
        idempotencyKey: key,
      }).lean();
      if (!existing)
        return res
          .status(409)
          .json({ error: "An identical course is already being generated" });
      if (existing.requestHash !== requestHash)
        return res.status(409).json({
          error: "Idempotency key already used for a different request",
        });
      return res
        .status(existing.generationStatus === "generating" ? 202 : 200)
        .json({ id: String(existing._id), status: existing.generationStatus });
    }
  });

  router.use("/:id", async (req: AuthRequest, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id))
      return res.status(404).json({ error: "Course not found" });
    const course = await Course.findOne({
      _id: req.params.id,
      userId: req.auth!.userId,
    }).lean();
    if (!course) return res.status(404).json({ error: "Course not found" });
    res.locals.course = course;
    next();
  });
  router.get("/:id", async (req: AuthRequest, res) => {
    const course = res.locals.course;
    if (course.generationStatus !== "completed") {
      const job = await GenerationJob.findOne({
        courseId: course._id,
        userId: req.auth!.userId,
      })
        .select("state attempts")
        .lean();
      const request = generationInput.safeParse(course.request);
      return res.json({
        id: String(course._id),
        status: course.generationStatus,
        error: course.failureCode,
        job: job ? { state: job.state, attempts: job.attempts } : null,
        request: request.success ? request.data : null,
      });
    }
    const content = courseOutput.parse(course.content);
    const progress = await Progress.findOne({
      userId: req.auth!.userId,
      courseId: course._id,
    }).lean();
    return res.json({
      id: String(course._id),
      status: "completed",
      topic: course.topic,
      content: safeContent(content),
      progress: progressView(content, progress?.completedLessons || []),
    });
  });
  router.get("/:id/attempts", async (req: AuthRequest, res) => {
    const attempts = await QuizAttempt.find({
      userId: req.auth!.userId,
      courseId: req.params.id,
    })
      .sort({ submittedAt: -1 })
      .limit(20)
      .select("moduleIndex score submittedAt")
      .lean();
    return res.json({
      attempts: attempts.map((a) => ({
        id: String(a._id),
        moduleIndex: a.moduleIndex,
        score: a.score,
        submittedAt: a.submittedAt,
      })),
    });
  });
  router.patch("/:id", csrf, async (req: AuthRequest, res) => {
    const parsed = z
      .object({
        title: z.string().trim().min(1).max(300),
        description: z.string().trim().min(1).max(2000),
      })
      .strict()
      .safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ error: "Invalid course details" });
    if (res.locals.course.generationStatus !== "completed")
      return res.status(409).json({ error: "Course not ready" });
    const updated = await Course.updateOne(
      {
        _id: req.params.id,
        userId: req.auth!.userId,
        generationStatus: "completed",
      },
      {
        $set: {
          "content.title": parsed.data.title,
          "content.description": parsed.data.description,
        },
      },
      { runValidators: true },
    );
    if (!updated.matchedCount)
      return res.status(404).json({ error: "Course not found" });
    return res.json({ ok: true });
  });
  router.delete("/:id", csrf, async (req: AuthRequest, res) => {
    if (res.locals.course.generationStatus === "generating")
      return res
        .status(409)
        .json({ error: "Course generation is still in progress" });
    const deleted = await transaction(async (session) => {
      const result = await Course.deleteOne(
        {
          _id: req.params.id,
          userId: req.auth!.userId,
          generationStatus: { $ne: "generating" },
        },
        { session },
      );
      if (!result.deletedCount) return false;
      await Progress.deleteMany(
        { courseId: req.params.id, userId: req.auth!.userId },
        { session },
      );
      await GenerationJob.deleteMany(
        { courseId: req.params.id, userId: req.auth!.userId },
        { session },
      );
      await QuizAttempt.deleteMany(
        { courseId: req.params.id, userId: req.auth!.userId },
        { session },
      );
      return true;
    });
    if (!deleted) return res.status(404).json({ error: "Course not found" });
    return res.json({ ok: true });
  });
  router.post(
    "/:id/lessons/:module/:lesson/complete",
    csrf,
    async (req: AuthRequest, res) => {
      const course = res.locals.course;
      if (course.generationStatus !== "completed")
        return res.status(409).json({ error: "Course not ready" });
      const content = courseOutput.parse(course.content);
      if (
        !/^\d+$/.test(String(req.params.module)) ||
        !/^\d+$/.test(String(req.params.lesson))
      )
        return res.status(404).json({ error: "Lesson not found" });
      const mi = Number(req.params.module),
        li = Number(req.params.lesson);
      if (!content.modules[mi]?.lessons[li])
        return res.status(404).json({ error: "Lesson not found" });
      const progress = await transaction(async (session) => {
        const locked = await Course.updateOne(
          {
            _id: course._id,
            userId: req.auth!.userId,
            generationStatus: "completed",
          },
          { $inc: { activityVersion: 1 } },
          { session },
        );
        if (!locked.matchedCount) return null;
        return Progress.findOneAndUpdate(
          { userId: req.auth!.userId, courseId: course._id },
          {
            $addToSet: { completedLessons: `${mi}:${li}` },
            $set: { lastAccessedAt: new Date() },
          },
          { upsert: true, new: true, session },
        );
      });
      if (!progress) return res.status(404).json({ error: "Course not found" });
      return res.json(progressView(content, progress.completedLessons));
    },
  );
  router.post(
    "/:id/modules/:module/quiz",
    csrf,
    async (req: AuthRequest, res) => {
      const course = res.locals.course;
      if (course.generationStatus !== "completed")
        return res.status(409).json({ error: "Course not ready" });
      const content = courseOutput.parse(course.content);
      if (!/^\d+$/.test(String(req.params.module)))
        return res.status(404).json({ error: "Module not found" });
      const mi = Number(req.params.module);
      const module = content.modules[mi];
      if (!module) return res.status(404).json({ error: "Module not found" });
      const parsed = z
        .object({ answers: z.array(z.string().max(300)).max(10) })
        .strict()
        .safeParse(req.body);
      if (
        !parsed.success ||
        parsed.data.answers.length !== module.quiz.questions.length ||
        parsed.data.answers.some(
          (a, i) => !module.quiz.questions[i].options.includes(a),
        )
      )
        return res.status(400).json({
          error: "Please answer every question using the provided options",
        });
      const results = module.quiz.questions.map((q, i) => ({
        correct: parsed.data.answers[i] === q.correctAnswer,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
      }));
      const score = Math.round(
        (results.filter((r) => r.correct).length / results.length) * 100,
      );
      const saved = await transaction(async (session) => {
        const locked = await Course.updateOne(
          {
            _id: course._id,
            userId: req.auth!.userId,
            generationStatus: "completed",
          },
          { $inc: { activityVersion: 1 } },
          { session },
        );
        if (!locked.matchedCount) return false;
        await QuizAttempt.create(
          [
            {
              userId: req.auth!.userId,
              courseId: course._id,
              moduleIndex: mi,
              answers: parsed.data.answers,
              score,
            },
          ],
          { session },
        );
        return true;
      });
      if (!saved) return res.status(404).json({ error: "Course not found" });
      return res.json({ score, results });
    },
  );
  return router;
}
