// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "../src/App";
import { setCsrf } from "../src/api";
import { webcrypto } from "node:crypto";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setCsrf("");
  sessionStorage.clear();
});
function renderAt(path: string) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const reply = (status: number, body: unknown) =>
  Promise.resolve({ ok: status < 400, status, json: async () => body });
describe("browser flows", () => {
  it("renders the login screen when a user is not authenticated", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => reply(401, { error: "Authentication required" })),
    );
    renderAt("/dashboard");
    expect(
      await screen.findByRole("heading", { name: "Welcome back." }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toBeInTheDocument();
  });
  it("submits account recovery from the forgot password page", async () => {
    const fetcher = vi.fn((path: string) =>
      path === "/api/auth/session"
        ? reply(401, { error: "Authentication required" })
        : reply(200, {
            message: "If the account exists, reset instructions will be sent.",
          }),
    );
    vi.stubGlobal("fetch", fetcher);
    renderAt("/forgot-password");
    const user = userEvent.setup();
    await user.type(
      await screen.findByLabelText("Email address"),
      "alice@example.com",
    );
    await user.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "reset instructions will be sent",
    );
    expect(fetcher).toHaveBeenCalledWith(
      "/api/auth/forgot-password",
      expect.anything(),
    );
  });
  it("shows login failures rather than pretending success", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn(() => reply(401, { error: "Invalid email or password" }))
        .mockImplementationOnce(() =>
          reply(401, { error: "Authentication required" }),
        ),
    );
    renderAt("/login");
    const user = userEvent.setup();
    await user.type(
      await screen.findByLabelText("Email address"),
      "a@example.com",
    );
    await user.type(screen.getByLabelText("Password"), "badpassword");
    await user.click(screen.getByRole("button", { name: /log in/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid email or password",
    );
  });
  it("shows verification instructions after registration instead of creating a session", async () => {
    const fetcher = vi
      .fn(() =>
        reply(202, {
          message: "If the account can be verified, instructions will be sent.",
        }),
      )
      .mockImplementationOnce(() =>
        reply(401, { error: "Authentication required" }),
      );
    vi.stubGlobal("fetch", fetcher);
    renderAt("/register");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Full name"), "Alice");
    await user.type(
      screen.getByLabelText("Email address"),
      "alice@example.com",
    );
    await user.type(screen.getByLabelText("Password"), "a strong password 123");
    await user.click(screen.getByRole("button", { name: /create account/i }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "instructions will be sent",
    );
    expect(screen.queryByText(/Good to see you/)).not.toBeInTheDocument();
  });
  it("posts the verification fragment without leaving it in the browser URL", async () => {
    window.history.replaceState({}, "", "/verify-email#" + "a".repeat(64));
    const fetcher = vi
      .fn(() => reply(200, { message: "Email verified. Please log in." }))
      .mockImplementationOnce(() =>
        reply(401, { error: "Authentication required" }),
      );
    vi.stubGlobal("fetch", fetcher);
    renderAt("/verify-email");
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "Verify email" }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Email verified",
    );
    expect(window.location.hash).toBe("");
  });
  it("loads real dashboard data and shows progress", async () => {
    const fetcher = vi.fn((path: string) => {
      if (path === "/api/auth/session")
        return reply(200, {
          user: { id: "1", name: "Alice", email: "alice@example.com" },
          csrfToken: "abc",
        });
      if (path === "/api/dashboard")
        return reply(200, { courses: 1, completedLessons: 1, attempts: 2 });
      return reply(200, {
        items: [
          {
            id: "course-1",
            topic: "TypeScript",
            status: "completed",
            title: "Learn TypeScript",
            description: "A course",
            createdAt: "2026-01-01",
            overallProgress: 50,
          },
        ],
        hasMore: false,
      });
    });
    vi.stubGlobal("fetch", fetcher);
    renderAt("/library");
    expect(
      await screen.findByRole("heading", { name: "Your course library" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("50% complete")).toBeInTheDocument();
  });
  it("redirects to login when an authenticated API call reports session expiry", async () => {
    const fetcher = vi.fn((path: string) =>
      path === "/api/auth/session"
        ? reply(200, {
            user: { id: "1", name: "Alice", email: "alice@example.com" },
            csrfToken: "abc",
          })
        : reply(401, { error: "Authentication required" }),
    );
    vi.stubGlobal("fetch", fetcher);
    renderAt("/dashboard");
    expect(
      await screen.findByText("Your session has expired. Please log in again."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Welcome back." }),
    ).toBeInTheDocument();
  });
  it("retries a failed generation with the saved request", async () => {
    vi.stubGlobal("crypto", webcrypto);
    const request = {
      topic: "TypeScript",
      title: "Learn TypeScript",
      description: "",
      targetAudience: "Beginners",
      difficulty: "Beginner",
      learningObjectives: "Use types",
      duration: "2 weeks",
      moduleCount: 1,
      language: "English",
    };
    const fetcher = vi.fn((path: string, options?: RequestInit) => {
      if (path === "/api/auth/session")
        return reply(200, {
          user: { id: "1", name: "Alice", email: "alice@example.com" },
          csrfToken: "abc",
        });
      if (path === "/api/courses/failed")
        return reply(200, {
          id: "failed",
          status: "failed",
          job: { state: "failed", attempts: 3 },
          request,
        });
      if (path === "/api/courses/generate" && options?.method === "POST")
        return reply(202, { id: "new", status: "generating" });
      if (path === "/api/courses/new")
        return reply(200, {
          id: "new",
          status: "generating",
          job: { state: "queued", attempts: 0 },
          request,
        });
      return reply(404, { error: "Not found" });
    });
    vi.stubGlobal("fetch", fetcher);
    renderAt("/courses/failed");
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: /retry generation/i }),
    );
    expect(
      await screen.findByRole("heading", { name: "Waiting in the queue" }),
    ).toBeInTheDocument();
    const post = fetcher.mock.calls.find(
      ([path]) => path === "/api/courses/generate",
    );
    expect(JSON.parse(post![1]!.body as string)).toEqual(request);
    expect(new Headers(post![1]!.headers).get("Idempotency-Key")).toBeTruthy();
  });
  it("validates the course form without making a generation request", async () => {
    const fetcher = vi.fn(() =>
      reply(200, {
        user: { id: "1", name: "Alice", email: "alice@example.com" },
        csrfToken: "abc",
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    renderAt("/create");
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: /generate my course/i }),
    );
    await waitFor(() =>
      expect(screen.getByText("Enter a topic")).toBeInTheDocument(),
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
