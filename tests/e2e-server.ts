// Explicitly test-only harness: real API and replica-set persistence, with
// deterministic substitutes for the external Gemini and SMTP providers.
import express from "express";
import mongoose from "mongoose";
import path from "node:path";
import { loadEnv } from "../server/src/config/env.js";
import { createApp } from "../server/src/app.js";
import { startGenerationWorker } from "../server/src/services/generation.js";
import {
  User,
  Session,
  Course,
  Progress,
  QuizAttempt,
  Quota,
  GenerationJob,
  RateCounter,
} from "../server/src/models/index.js";
import { content } from "./fixtures.js";
if (process.env.E2E_TEST_HARNESS !== "1" || process.env.NODE_ENV !== "test")
  throw new Error("Test harness requires explicit test configuration");
const config = loadEnv();
const dbName = new URL(config.MONGODB_URI).pathname.slice(1);
if (!dbName.endsWith("_test"))
  throw new Error(
    "Test harness requires a disposable database ending in _test",
  );
await mongoose.connect(config.MONGODB_URI);
await mongoose.connection.dropDatabase();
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
  ].map((m) => m.createIndexes()),
);
const mail = new Map<string, string>();
const wrapper = express();
wrapper.get("/__test/token/:email", (req, res) => {
  const token = mail.get(`verify:${req.params.email}`);
  return token
    ? res.json({ token })
    : res.status(404).json({ error: "No test email" });
});
wrapper.get("/__test/token/:kind/:email", (req, res) => {
  const token = mail.get(`${req.params.kind}:${req.params.email}`);
  return token
    ? res.json({ token })
    : res.status(404).json({ error: "No test email" });
});
wrapper.use(
  createApp(config, {
    sendMail: async (_config, to, kind, token) => {
      mail.set(`${kind}:${to}`, token);
      return true;
    },
  }),
);
wrapper.use(express.static(path.resolve("dist")));
wrapper.get("/{*path}", (_req, res) =>
  res.sendFile(path.resolve("dist/index.html")),
);
const testContent = structuredClone(content);
testContent.modules[0].lessons.push({
  ...testContent.modules[0].lessons[0],
  title: "Practice types",
});
const stop = startGenerationWorker(config, async () => testContent);
const server = wrapper.listen(config.PORT, "127.0.0.1", () =>
  console.log("Test harness ready"),
);
process.on("SIGTERM", () =>
  server.close(() => {
    void stop()
      .then(() => mongoose.disconnect())
      .then(() => process.exit(0));
  }),
);
