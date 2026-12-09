import mongoose from "mongoose";
import { loadEnv } from "./config/env.js";
import {
  User,
  Session,
  Course,
  Progress,
  QuizAttempt,
  Quota,
  GenerationJob,
  RateCounter,
} from "./models/index.js";
import { startGenerationWorker } from "./services/generation.js";
import { log } from "./utils/log.js";
import { createApp } from "./app.js";
try {
  const config = loadEnv();
  await mongoose.connect(config.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
  });
  const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== "isdbgrid")
    throw new Error(
      "MongoDB replica set or sharded cluster required for transactions",
    );
  await Promise.all(
    [
      User,
      Session,
      Course,
      Progress,
      QuizAttempt,
      Quota,
      GenerationJob,
      RateCounter,
    ].map((model) => model.init()),
  );
  // One-time migration for abandoned in-process generations from older releases.
  // Deployments must drain the old version before bringing up the new worker.
  const legacy = await Course.aggregate([
    { $match: { generationStatus: "generating" } },
    {
      $lookup: {
        from: GenerationJob.collection.name,
        localField: "_id",
        foreignField: "courseId",
        as: "jobs",
      },
    },
    { $match: { "jobs.0": { $exists: false } } },
    { $project: { _id: 1 } },
  ]);
  if (legacy.length)
    await Course.updateMany(
      {
        _id: { $in: legacy.map((c) => c._id) },
        generationStatus: "generating",
      },
      {
        $set: {
          generationStatus: "failed",
          failureCode: "GENERATION_INTERRUPTED",
        },
      },
    );
  const stopWorker = startGenerationWorker(config);
  const server = createApp(config).listen(config.PORT, "0.0.0.0", () =>
    log("info", "api_listening"),
  );
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const workerStopped = stopWorker();
    server.close(() => {
      void workerStopped
        .then(() => mongoose.disconnect())
        .then(() => process.exit(0))
        .catch(() => {
          log("error", "shutdown_failed");
          process.exit(1);
        });
    });
    setTimeout(() => process.exit(1), 200000).unref();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
} catch {
  log("error", "startup_failed");
  process.exit(1);
}
