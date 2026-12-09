import { Router } from "express";
import { z } from "zod";
import mongoose from "mongoose";
import type { Config } from "../config/env.js";
import { Course, Progress, QuizAttempt, Quota } from "../models/index.js";
import {
  authenticate,
  csrf,
  hash,
  type AuthRequest,
} from "../middleware/security.js";
import { generateCourse } from "../services/ai.js";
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
  // Recover jobs abandoned by a crashed process after both bounded AI attempts could have finished.
  router.use(async (req: AuthRequest, _res, next) => {
    await Course.updateMany(
      {
        userId: req.auth!.userId,
        generationStatus: "generating",
        updatedAt: { $lt: new Date(Date.now() - 5 * 60_000) },
      },
      {
        $set: {
          generationStatus: "failed",
          failureCode: "GENERATION_INTERRUPTED",
        },
      },
    );
    next();
  });
  router.get("/", async (req: AuthRequest, res) => {
    const page = Math.max(
      1,
      Math.min(1000, Number.parseInt(String(req.query.page || "1"), 10) || 1),
    );
    const limit = 12;
    const items = await Course.find({ userId: req.auth!.userId })
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select(
        "topic generationStatus content.title content.description content.difficulty createdAt failureCode",
      )
      .lean();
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
      })),
      page,
      hasMore: items.length === limit,
    });
  });
  router.post("/generate", csrf, async (req: AuthRequest, res) => {
    const parsed = generationInput.safeParse(req.body);
    if (!parsed.success)
      return res
        .status(400)
        .json({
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
    let job;
    try {
      job = await Course.create({
        userId: req.auth!.userId,
        idempotencyKey: key,
        requestHash,
        topic: parsed.data.topic,
        learningObjectives: parsed.data.learningObjectives,
        generationStatus: "generating",
        request: parsed.data,
      });
    } catch (e) {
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
        return res
          .status(409)
          .json({
            error: "Idempotency key already used for a different request",
          });
      return res
        .status(existing.generationStatus === "generating" ? 202 : 200)
        .json({ id: String(existing._id), status: existing.generationStatus });
    }
    const day = new Date().toISOString().slice(0, 10);
    try {
      await Quota.updateOne(
        { userId: req.auth!.userId, day },
        { $setOnInsert: { count: 0 } },
        { upsert: true },
      );
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
    }
    const quota = await Quota.findOneAndUpdate(
      {
        userId: req.auth!.userId,
        day,
        count: { $lt: config.DAILY_GENERATION_LIMIT },
      },
      { $inc: { count: 1 } },
      { new: true },
    );
    if (!quota) {
      await Course.updateOne(
        { _id: job._id },
        { $set: { generationStatus: "failed", failureCode: "QUOTA_EXCEEDED" } },
      );
      return res.status(429).json({ error: "Daily generation limit reached" });
    }
    try {
      const content = await generateCourse(parsed.data, config);
      await Course.updateOne(
        { _id: job._id, userId: req.auth!.userId },
        { $set: { content, generationStatus: "completed" } },
        { runValidators: true },
      );
      return res.status(201).json({ id: job.id, status: "completed" });
    } catch {
      await Course.updateOne(
        { _id: job._id, userId: req.auth!.userId },
        {
          $set: {
            generationStatus: "failed",
            failureCode: "GENERATION_FAILED",
          },
        },
      );
      return res
        .status(502)
        .json({
          error: "Course generation failed. Please try again later.",
          id: job.id,
        });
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
    if (course.generationStatus !== "completed")
      return res.json({
        id: String(course._id),
        status: course.generationStatus,
        error: course.failureCode,
      });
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
    await Course.updateOne(
      { _id: req.params.id, userId: req.auth!.userId },
      {
        $set: {
          "content.title": parsed.data.title,
          "content.description": parsed.data.description,
        },
      },
    );
    return res.json({ ok: true });
  });
  router.delete("/:id", csrf, async (req: AuthRequest, res) => {
    if (res.locals.course.generationStatus === "generating")
      return res
        .status(409)
        .json({ error: "Course generation is still in progress" });
    await Course.deleteOne({ _id: req.params.id, userId: req.auth!.userId });
    await Promise.all([
      Progress.deleteMany({
        courseId: req.params.id,
        userId: req.auth!.userId,
      }),
      QuizAttempt.deleteMany({
        courseId: req.params.id,
        userId: req.auth!.userId,
      }),
    ]);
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
      const progress = await Progress.findOneAndUpdate(
        { userId: req.auth!.userId, courseId: course._id },
        {
          $addToSet: { completedLessons: `${mi}:${li}` },
          $set: { lastAccessedAt: new Date() },
        },
        { upsert: true, new: true },
      );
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
        return res
          .status(400)
          .json({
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
      await QuizAttempt.create({
        userId: req.auth!.userId,
        courseId: course._id,
        moduleIndex: mi,
        answers: parsed.data.answers,
        score,
      });
      return res.json({ score, results });
    },
  );
  return router;
}
