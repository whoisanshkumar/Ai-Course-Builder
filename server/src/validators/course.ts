import { z } from "zod";
const short = z.string().trim().min(1).max(300);
export const generationInput = z
  .object({
    topic: short,
    title: short,
    description: z.string().trim().max(1000),
    targetAudience: short,
    difficulty: z.enum(["Beginner", "Intermediate", "Advanced"]),
    learningObjectives: z.string().trim().min(1).max(1000),
    duration: short,
    moduleCount: z.number().int().min(1).max(5),
    language: short,
  })
  .strict();
export type GenerationInput = z.infer<typeof generationInput>;
const question = z
  .object({
    question: short,
    options: z.array(short).min(2).max(6),
    correctAnswer: short,
    explanation: z.string().trim().min(1).max(2000),
  })
  .strict()
  .refine(
    (q) =>
      new Set(q.options).size === q.options.length &&
      q.options.includes(q.correctAnswer),
    "Answer must be one of distinct options",
  );
export const courseOutput = z
  .object({
    title: short,
    description: z.string().trim().min(1).max(2000),
    difficulty: z.enum(["Beginner", "Intermediate", "Advanced"]),
    modules: z
      .array(
        z
          .object({
            title: short,
            description: z.string().trim().min(1).max(2000),
            lessons: z
              .array(
                z
                  .object({
                    title: short,
                    content: z.string().trim().min(50).max(12000),
                    keyTakeaways: z.array(short).min(1).max(10),
                    examples: z
                      .array(z.string().trim().min(1).max(2000))
                      .min(1)
                      .max(5),
                  })
                  .strict(),
              )
              .min(1)
              .max(8),
            quiz: z
              .object({ questions: z.array(question).min(1).max(10) })
              .strict(),
          })
          .strict(),
      )
      .min(1)
      .max(5),
  })
  .strict();
export type CourseContent = z.infer<typeof courseOutput>;
