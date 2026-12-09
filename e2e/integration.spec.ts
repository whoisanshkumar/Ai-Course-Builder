import { test, expect } from "@playwright/test";
test.skip(
  process.env.E2E_TEST_HARNESS !== "1",
  "Requires the explicitly enabled disposable test harness.",
);
test("real API: register, verify, generate, learn, quiz and log out on mobile", async ({
  page,
  request,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  const email = `learner-${Date.now()}@example.com`,
    password = "test password at least twelve";
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Test Learner");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText(
    "instructions will be sent",
  );
  const mail = await request.get(`/__test/token/${encodeURIComponent(email)}`);
  expect(mail.ok()).toBeTruthy();
  const { token } = await mail.json();
  await page.goto(`/verify-email#${token}`);
  await page.getByRole("button", { name: "Verify email" }).click();
  await expect(page.getByRole("status")).toContainText("Email verified");
  await page.getByRole("link", { name: "Back to log in" }).click();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /Good to see you/ }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Create course", exact: true })
    .first()
    .click();
  await page.getByLabel("Topic").fill("TypeScript");
  await page.getByLabel("Course title").fill("Learn TypeScript");
  await page.getByLabel("Target audience").fill("New developers");
  await page.getByLabel("Learning objectives").fill("Understand types");
  await page.getByLabel("Preferred duration").fill("2 weeks");
  await page.getByLabel("Number of modules").selectOption("1");
  await page.getByRole("button", { name: "Generate my course" }).click();
  await expect(
    page.getByRole("button", { name: "Mark as complete" }),
  ).toBeVisible({ timeout: 30000 });
  await page.getByRole("button", { name: "Mark as complete" }).click();
  await expect(
    page.getByRole("progressbar", { name: "Course progress" }),
  ).toHaveAttribute("aria-valuenow", "50");
  await page.getByRole("button", { name: "Practice types" }).click();
  await expect(
    page.getByRole("heading", { name: "Practice types" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Mark as complete" }).click();
  await expect(
    page.getByRole("progressbar", { name: "Course progress" }),
  ).toHaveAttribute("aria-valuenow", "100");
  await page.getByRole("button", { name: "Module quiz" }).click();
  await page.getByLabel("Types", { exact: true }).check();
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByText("Your score: 100%")).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("progressbar", { name: "Course progress" }),
  ).toHaveAttribute("aria-valuenow", "100");
  await page.getByRole("button", { name: "Edit details" }).click();
  await page.getByLabel("Title", { exact: true }).fill("My TypeScript course");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(
    page.getByRole("heading", { name: "My TypeScript course" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Courses", exact: true }).click();
  await expect(page.getByText("100% complete")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("link", { name: /My TypeScript course/ }).click();
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Delete course" }).click();
  await expect(page.getByText("Your story starts here.")).toBeVisible();
  await page.getByRole("link", { name: "Profile", exact: true }).click();
  await page.getByLabel("Full name").fill("Updated Learner");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status")).toContainText("Profile updated");
  await page.getByRole("button", { name: "Log out", exact: true }).click();
  await expect(page).toHaveURL(/login/);
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await page.getByLabel("Email address").fill(email);
  const validity = await page
    .getByLabel("Email address")
    .evaluate((e: HTMLInputElement) => ({
      valueMissing: e.validity.valueMissing,
      typeMismatch: e.validity.typeMismatch,
      length: e.value.length,
    }));
  if (validity.valueMissing || validity.typeMismatch)
    throw new Error(
      `Recovery invalid before submit: ${JSON.stringify(validity)}`,
    );
  const resetResponse = page
    .waitForResponse(
      (response) => response.url().includes("/api/auth/forgot-password"),
      { timeout: 8000 },
    )
    .catch(() => null);
  await page.getByRole("button", { name: "Send reset link" }).click();
  const recovery = await resetResponse;
  if (!recovery) {
    const alerts = await page.getByRole("alert").allTextContents();
    const valid = await page
      .getByLabel("Email address")
      .evaluate((element: HTMLInputElement) => element.validity.valid);
    throw new Error(
      `Recovery request absent. Input valid: ${valid}. Alerts: ${alerts.join(";")}. Page errors: ${pageErrors.join(";")}`,
    );
  }
  if (recovery.status() !== 200)
    throw new Error(`Recovery request HTTP ${recovery.status()}`);
  await expect(page.getByRole("status")).toContainText(
    "reset instructions will be sent",
  );
  const resetMail = await request.get(
    `/__test/token/reset/${encodeURIComponent(email)}`,
  );
  expect(resetMail.ok()).toBeTruthy();
  const reset = await resetMail.json();
  await page.goto(`/reset-password#${reset.token}`);
  await page.getByLabel("New password").fill("new secure password 123");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByRole("status")).toContainText("Password updated");
  await page.getByRole("link", { name: "Back to log in" }).click();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill("new secure password 123");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /Good to see you, Updated/ }),
  ).toBeVisible();
});
