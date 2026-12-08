import { test, expect } from "@playwright/test";
import { login, logout, U, sql } from "./helpers";

// Settings > Users > Add login: an Admin creates a Staff login with a temporary
// password (no email), and that person can sign in and sees the Staff desk only.
test("SCR-22: an Admin adds a Staff login with a password and it works", async ({ page }) => {
  const email = "shalini.e2e@madtown.in";
  const pw = "temp-pass-12345";
  await sql("delete from users where login_email = $1", [email]);

  await login(page, U.owner);
  await page.goto("/settings");
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Add login" }) });
  await form.getByPlaceholder("Name", { exact: true }).fill("Shalini");
  await form.getByPlaceholder("name@madtown.in").fill(email);
  await form.getByRole("combobox").selectOption("Staff");
  await form.getByPlaceholder(/Temporary password/).fill(pw);
  await form.getByRole("button", { name: "Add login" }).click();

  await expect(page.getByTestId("form-ok")).toContainText(email);
  await expect(page.getByTestId("users-table").locator("tr", { hasText: email })).toContainText("Staff");

  // the new person can sign in with that password, with no email step
  await logout(page);
  await login(page, email, pw);
  // Staff cannot reach the Admin-only Settings page
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/forbidden/);

  await sql("delete from users where login_email = $1", [email]);
});
