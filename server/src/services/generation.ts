import { Course, GenerationJob, Quota } from "../models/index.js";
import { randomToken } from "../middleware/security.js";
import { transaction } from "./transactions.js";
import { generateCourse } from "./ai.js";
import { generationInput } from "../validators/course.js";
import type { Config } from "../config/env.js";
import { log } from "../utils/log.js";
const LEASE_MS = 4 * 60_000;
const MAX_ATTEMPTS = 3;

// A worker owns a job only while its random fencing token and lease match.
// Content and terminal job status are committed atomically.
export async function processOneGeneration(
  config: Config,
  generate = generateCourse,
): Promise<boolean> {
  const now = new Date();
  const expired = await GenerationJob.findOne({
    state: "running",
    leaseUntil: { $lt: now },
    attempts: { $gte: MAX_ATTEMPTS },
  })
    .select("+leaseToken")
    .lean();
  if (expired) {
    await transaction(async (session) => {
      const result = await GenerationJob.updateOne(
        {
          _id: expired._id,
          state: "running",
          leaseToken: expired.leaseToken,
          leaseUntil: { $lt: now },
        },
        {
          $set: { state: "failed", failureCode: "GENERATION_INTERRUPTED" },
          $unset: { leaseToken: 1, leaseUntil: 1 },
        },
        { session },
      );
      if (result.modifiedCount)
        await Course.updateOne(
          {
            _id: expired.courseId,
            userId: expired.userId,
            generationStatus: "generating",
          },
          {
            $set: {
              generationStatus: "failed",
              failureCode: "GENERATION_INTERRUPTED",
            },
          },
          { session },
        );
    });
    return true;
  }
  const token = randomToken();
  const job = await GenerationJob.findOneAndUpdate(
    {
      attempts: { $lt: MAX_ATTEMPTS },
      $or: [
        { state: "queued", availableAt: { $lte: now } },
        { state: "running", leaseUntil: { $lt: now } },
      ],
    },
    {
      $set: {
        state: "running",
        leaseToken: token,
        leaseUntil: new Date(now.getTime() + LEASE_MS),
      },
      $inc: { attempts: 1 },
    },
    { sort: { createdAt: 1 }, new: true },
  )
    .select("+leaseToken")
    .lean();
  if (!job) return false;
  try {
    const course = await Course.findOne({
      _id: job.courseId,
      userId: job.userId,
      generationStatus: "generating",
    }).lean();
    if (!course) throw new Error("COURSE_UNAVAILABLE");
    const input = generationInput.parse(course.request);
    const content = await generate(input, config);
    await transaction(async (session) => {
      const completed = await GenerationJob.updateOne(
        {
          _id: job._id,
          state: "running",
          leaseToken: token,
          leaseUntil: { $gt: new Date() },
        },
        {
          $set: { state: "completed" },
          $unset: { leaseToken: 1, leaseUntil: 1 },
        },
        { session },
      );
      if (!completed.modifiedCount) return; // The lease was lost; never write stale results.
      const result = await Course.updateOne(
        {
          _id: job.courseId,
          userId: job.userId,
          generationStatus: "generating",
        },
        { $set: { content, generationStatus: "completed" } },
        { session, runValidators: true },
      );
      if (!result.modifiedCount) throw new Error("COURSE_UNAVAILABLE");
    });
  } catch {
    log("warn", "generation_attempt_failed");
    const terminal = job.attempts >= MAX_ATTEMPTS;
    await transaction(async (session) => {
      const update = terminal
        ? {
            $set: { state: "failed", failureCode: "GENERATION_FAILED" },
            $unset: { leaseToken: 1, leaseUntil: 1 },
          }
        : {
            $set: {
              state: "queued",
              availableAt: new Date(
                Date.now() + Math.min(job.attempts * 10_000, 30_000),
              ),
            },
            $unset: { leaseToken: 1, leaseUntil: 1 },
          };
      const result = await GenerationJob.updateOne(
        {
          _id: job._id,
          state: "running",
          leaseToken: token,
          leaseUntil: { $gt: new Date() },
        },
        update,
        { session },
      );
      if (terminal && result.modifiedCount)
        await Course.updateOne(
          {
            _id: job.courseId,
            userId: job.userId,
            generationStatus: "generating",
          },
          {
            $set: {
              generationStatus: "failed",
              failureCode: "GENERATION_FAILED",
            },
          },
          { session },
        );
    });
  }
  return true;
}
export function startGenerationWorker(
  config: Config,
  generate = generateCourse,
) {
  let stopping = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: Promise<void> | undefined;
  const tick = () => {
    if (stopping) return;
    pending = (async () => {
      try {
        const found = await processOneGeneration(config, generate);
        if (!stopping) timer = setTimeout(tick, found ? 0 : 2000);
      } catch {
        log("error", "generation_worker_error");
        if (!stopping) timer = setTimeout(tick, 5000);
      }
    })();
  };
  tick();
  return async () => {
    stopping = true;
    if (timer) clearTimeout(timer);
    await pending;
  };
}

export async function enqueueGeneration(
  userId: string,
  key: string,
  requestHash: string,
  input: ReturnType<typeof generationInput.parse>,
  dailyLimit: number,
) {
  for (let retry = 0; retry < 3; retry++) {
    try {
      return await transaction(async (session) => {
        const [course] = await Course.create(
          [
            {
              userId,
              idempotencyKey: key,
              requestHash,
              topic: input.topic,
              learningObjectives: input.learningObjectives,
              generationStatus: "generating",
              request: input,
            },
          ],
          { session },
        );
        const day = new Date().toISOString().slice(0, 10);
        await Quota.updateOne(
          { userId, day },
          { $setOnInsert: { count: 0 } },
          { upsert: true, session },
        );
        const quota = await Quota.findOneAndUpdate(
          { userId, day, count: { $lt: dailyLimit } },
          { $inc: { count: 1 } },
          { new: true, session },
        );
        if (!quota) throw new Error("QUOTA_EXCEEDED");
        await GenerationJob.create(
          [{ userId, courseId: course._id, state: "queued" }],
          { session },
        );
        return course;
      });
    } catch (e) {
      // The quota row can be concurrently created by another transaction.
      const error = e as { code?: number; keyPattern?: Record<string, number> };
      if (error.code === 11000 && error.keyPattern?.day && retry < 2) continue;
      throw e;
    }
  }
  throw new Error("ENQUEUE_FAILED");
}
