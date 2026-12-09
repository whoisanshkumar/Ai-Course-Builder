// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "../src/App";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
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
