import { test, expect } from "@playwright/test";
test.skip(
  process.env.E2E_REAL_GENERATION !== "1",
  "Requires an explicitly configured isolated running stack and real Gemini generation.",
);
test("register, generate, learn, quiz, and logout", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Test learner");
  await page.getByLabel("Email address").fill(`test-${Date.now()}@example.com`);
  await page.getByLabel("Password").fill("a-long-test-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByRole("heading", { name: /Good to see you/ }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Create course", exact: true })
    .first()
    .click();
  await page.getByLabel("Topic").fill("Basic astronomy");
  await page.getByLabel("Course title").fill("Astronomy basics");
  await page.getByLabel("Target audience").fill("Beginners");
  await page.getByLabel("Learning objectives").fill("Identify planets");
  await page.getByLabel("Preferred duration").fill("One week");
  await page.getByLabel("Number of modules").selectOption("1");
  await page.getByRole("button", { name: "Generate my course" }).click();
  await expect(
    page.getByRole("button", { name: "Mark as complete" }),
  ).toBeVisible({ timeout: 210_000 });
  await page.getByRole("button", { name: "Mark as complete" }).click();
  await expect(page.getByText("Lesson marked complete.")).toBeVisible();
  await page.getByRole("button", { name: "Module quiz" }).click();
  for (const field of await page.locator("fieldset").all())
    await field.locator("input[type=radio]").first().check();
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByText(/Your score:/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/% complete/)).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/login/);
});
