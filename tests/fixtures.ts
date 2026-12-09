export const input = {
  topic: "TypeScript",
  title: "Learn TypeScript",
  description: "A course",
  targetAudience: "New developers",
  difficulty: "Beginner" as const,
  learningObjectives: "Understand types",
  duration: "2 weeks",
  moduleCount: 1,
  language: "English",
};
export const content = {
  title: "Learn TypeScript",
  description: "A course about TypeScript.",
  difficulty: "Beginner" as const,
  modules: [
    {
      title: "Getting started",
      description: "The basics.",
      lessons: [
        {
          title: "Types",
          content:
            "TypeScript adds a type system to JavaScript and helps developers catch mistakes before running code.",
          keyTakeaways: ["Types describe values"],
          examples: ["const count: number = 1"],
        },
      ],
      quiz: {
        questions: [
          {
            question: "What does TypeScript add?",
            options: ["Types", "Nothing"],
            correctAnswer: "Types",
            explanation: "TypeScript adds types to JavaScript.",
          },
        ],
      },
    },
  ],
};
