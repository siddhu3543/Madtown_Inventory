/** Settings > Users > Add login: the exact SQL addUser runs, as an Admin and as Staff. */
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withUser, withService } from "@/lib/db";
import { closePool, freshDb, type Users } from "../helpers/db";

afterAll(closePool);
let users: Users;
beforeAll(async () => {
  users = await freshDb();
});

async function addLikeTheApp(actor: string, name: string, email: string, role: string) {
  const authId = (await withService((c) => c.query("insert into auth.users(email) values ($1) returning id", [email]))).rows[0].id;
  await withUser(actor, async (c) => {
    const p = await c.query(`insert into people(name, person_type) values ($1, 'Staff') on conflict (lower(name)) do update set name = excluded.name returning id`, [name]);
    await c.query(`insert into users(id, person_id, login_email, role, is_developer, finance_access) values ($1,$2,$3,$4,$5,$6)`, [
      authId,
      p.rows[0].id,
      email,
      role,
      false,
      "default",
    ]);
  });
}

describe("adding a login", () => {
  it("an Admin can add a Staff login", async () => {
    await addLikeTheApp(users.owner.id, "Shalini", "shalini@madtown.in", "Staff");
    const r = await withService((c) => c.query("select role from users where login_email = 'shalini@madtown.in'"));
    expect(r.rows[0].role).toBe("Staff");
  });
  it("an Admin can add a login for someone already listed under People", async () => {
    await withService((c) => c.query("insert into people(name, person_type) values ('Ravi', 'Freelancer')"));
    await addLikeTheApp(users.owner.id, "Ravi", "ravi@madtown.in", "Staff");
  });
  it("Staff cannot add a login", async () => {
    await expect(addLikeTheApp(users.team.id, "Nope", "nope@madtown.in", "Admin")).rejects.toThrow(/row-level security/);
  });
});

async function asDbOwner(sql: string) {
  const c = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  try {
    await c.query(sql);
  } finally {
    await c.end();
  }
}

describe("a database whose helpers still name the old roles", () => {
  it("fails for an Admin, and the repair script fixes it", async () => {
    await asDbOwner(`create or replace function app.is_manager() returns boolean language sql stable as $$ select coalesce(app.current_role() in ('Owner','Manager'), false) $$`);
    await expect(addLikeTheApp(users.owner.id, "Stale One", "stale1@madtown.in", "Staff")).rejects.toThrow(/row-level security policy for table "people"|permission to do that/);
    await asDbOwner(readFileSync("supabase/migrations/20261208000100_repair_role_helpers.sql", "utf8"));
    await addLikeTheApp(users.owner.id, "Stale Two", "stale2@madtown.in", "Staff");
  });
});
