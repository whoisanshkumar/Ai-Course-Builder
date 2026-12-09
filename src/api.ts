export type User = { id: string; name: string; email: string };
export type Question = { question: string; options: string[] };
export type Lesson = {
  title: string;
  content: string;
  keyTakeaways: string[];
  examples: string[];
};
export type CourseContent = {
  title: string;
  description: string;
  difficulty: string;
  modules: {
    title: string;
    description: string;
    lessons: Lesson[];
    quiz: { questions: Question[] };
  }[];
};
export type GenerationRequest = {
  topic: string;
  title: string;
  description: string;
  targetAudience: string;
  difficulty: "Beginner" | "Intermediate" | "Advanced";
  learningObjectives: string;
  duration: string;
  moduleCount: number;
  language: string;
};
export type Course = {
  id: string;
  status: "completed";
  topic: string;
  content: CourseContent;
  progress: {
    completedLessons: string[];
    completedModules: number;
    overallProgress: number;
  };
};
export type PendingCourse = {
  id: string;
  status: "generating" | "failed";
  error?: string;
  job: {
    state: "queued" | "running" | "completed" | "failed";
    attempts: number;
  } | null;
  request: GenerationRequest | null;
};
export type CourseDetails = Course | PendingCourse;
export type CourseSummary = {
  id: string;
  topic: string;
  status: string;
  title?: string;
  description?: string;
  difficulty?: string;
  createdAt: string;
  error?: string;
  overallProgress?: number;
};
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
let csrfToken = "";
export function setCsrf(value: string) {
  csrfToken = value;
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const sessionAtStart = csrfToken;
  const headers = new Headers(options.headers);
  if (options.method && !["GET", "HEAD"].includes(options.method)) {
    headers.set("Content-Type", "application/json");
    if (csrfToken) headers.set("X-CSRF-Token", csrfToken);
  }
  const response = await fetch(`/api${path}`, {
    ...options,
    headers,
    credentials: "same-origin",
  });
  const data = await response
    .json()
    .catch(() => ({ error: "Unexpected server response" }));
  if (!response.ok) {
    const publicAuth = [
      "/auth/login",
      "/auth/register",
      "/auth/verify-email",
      "/auth/resend-verification",
      "/auth/forgot-password",
      "/auth/reset-password",
    ];
    if (
      response.status === 401 &&
      sessionAtStart &&
      sessionAtStart === csrfToken &&
      !publicAuth.includes(path)
    ) {
      setCsrf("");
      window.dispatchEvent(new Event("session-expired"));
    }
    throw new ApiError(data.error || "Request failed", response.status);
  }
  return data as T;
}
