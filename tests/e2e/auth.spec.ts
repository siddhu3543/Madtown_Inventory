import { test, expect } from "@playwright/test";
import { login, U, PW, sql } from "./helpers";

test("an unknown Employee ID or wrong password cannot sign in", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Employee ID").fill("NOPE999");
  await page.getByLabel("Password").fill(PW);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByTestId("form-error")).toContainText("Employee ID or password is incorrect");
  await expect(page).toHaveURL(/\/login/);
});

test("unauthenticated pages and APIs are refused", async ({ page, request }) => {
  await page.goto("/items/MTMH_101");
  await expect(page).toHaveURL(/\/login\?next=/);
  const r = await request.get("/api/items/MTMH_203");
  expect(r.status()).toBe(401);
});

test("NFR-006: removing a user revokes an active session immediately", async ({ browser }) => {
  const ctxA = await browser.newContext();
  const a = await ctxA.newPage();
  await login(a, U.team2);
  const ctxO = await browser.newContext();
  const o = await ctxO.newPage();
  await login(o, U.owner);
  await o.goto("/settings");
  const row = o.getByTestId("users-table").locator("tr", { hasText: U.team2 });
  await row.getByRole("button", { name: "Remove" }).click();
  await row.getByRole("button", { name: "Confirm" }).click(); // in-page confirmation dialog (replaces window.confirm)
  await expect(o.getByTestId("offboarded")).toContainText("Access revoked");
  await expect(o.getByTestId("users-table").locator("tr", { hasText: U.team2 })).toContainText("(deactivated)");
  await a.goto("/items");
  await expect(a).toHaveURL(/\/login/);
  const r = await a.request.get("/api/items/index");
  expect(r.status()).toBe(401);
  await sql("update users set active = true, session_version = session_version + 1 where employee_id = $1", [U.team2]);
  await ctxA.close();
  await ctxO.close();
});
