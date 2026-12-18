import { test, expect } from "@playwright/test";
import { login, U, sql } from "./helpers";

// Settings > Users > Add user: an Admin creates a Staff login with just a name, Employee ID and role.
// The new user signs in with the default password, is forced to set a new one, then sees the Staff desk only.
test("SCR-22: an Admin adds a Staff user by Employee ID, who then sets their own password", async ({ page }) => {
  const empId = "MT900";
  const email = "mt900@madtown.in";
  await sql("delete from users where employee_id = $1 or login_email = $2", [empId, email]);

  await login(page, U.owner);
  await page.goto("/settings");
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Add user" }) });
  await form.getByPlaceholder("Full name").fill("Shalini");
  await form.getByPlaceholder("Employee ID").fill(empId);
  await form.getByRole("combobox").selectOption("Staff");
  await form.getByRole("button", { name: "Add user" }).click();

  await expect(page.getByTestId("form-ok")).toContainText(empId);
  await expect(page.getByTestId("users-table").locator("tr", { hasText: empId })).toContainText("Staff");

  // The new user signs in with the default password and is forced to set a new one.
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Employee ID").fill(empId);
  await page.getByLabel("Password").fill("Madtown@123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/change-password/);
  await page.getByLabel("New password", { exact: true }).fill("shalini-new-pass");
  await page.getByLabel("Confirm new password").fill("shalini-new-pass");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByTestId("scan-button")).toBeVisible();

  // Staff cannot reach the Admin-only Settings page.
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/forbidden/);

  await sql("delete from users where employee_id = $1", [empId]);
});
