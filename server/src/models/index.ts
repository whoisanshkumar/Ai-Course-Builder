import mongoose from "mongoose";
const { Schema } = mongoose;
const userSchema = new Schema(
  {
    name: { type: String, required: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, index: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["user"], default: "user" },
    emailVerified: { type: Boolean, default: false },
    resetHash: { type: String, select: false },
    resetExpires: { type: Date, select: false },
    verificationHash: { type: String, select: false },
    verificationExpires: { type: Date, select: false },
    sessionVersion: { type: Number, default: 0, required: true },
  },
  { timestamps: true },
);
userSchema.index({ resetHash: 1 }, { sparse: true });
userSchema.index({ verificationHash: 1 }, { sparse: true });
const sessionSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    tokenHash: { type: String, required: true, unique: true },
    csrf: { type: String, required: true },
    credentialVersion: { type: Number, default: 0, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true },
);
const questionSchema = new Schema(
  {
    question: { type: String, required: true, maxlength: 300 },
    options: { type: [String], required: true },
    correctAnswer: { type: String, required: true },
    explanation: { type: String, required: true },
  },
  { _id: false },
);
const lessonSchema = new Schema(
  {
    title: { type: String, required: true, maxlength: 300 },
    content: { type: String, required: true, maxlength: 12000 },
    keyTakeaways: { type: [String], required: true },
    examples: { type: [String], required: true },
  },
  { _id: false },
);
const moduleSchema = new Schema(
  {
    title: { type: String, required: true, maxlength: 300 },
    description: { type: String, required: true, maxlength: 2000 },
    lessons: { type: [lessonSchema], required: true },
    quiz: { questions: { type: [questionSchema], required: true } },
  },
  { _id: false },
);
const contentSchema = new Schema(
  {
    title: { type: String, required: true, maxlength: 300 },
    description: { type: String, required: true, maxlength: 2000 },
    difficulty: {
      type: String,
      enum: ["Beginner", "Intermediate", "Advanced"],
      required: true,
    },
    modules: { type: [moduleSchema], required: true },
  },
  { _id: false },
);
const courseSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    idempotencyKey: { type: String, required: true },
    requestHash: { type: String, required: true },
    topic: { type: String, required: true },
    learningObjectives: { type: String, required: true },
    generationStatus: {
      type: String,
      enum: ["generating", "completed", "failed"],
      required: true,
    },
    failureCode: String,
    activityVersion: { type: Number, default: 0 },
    content: { type: contentSchema },
    request: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);
courseSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
courseSchema.index(
  { userId: 1, requestHash: 1 },
  { unique: true, partialFilterExpression: { generationStatus: "generating" } },
);
courseSchema.index({ userId: 1, createdAt: -1, _id: -1 });
const progressSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    courseId: { type: Schema.Types.ObjectId, ref: "Course", required: true },
    completedLessons: { type: [String], default: [] },
    lastAccessedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
progressSchema.index({ userId: 1, courseId: 1 }, { unique: true });
const attemptSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    courseId: { type: Schema.Types.ObjectId, ref: "Course", required: true },
    moduleIndex: { type: Number, required: true },
    answers: { type: [String], required: true },
    score: { type: Number, required: true },
    submittedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
attemptSchema.index({ userId: 1, courseId: 1, submittedAt: -1 });
const quotaSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true },
    day: { type: String, required: true },
    count: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);
quotaSchema.index({ userId: 1, day: 1 }, { unique: true });
const generationJobSchema = new Schema(
  {
    courseId: {
      type: Schema.Types.ObjectId,
      ref: "Course",
      required: true,
      unique: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    state: {
      type: String,
      enum: ["queued", "running", "completed", "failed"],
      required: true,
      default: "queued",
    },
    attempts: { type: Number, required: true, default: 0 },
    availableAt: { type: Date, required: true, default: Date.now },
    leaseUntil: Date,
    leaseToken: { type: String, select: false },
    failureCode: String,
  },
  { timestamps: true },
);
generationJobSchema.index({ state: 1, availableAt: 1, createdAt: 1 });
generationJobSchema.index({ state: 1, leaseUntil: 1 });
const rateCounterSchema = new Schema({
  key: { type: String, required: true, unique: true },
  hits: { type: Number, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
});
export const GenerationJob = mongoose.model(
  "GenerationJob",
  generationJobSchema,
);
export const RateCounter = mongoose.model("RateCounter", rateCounterSchema);
export const User = mongoose.model("User", userSchema);
export const Session = mongoose.model("Session", sessionSchema);
export const Course = mongoose.model("Course", courseSchema);
export const Progress = mongoose.model("Progress", progressSchema);
export const QuizAttempt = mongoose.model("QuizAttempt", attemptSchema);
export const Quota = mongoose.model("Quota", quotaSchema);
