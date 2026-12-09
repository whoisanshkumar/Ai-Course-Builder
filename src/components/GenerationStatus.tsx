import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { PendingCourse } from "../api";
import { submitGeneration } from "../generation";
import { ErrorText, Icon } from "./ui";
export function GenerationStatus({
  course,
  onDelete,
  deleting,
  error,
}: {
  course: PendingCourse;
  onDelete: () => void;
  deleting: boolean;
  error: string;
}) {
  const navigate = useNavigate();
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");
  const inFlight = useRef(false);
  async function retry() {
    if (inFlight.current || !course.request) return;
    inFlight.current = true;
    setRetrying(true);
    setRetryError("");
    try {
      const result = await submitGeneration(course.request);
      navigate(`/courses/${result.id}`);
    } catch (e) {
      setRetryError(
        e instanceof Error ? e.message : "Unable to retry generation",
      );
    } finally {
      inFlight.current = false;
      setRetrying(false);
    }
  }
  const pending = course.status === "generating";
  const state =
    course.job?.state === "running"
      ? "Generating your course"
      : course.job?.state === "queued" && course.job.attempts > 0
        ? "Waiting to retry generation"
        : "Waiting in the queue";
  return (
    <div className="content narrow">
      <Link className="back-link" to="/dashboard">
        ← Back to dashboard
      </Link>
      <div className="generation-panel">
        <div className="generation-icon">
          <Icon name="spark" size={27} />
        </div>
        <span className="section-kicker">YOUR LEARNING PATH</span>
        <h1>{pending ? state : "Course generation didn’t finish"}</h1>
        <p role="status" aria-live="polite">
          {pending
            ? "We’ll check for updates automatically. You can leave this page and return to your library."
            : "Your original request is saved. You can try again when you’re ready."}
        </p>
        {pending && (
          <div
            className="generation-indicator"
            aria-label="Generation in progress"
          >
            <span />
          </div>
        )}
        {pending && course.job && (
          <small>Generation attempts started: {course.job.attempts}</small>
        )}
        {course.request && (
          <section
            className="request-preview"
            aria-label="Course request preview"
          >
            <span className="section-kicker">YOUR REQUEST</span>
            <h2>{course.request.title}</h2>
            <p>{course.request.description || course.request.topic}</p>
            <div>
              <span>{course.request.difficulty}</span>
              <span>
                {course.request.moduleCount}{" "}
                {course.request.moduleCount === 1 ? "module" : "modules"}
              </span>
              <span>{course.request.language}</span>
            </div>
            <p>
              <strong>Learning goals:</strong>{" "}
              {course.request.learningObjectives}
            </p>
          </section>
        )}
        {!pending && (
          <div className="generation-actions">
            {course.request && (
              <button
                className="button"
                onClick={() => void retry()}
                disabled={retrying}
              >
                {retrying ? "Starting…" : "Retry generation"}{" "}
                <Icon name="arrow" size={16} />
              </button>
            )}
            <button
              className="button secondary"
              onClick={onDelete}
              disabled={deleting}
            >
              {deleting ? "Deleting…" : "Delete course"}
            </button>
          </div>
        )}
        {!pending && course.request && (
          <p className="form-note">
            Retrying starts a new course and uses another daily generation
            allowance.
          </p>
        )}
        <ErrorText error={retryError || error} />
      </div>
    </div>
  );
}
