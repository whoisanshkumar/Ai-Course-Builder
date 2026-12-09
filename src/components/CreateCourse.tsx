import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ErrorText, Icon } from "./ui";
import { submitGeneration } from "../generation";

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
export default function CreateCourse() {
  const nav = useNavigate();
  const submitting = useRef(false);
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
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await submitGeneration(data);
      nav(`/courses/${response.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to start generation");
    } finally {
      submitting.current = false;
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
            Starting your course. You can leave once it is queued.
          </p>
        )}
      </form>
    </div>
  );
}
