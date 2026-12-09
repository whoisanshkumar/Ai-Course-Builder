import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useParams,
} from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  api,
  ApiError,
  setCsrf,
  type User,
  type Course,
  type CourseSummary,
} from "./api";

type Session = { user: User; csrfToken: string };
const generation = z.object({
  topic: z.string().trim().min(1, "Enter a topic").max(300),
  title: z.string().trim().min(1, "Enter a course title").max(300),
  description: z.string().max(1000),
  targetAudience: z.string().trim().min(1, "Enter a target audience").max(300),
  difficulty: z.enum(["Beginner", "Intermediate", "Advanced"]),
  learningObjectives: z
    .string()
    .trim()
    .min(1, "Enter your learning objectives")
    .max(1000),
  duration: z.string().trim().min(1, "Enter a duration").max(300),
  moduleCount: z.number().min(1).max(5),
  language: z.string().trim().min(1, "Enter a language").max(300),
});
type Generation = z.infer<typeof generation>;
function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    spark: (
      <>
        <path d="m12 3 1.8 5.8L20 11l-6.2 2.2L12 19l-1.8-5.8L4 11l6.2-2.2L12 3Z" />
        <path d="m19 16 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z" />
      </>
    ),
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </>
    ),
    book: (
      <>
        <path d="M4 5.5C7 4.3 9.5 4.6 12 6v14c-2.5-1.4-5-1.7-8-.5zM20 5.5c-3-1.2-5.5-.9-8 .5v14c2.5-1.4 5-1.7 8-.5z" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="3" />
        <path d="M5 20a7 7 0 0 1 14 0" />
      </>
    ),
    arrow: (
      <>
        <path d="M5 12h14M14 7l5 5-5 5" />
      </>
    ),
    plus: <path d="M12 5v14M5 12h14" />,
    check: <path d="m5 12 4 4L19 6" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    logout: (
      <>
        <path d="M10 4H5v16h5M14 8l4 4-4 4M8 12h10" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
function Brand() {
  return (
    <Link className="brand" to="/">
      <span className="brand-mark">
        <Icon name="spark" size={19} />
      </span>
      <span>
        course<span className="brand-light">craft</span>
        <small>AI LEARNING STUDIO</small>
      </span>
    </Link>
  );
}
function ErrorText({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="error">
      {error instanceof Error ? error.message : String(error)}
    </p>
  ) : null;
}
function Layout({
  user,
  onLogout,
  children,
}: {
  user: User;
  onLogout: () => void;
  children: ReactNode;
}) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand />
        <div className="side-label">WORKSPACE</div>
        <nav className="side-nav">
          <Link to="/dashboard">
            <Icon name="grid" /> Dashboard
          </Link>
          <Link to="/dashboard">
            <Icon name="book" /> My courses
          </Link>
          <Link to="/profile">
            <Icon name="user" /> Profile & settings
          </Link>
        </nav>
        <div className="side-tip">
          <span className="tip-icon">
            <Icon name="spark" />
          </span>
          <strong>
            A little curiosity
            <br />
            goes a long way.
          </strong>
          <p>Turn what you want to learn into a path forward.</p>
          <Link to="/create">
            Create a course <Icon name="arrow" size={16} />
          </Link>
        </div>
        <div className="side-user">
          <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
          <span>
            <strong>{user.name}</strong>
            <small>{user.email}</small>
          </span>
          <button onClick={onLogout} title="Log out" aria-label="Log out">
            <Icon name="logout" size={18} />
          </button>
        </div>
      </aside>
      <main className="main">
        <header className="mobile-header">
          <Brand />
          <nav>
            <Link to="/dashboard">Courses</Link>
            <Link to="/profile">Profile</Link>
            <button onClick={onLogout}>Log out</button>
          </nav>
        </header>
        {children}
      </main>
    </div>
  );
}
function Landing({ user }: { user: User | null }) {
  return (
    <div className="landing">
      <header className="landing-nav">
        <Brand />
        <div>
          <Link className="text-link" to={user ? "/dashboard" : "/login"}>
            {user ? "Dashboard" : "Log in"}
          </Link>
          <Link className="button small" to={user ? "/create" : "/register"}>
            Get started <Icon name="arrow" size={16} />
          </Link>
        </div>
      </header>
      <div className="landing-hero">
        <span className="eyebrow">
          <span className="eyebrow-dot" /> A NEW WAY TO LEARN
        </span>
        <h1>
          Follow your curiosity.
          <br />
          <em>We’ll map the way.</em>
        </h1>
        <p>
          Turn any topic into a structured learning experience, built around
          your goals. One idea is all it takes to get started.
        </p>
        <div className="hero-actions">
          <Link className="button" to={user ? "/create" : "/register"}>
            Start learning <Icon name="arrow" size={18} />
          </Link>
          <a className="button secondary" href="#how">
            See how it works
          </a>
        </div>
        <div className="hero-note">
          <span className="note-stars">✦ ✦ ✦</span> Made for curious minds, at
          every level.
        </div>
      </div>
      <section className="landing-bottom" id="how">
        <div className="section-kicker">THE LEARNING STUDIO</div>
        <div className="landing-bottom-head">
          <h2>From “what if” to “I know how.”</h2>
          <p>A little structure can take your curiosity a long way.</p>
        </div>
        <div className="steps">
          <article>
            <span>01 / DISCOVER</span>
            <Icon name="spark" />
            <h3>Start with a topic</h3>
            <p>Tell us what you want to learn and where you want to go.</p>
          </article>
          <article>
            <span>02 / CREATE</span>
            <Icon name="book" />
            <h3>Get your learning path</h3>
            <p>Build a course with focused modules, lessons, and quizzes.</p>
          </article>
          <article>
            <span>03 / GROW</span>
            <Icon name="check" />
            <h3>Learn at your pace</h3>
            <p>Pick up where you left off and track your progress as you go.</p>
          </article>
        </div>
      </section>
      <footer>© Coursecraft · Made for the joy of learning.</footer>
    </div>
  );
}
function Auth({
  mode,
  onSession,
}: {
  mode: "login" | "register";
  onSession: (s: Session) => void;
}) {
  const nav = useNavigate();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const f = new FormData(e.currentTarget);
    try {
      const s = await api<Session & { message?: string }>(`/auth/${mode}`, {
        method: "POST",
        body: JSON.stringify({
          ...(mode === "register" ? { name: f.get("name") } : {}),
          email: f.get("email"),
          password: f.get("password"),
        }),
      });
      if (mode === "register")
        setMessage(
          s.message || "Check your email for verification instructions.",
        );
      else {
        onSession(s);
        nav("/dashboard");
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <header>
        <Brand />
        <Link className="text-link" to="/">
          ← Back to home
        </Link>
      </header>
      <div className="auth-card">
        <span className="eyebrow">YOUR LEARNING JOURNEY</span>
        <h1>{mode === "login" ? "Welcome back." : "Let’s get curious."}</h1>
        <p>
          {mode === "login"
            ? "Pick up right where you left off."
            : "Create your account and start learning something new."}
        </p>
        {message ? (
          <p role="status">{message}</p>
        ) : (
          <form onSubmit={submit} className="form-stack">
            {mode === "register" && (
              <label>
                Full name
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={100}
                  placeholder="Your name"
                />
              </label>
            )}
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder="you@example.com"
              />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                required
                minLength={mode === "register" ? 12 : 1}
                maxLength={72}
                placeholder={
                  mode === "register"
                    ? "At least 12 characters"
                    : "Enter your password"
                }
              />
            </label>
            <ErrorText error={error} />
            <button className="button full" disabled={busy}>
              {busy
                ? "Please wait…"
                : mode === "login"
                  ? "Log in"
                  : "Create account"}{" "}
              <Icon name="arrow" size={17} />
            </button>
          </form>
        )}
        {mode === "login" && (
          <Link className="sub-link" to="/forgot-password">
            Forgot password?
          </Link>
        )}
        <Link className="sub-link" to="/resend-verification">
          Resend verification email
        </Link>
        <div className="auth-switch">
          {mode === "login" ? "New around here? " : "Already have an account? "}
          <Link to={mode === "login" ? "/register" : "/login"}>
            {mode === "login" ? "Create an account" : "Log in"}
          </Link>
        </div>
      </div>
    </div>
  );
}
function Dashboard({ user }: { user: User }) {
  const [page, setPage] = useState(1);
  const stats = useQuery({
    queryKey: ["dashboard"],
    queryFn: () =>
      api<{ courses: number; completedLessons: number; attempts: number }>(
        "/dashboard",
      ),
  });
  const { data, isLoading, error } = useQuery({
    queryKey: ["courses", page],
    queryFn: () =>
      api<{ items: CourseSummary[]; hasMore: boolean }>(
        `/courses?page=${page}`,
      ),
  });
  return (
    <div className="content">
      <div className="topline">
        <div>
          <div className="breadcrumbs">
            WORKSPACE <span>/</span> DASHBOARD
          </div>
          <h1>
            Good to see you, {user.name.split(" ")[0]}{" "}
            <span className="wave">✳</span>
          </h1>
          <p>Ready to learn something new today?</p>
        </div>
        <Link className="button" to="/create">
          <Icon name="plus" size={18} /> Create course
        </Link>
      </div>
      <div className="welcome-banner">
        <div className="banner-copy">
          <span className="banner-label">
            <Icon name="spark" size={15} /> YOUR NEXT CHAPTER
          </span>
          <h2>
            Big ideas start
            <br />
            <em>with a little curiosity.</em>
          </h2>
          <p>
            Whatever you’re curious about, there’s a path to get you there.
            Let’s build yours.
          </p>
          <Link to="/create" className="button light">
            Create a new course <Icon name="arrow" size={17} />
          </Link>
        </div>
        <div className="banner-art" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="art-star">✳</div>
          <div className="art-card art-card-one">
            ✦<br />
            <span>STAY CURIOUS</span>
          </div>
          <div className="art-card art-card-two">
            <Icon name="book" size={28} />
          </div>
        </div>
      </div>
      <div className="stats-row">
        <div>
          <strong>{stats.data?.courses ?? "—"}</strong>
          <span>Courses ready</span>
        </div>
        <div>
          <strong>{stats.data?.completedLessons ?? "—"}</strong>
          <span>Lessons completed</span>
        </div>
        <div>
          <strong>{stats.data?.attempts ?? "—"}</strong>
          <span>Quizzes taken</span>
        </div>
      </div>
      {stats.error && <ErrorText error={stats.error} />}
      <div className="section-heading">
        <div>
          <div className="section-kicker">YOUR LEARNING SPACE</div>
          <h2>
            My courses <span>{data?.items.length ?? "—"}</span>
          </h2>
          <p>Everything you’re learning, all in one place.</p>
        </div>
        <Link className="sub-link" to="/create">
          + New course
        </Link>
      </div>
      {isLoading && (
        <div className="empty">
          <div className="skeleton" />
          Loading your courses…
        </div>
      )}
      <ErrorText error={error} />
      {data?.items.length === 0 && (
        <div className="empty">
          <div className="empty-icon">
            <Icon name="book" size={25} />
          </div>
          <h3>Your story starts here.</h3>
          <p>
            You haven’t created any courses yet. Pick a topic and we’ll help you
            make a plan.
          </p>
          <Link className="button secondary" to="/create">
            <Icon name="plus" size={17} /> Create your first course
          </Link>
        </div>
      )}
      <div className="course-grid">
        {data?.items.map((c, i) => (
          <Link className="course-card" to={`/courses/${c.id}`} key={c.id}>
            <div className={`course-cover cover-${i % 3}`}>
              <Icon name="spark" size={28} />
              <span>{c.difficulty || "YOUR COURSE"}</span>
            </div>
            <div className="course-card-body">
              <div className="card-meta">
                {c.status === "completed"
                  ? "READY TO LEARN"
                  : c.status.toUpperCase()}
              </div>
              <h3>{c.title || c.topic}</h3>
              <p>
                {c.description ||
                  (c.status === "failed"
                    ? "Generation failed. Please create a new course."
                    : "Your course is being prepared.")}
              </p>
              <div className="card-bottom">
                Open course <Icon name="arrow" size={16} />
              </div>
            </div>
          </Link>
        ))}
      </div>
      {data && (page > 1 || data.hasMore) && (
        <div className="pagination">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            ← Previous
          </button>
          <span>Page {page}</span>
          <button disabled={!data.hasMore} onClick={() => setPage(page + 1)}>
            Next →
          </button>
        </div>
      )}
    </div>
  );
}
function CreateCourse() {
  const nav = useNavigate();
  const pendingKey = useRef<{ payload: string; key: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Generation>({
    resolver: zodResolver(generation),
    defaultValues: {
      topic: "",
      title: "",
      description: "",
      targetAudience: "",
      difficulty: "Beginner",
      learningObjectives: "",
      duration: "",
      moduleCount: 3,
      language: "English",
    },
  });
  async function submit(data: Generation) {
    setBusy(true);
    setError("");
    try {
      const payload = JSON.stringify(data);
      if (!pendingKey.current || pendingKey.current.payload !== payload)
        pendingKey.current = { payload, key: crypto.randomUUID() };
      const response = await api<{ id: string; status: string }>(
        "/courses/generate",
        {
          method: "POST",
          headers: { "Idempotency-Key": pendingKey.current.key },
          body: payload,
        },
      );
      nav(`/courses/${response.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.status !== 409) pendingKey.current = null;
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="content narrow">
      <Link className="back-link" to="/dashboard">
        ← Back to dashboard
      </Link>
      <div className="page-title">
        <span className="section-kicker">LET’S BUILD SOMETHING</span>
        <h1>What are you curious about?</h1>
        <p>
          Tell us a little about your goals. We’ll turn them into a learning
          path made for you.
        </p>
      </div>
      <form onSubmit={handleSubmit(submit)} className="form-panel">
        <div className="panel-header">
          <span className="panel-icon">
            <Icon name="spark" />
          </span>
          <div>
            <h2>Course details</h2>
            <p>
              The more detail you share, the more tailored your course will be.
            </p>
          </div>
        </div>
        <div className="form-grid">
          <label>
            Topic <span>*</span>
            <input
              {...register("topic")}
              placeholder="e.g. Digital photography"
            />
            <small>{errors.topic?.message}</small>
          </label>
          <label>
            Course title <span>*</span>
            <input
              {...register("title")}
              placeholder="e.g. Photography fundamentals"
            />
            <small>{errors.title?.message}</small>
          </label>
          <label className="wide">
            Description <i>optional</i>
            <textarea
              {...register("description")}
              placeholder="What would you like this course to cover?"
              rows={3}
            />
          </label>
          <label>
            Target audience <span>*</span>
            <input
              {...register("targetAudience")}
              placeholder="e.g. Creative beginners"
            />
            <small>{errors.targetAudience?.message}</small>
          </label>
          <label>
            Skill level <span>*</span>
            <select {...register("difficulty")}>
              <option>Beginner</option>
              <option>Intermediate</option>
              <option>Advanced</option>
            </select>
          </label>
          <label className="wide">
            Learning objectives <span>*</span>
            <textarea
              {...register("learningObjectives")}
              placeholder="What would you like to be able to do?"
              rows={3}
            />
            <small>{errors.learningObjectives?.message}</small>
          </label>
          <label>
            Preferred duration <span>*</span>
            <input {...register("duration")} placeholder="e.g. 4 weeks" />
            <small>{errors.duration?.message}</small>
          </label>
          <label>
            Number of modules <span>*</span>
            <select {...register("moduleCount", { valueAsNumber: true })}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "module" : "modules"}
                </option>
              ))}
            </select>
          </label>
          <label>
            Language <span>*</span>
            <input {...register("language")} placeholder="English" />
            <small>{errors.language?.message}</small>
          </label>
        </div>
        <ErrorText error={error} />
        <div className="form-footer">
          <span>✦ Your course will be generated using AI.</span>
          <button className="button" disabled={busy}>
            {busy ? "Generating your course…" : "Generate my course"}{" "}
            <Icon name="arrow" size={18} />
          </button>
        </div>
        {busy && (
          <p role="status" className="form-note">
            This can take a minute or two. Please keep this page open.
          </p>
        )}
      </form>
    </div>
  );
}
function CoursePage() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [mi, setMi] = useState(0);
  const [li, setLi] = useState(0);
  const [quiz, setQuiz] = useState(false);
  const [answers, setAnswers] = useState<string[]>([]);
  const [result, setResult] = useState<{
    score: number;
    results: { correct: boolean; correctAnswer: string; explanation: string }[];
  } | null>(null);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState(false);
  const history = useQuery({
    queryKey: ["attempts", id],
    queryFn: () =>
      api<{
        attempts: {
          id: string;
          moduleIndex: number;
          score: number;
          submittedAt: string;
        }[];
      }>(`/courses/${id}/attempts`),
  });
  const { data, error, isLoading } = useQuery({
    queryKey: ["course", id],
    queryFn: () => api<Course>(`/courses/${id}`),
    refetchInterval: (q) =>
      q.state.data?.status === "generating" ? 5000 : false,
  });
  const complete = useMutation({
    mutationFn: () =>
      api(`/courses/${id}/lessons/${mi}/${li}/complete`, {
        method: "POST",
        body: "{}",
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["course", id] });
      setMessage("Lesson marked complete.");
    },
    onError: (e) => setMessage(e.message),
  });
  const del = useMutation({
    mutationFn: () => api(`/courses/${id}`, { method: "DELETE", body: "{}" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["courses"] });
      nav("/dashboard");
    },
    onError: (e) => setMessage(e.message),
  });
  const evaluate = useMutation({
    mutationFn: () =>
      api<{
        score: number;
        results: {
          correct: boolean;
          correctAnswer: string;
          explanation: string;
        }[];
      }>(`/courses/${id}/modules/${mi}/quiz`, {
        method: "POST",
        body: JSON.stringify({ answers }),
      }),
    onSuccess: (r) => {
      setResult(r);
      void qc.invalidateQueries({ queryKey: ["attempts", id] });
    },
    onError: (e) => setMessage(e.message),
  });
  function chooseModule(index: number) {
    setMi(index);
    setLi(0);
    setQuiz(false);
    setAnswers([]);
    setResult(null);
    setMessage("");
  }
  if (isLoading) return <div className="content">Loading course…</div>;
  if (error)
    return (
      <div className="content">
        <Link className="back-link" to="/dashboard">
          ← Dashboard
        </Link>
        <ErrorText error={error} />
      </div>
    );
  if (!data) return null;
  if (data.status !== "completed")
    return (
      <div className="content">
        <Link className="back-link" to="/dashboard">
          ← Dashboard
        </Link>
        <div className="empty">
          <h2>
            {data.status === "generating"
              ? "Your course is being prepared"
              : "Course generation failed"}
          </h2>
          <p>
            {data.status === "generating"
              ? "This page will update automatically."
              : "Please return to the dashboard and try creating a new course."}
          </p>
          <button
            className="button secondary"
            onClick={() => {
              if (confirm("Delete this course?")) del.mutate();
            }}
          >
            Delete course
          </button>
          <ErrorText error={message} />
        </div>
      </div>
    );
  const mod = data.content.modules[mi];
  const lesson = mod.lessons[li];
  return (
    <div className="content course-page">
      <Link className="back-link" to="/dashboard">
        ← Back to dashboard
      </Link>
      <div className="course-title">
        <div>
          <span className="section-kicker">
            {data.content.difficulty.toUpperCase()} ·{" "}
            {data.content.modules.length} MODULES
          </span>
          <h1>{data.content.title}</h1>
          <p>{data.content.description}</p>
        </div>
        <div className="course-actions">
          <button className="sub-link" onClick={() => setEditing((v) => !v)}>
            {editing ? "Cancel editing" : "Edit details"}
          </button>
          <button
            className="delete-link"
            onClick={() => {
              if (
                confirm(
                  "Delete this course and all its progress? This cannot be undone.",
                )
              )
                del.mutate();
            }}
          >
            Delete course
          </button>
        </div>
      </div>
      <>
        {editing && (
          <form
            className="form-panel edit-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              try {
                await api(`/courses/${id}`, {
                  method: "PATCH",
                  body: JSON.stringify({
                    title: form.get("title"),
                    description: form.get("description"),
                  }),
                });
                await qc.invalidateQueries({ queryKey: ["course", id] });
                await qc.invalidateQueries({ queryKey: ["courses"] });
                setEditing(false);
                setMessage("Course details updated.");
              } catch (e) {
                setMessage((e as Error).message);
              }
            }}
          >
            <label>
              Title
              <input
                name="title"
                defaultValue={data.content.title}
                required
                maxLength={300}
              />
            </label>
            <label>
              Description
              <textarea
                name="description"
                defaultValue={data.content.description}
                required
                maxLength={2000}
              />
            </label>
            <button className="button">Save details</button>
          </form>
        )}
      </>
      <div className="progress-box">
        <div>
          <strong>Your progress</strong>
          <span>{data.progress.overallProgress}% complete</span>
        </div>
        <div className="progress-track">
          <span style={{ width: `${data.progress.overallProgress}%` }} />
        </div>
        <small>
          {data.progress.completedModules} of {data.content.modules.length}{" "}
          modules completed
        </small>
      </div>
      <div className="learn-layout">
        <aside className="module-nav">
          <h3>Course contents</h3>
          {data.content.modules.map((m, i) => (
            <div key={i}>
              <button
                className={`module-button ${mi === i ? "selected" : ""}`}
                onClick={() => chooseModule(i)}
              >
                <span>{String(i + 1).padStart(2, "0")}</span>
                {m.title}
              </button>
              {mi === i && (
                <div className="lesson-links">
                  {m.lessons.map((l, j) => (
                    <button
                      className={!quiz && li === j ? "active" : ""}
                      key={j}
                      onClick={() => {
                        setLi(j);
                        setQuiz(false);
                        setMessage("");
                      }}
                    >
                      <span>
                        {data.progress.completedLessons.includes(`${i}:${j}`)
                          ? "✓"
                          : "○"}
                      </span>
                      {l.title}
                    </button>
                  ))}
                  <button
                    className={quiz ? "active" : ""}
                    onClick={() => {
                      setQuiz(true);
                      setAnswers([]);
                      setResult(null);
                      setMessage("");
                    }}
                  >
                    <span>◇</span>Module quiz
                  </button>
                </div>
              )}
            </div>
          ))}
        </aside>
        <article className="lesson-panel">
          {!quiz ? (
            <>
              <span className="section-kicker">
                MODULE {mi + 1} / LESSON {li + 1}
              </span>
              <h2>{lesson.title}</h2>
              <div className="lesson-content">{lesson.content}</div>
              <div className="takeaways">
                <strong>✦ Key takeaways</strong>
                <ul>
                  {lesson.keyTakeaways.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </div>
              <h3>Examples</h3>
              {lesson.examples.map((x, i) => (
                <p key={i}>{x}</p>
              ))}
              <button
                className="button"
                disabled={
                  complete.isPending ||
                  data.progress.completedLessons.includes(`${mi}:${li}`)
                }
                onClick={() => complete.mutate()}
              >
                <Icon name="check" size={17} />
                {data.progress.completedLessons.includes(`${mi}:${li}`)
                  ? "Completed"
                  : "Mark as complete"}
              </button>
            </>
          ) : (
            <>
              <span className="section-kicker">
                MODULE {mi + 1} / KNOWLEDGE CHECK
              </span>
              <h2>Let’s check in.</h2>
              <p>Take a moment to review what you’ve learned.</p>
              {mod.quiz.questions.map((q, i) => (
                <fieldset key={i} className="question">
                  <legend>
                    {i + 1}. {q.question}
                  </legend>
                  {q.options.map((option, j) => (
                    <label key={j}>
                      <input
                        type="radio"
                        name={`question-${i}`}
                        checked={answers[i] === option}
                        onChange={() =>
                          setAnswers((a) => {
                            const next = [...a];
                            next[i] = option;
                            return next;
                          })
                        }
                      />
                      {option}
                    </label>
                  ))}
                  {result && (
                    <div
                      className={
                        result.results[i].correct
                          ? "answer-correct"
                          : "answer-wrong"
                      }
                    >
                      {result.results[i].correct
                        ? "Correct!"
                        : `Correct answer: ${result.results[i].correctAnswer}`}
                      <p>{result.results[i].explanation}</p>
                    </div>
                  )}
                </fieldset>
              ))}
              {result ? (
                <div className="quiz-score">Your score: {result.score}%</div>
              ) : (
                <button
                  className="button"
                  disabled={
                    evaluate.isPending ||
                    mod.quiz.questions.some((_, i) => !answers[i])
                  }
                  onClick={() => evaluate.mutate()}
                >
                  {evaluate.isPending ? "Submitting…" : "Submit answers"}{" "}
                  <Icon name="arrow" size={17} />
                </button>
              )}
            </>
          )}
          {message && (
            <p role="status" className="form-note">
              {message}
            </p>
          )}
          {history.data && history.data.attempts.length > 0 && (
            <div className="history">
              <h3>Recent quiz attempts</h3>
              {history.data.attempts.map((a) => (
                <p key={a.id}>
                  Module {a.moduleIndex + 1} · {a.score}%{" "}
                  <span>{new Date(a.submittedAt).toLocaleDateString()}</span>
                </p>
              ))}
            </div>
          )}
          <ErrorText error={history.error} />
        </article>
      </div>
    </div>
  );
}
function Profile({
  user,
  onUpdate,
}: {
  user: User;
  onUpdate: (u: User) => void;
}) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const result = await api<{ user: User }>("/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: new FormData(e.currentTarget).get("name"),
        }),
      });
      onUpdate(result.user);
      setMessage("Profile updated.");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="content narrow">
      <Link className="back-link" to="/dashboard">
        ← Back to dashboard
      </Link>
      <div className="page-title">
        <span className="section-kicker">YOUR ACCOUNT</span>
        <h1>Profile & settings</h1>
        <p>A little space for your account details.</p>
      </div>
      <form className="form-panel form-stack" onSubmit={submit}>
        <h2>Personal details</h2>
        <label>
          Full name
          <input
            name="name"
            defaultValue={user.name}
            required
            maxLength={100}
          />
        </label>
        <label>
          Email address
          <input value={user.email} disabled />
        </label>
        <button className="button" disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
        </button>
        {message && <p role="status">{message}</p>}
      </form>
    </div>
  );
}
function useFragmentToken() {
  const [token] = useState(() => window.location.hash.slice(1));
  useEffect(() => {
    if (window.location.hash)
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname + window.location.search,
      );
  }, []);
  return token;
}
function PasswordPage({ reset }: { reset: boolean }) {
  const token = useFragmentToken();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const data = new FormData(e.currentTarget);
    try {
      const response = await api<{ message: string }>(
        reset ? "/auth/reset-password" : "/auth/forgot-password",
        {
          method: "POST",
          body: JSON.stringify(
            reset
              ? { token, password: data.get("password") }
              : { email: data.get("email") },
          ),
        },
      );
      setMessage(response.message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <header>
        <Brand />
        <Link to="/login">← Back to log in</Link>
      </header>
      <div className="auth-card">
        <span className="eyebrow">ACCOUNT RECOVERY</span>
        <h1>{reset ? "Choose a new password." : "Forgot your password?"}</h1>
        <p>
          {reset
            ? "Choose a strong password for your account."
            : "We’ll send a reset link if an account exists for that email."}
        </p>
        {message ? (
          <p role="status">{message}</p>
        ) : (
          <form className="form-stack" onSubmit={submit}>
            {reset ? (
              <label>
                New password
                <input
                  type="password"
                  name="password"
                  required
                  minLength={12}
                  maxLength={72}
                  autoComplete="new-password"
                />
              </label>
            ) : (
              <label>
                Email address
                <input
                  type="email"
                  name="email"
                  required
                  autoComplete="email"
                />
              </label>
            )}
            <ErrorText error={error} />
            <button className="button full" disabled={busy}>
              {busy
                ? "Please wait…"
                : reset
                  ? "Update password"
                  : "Send reset link"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
function VerificationPage({ resend }: { resend: boolean }) {
  const token = useFragmentToken();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = new FormData(e.currentTarget);
      const result = await api<{ message: string }>(
        resend ? "/auth/resend-verification" : "/auth/verify-email",
        {
          method: "POST",
          body: JSON.stringify(
            resend ? { email: data.get("email") } : { token },
          ),
        },
      );
      setMessage(result.message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <header>
        <Brand />
        <Link to="/login">← Back to log in</Link>
      </header>
      <div className="auth-card">
        <span className="eyebrow">EMAIL VERIFICATION</span>
        <h1>{resend ? "Need a new link?" : "Verify your email."}</h1>
        <p>
          {resend
            ? "Enter your email to request a new verification link."
            : "Confirm your email address to finish setting up your account."}
        </p>
        {message ? (
          <p role="status">{message}</p>
        ) : (
          <form className="form-stack" onSubmit={submit}>
            {resend && (
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                />
              </label>
            )}
            <ErrorText error={error} />
            <button
              className="button full"
              disabled={busy || (!resend && !token)}
            >
              {busy
                ? "Please wait…"
                : resend
                  ? "Send verification link"
                  : "Verify email"}
            </button>
            {!resend && !token && (
              <p role="alert">
                This verification link is missing a token. Request a new one.
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [sessionError, setSessionError] = useState("");
  const qc = useQueryClient();
  useEffect(() => {
    api<Session>("/auth/session")
      .then((s) => {
        setCsrf(s.csrfToken);
        setUser(s.user);
      })
      .catch((e) => {
        if (e.message !== "Authentication required")
          setSessionError(
            "Unable to reach the service. Please refresh and try again.",
          );
      })
      .finally(() => setReady(true));
  }, []);
  function onSession(s: Session) {
    setCsrf(s.csrfToken);
    setUser(s.user);
    setSessionError("");
  }
  async function logout() {
    try {
      await api("/auth/logout", { method: "POST", body: "{}" });
      setUser(null);
      setCsrf("");
      qc.clear();
    } catch {
      setSessionError("Could not log out. Please try again.");
    }
  }
  if (!ready)
    return <div className="initial-loading">Loading your learning space…</div>;
  if (sessionError)
    return (
      <div className="initial-loading" role="alert">
        {sessionError}{" "}
        <button onClick={() => location.reload()}>Refresh</button>
      </div>
    );
  const wrap = (node: ReactNode) =>
    user ? (
      <Layout user={user} onLogout={() => void logout()}>
        {node}
      </Layout>
    ) : (
      <Navigate to="/login" replace />
    );
  return (
    <Routes>
      <Route path="/" element={<Landing user={user} />} />
      <Route
        path="/login"
        element={
          user ? (
            <Navigate to="/dashboard" replace />
          ) : (
            <Auth mode="login" onSession={onSession} />
          )
        }
      />
      <Route
        path="/register"
        element={
          user ? (
            <Navigate to="/dashboard" replace />
          ) : (
            <Auth mode="register" onSession={onSession} />
          )
        }
      />
      <Route path="/forgot-password" element={<PasswordPage reset={false} />} />
      <Route path="/reset-password" element={<PasswordPage reset />} />
      <Route
        path="/verify-email"
        element={<VerificationPage resend={false} />}
      />
      <Route
        path="/resend-verification"
        element={<VerificationPage resend />}
      />
      <Route
        path="/dashboard"
        element={wrap(user && <Dashboard user={user} />)}
      />
      <Route path="/create" element={wrap(<CreateCourse />)} />
      <Route path="/courses/:id" element={wrap(<CoursePage />)} />
      <Route
        path="/profile"
        element={wrap(user && <Profile user={user} onUpdate={setUser} />)}
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
