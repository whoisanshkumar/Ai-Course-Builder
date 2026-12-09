import mongoose from "mongoose";
import { loadEnv } from "./config/env.js";
import {
  User,
  Session,
  Course,
  Progress,
  QuizAttempt,
  Quota,
} from "./models/index.js";
import { createApp } from "./app.js";
const config = loadEnv();
try {
  await mongoose.connect(config.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
  });
  await Promise.all(
    [User, Session, Course, Progress, QuizAttempt, Quota].map((model) =>
      model.init(),
    ),
  );
  const server = createApp(config).listen(config.PORT, "0.0.0.0", () =>
    console.log(`API listening on port ${config.PORT}`),
  );
  const shutdown = () => {
    server.close(() => {
      void mongoose.disconnect().then(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
} catch {
  console.error("Unable to start API or connect to database");
  process.exit(1);
}
