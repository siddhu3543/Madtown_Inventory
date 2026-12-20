import "server-only";
import bcrypt from "bcryptjs";
import { withService } from "../db";
import { env } from "../env";
import { isAllowedEmail } from "./domain";
import { AppError } from "../errors";

/**
 * Create the auth identity for a new login. Staff sign in by Employee ID; each account still has a
 * backing @madtown.in email (derived from the Employee ID) that Supabase / the local shim uses underneath.
 * The account is created already confirmed and with a password set, so no email is ever sent.
 */
export async function provisionAuthUser(email: string, password: string): Promise<string> {
  if (!isAllowedEmail(email)) throw new AppError("DOMAIN", "Employee ID could not be turned into a valid account (NFR-003)");
  if (!password || password.length < 8) throw new AppError("PASSWORD", "The default password must be at least 8 characters");

  if (env.authProvider === "supabase") {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
      key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("SUPABASE_SERVICE_ROLE_KEY not configured");
    const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
    const r = await fetch(`${url}/auth/v1/admin/users`, {
      method: "POST",
      headers,
      body: JSON.stringify({ email, password, email_confirm: true }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = String(j.msg ?? j.message ?? j.error_description ?? r.status);
      if (/already|exists|registered/i.test(msg))
        throw new AppError("PROVISION", `That Employee ID's account already exists in Supabase. Remove it under Authentication > Users in Supabase, then add the user again.`);
      throw new AppError("PROVISION", `Supabase could not create the account: ${msg}`);
    }
    return j.id;
  }

  const hash = await bcrypt.hash(password, 10);
  return withService(
    async (c) =>
      (
        await c.query(
          "insert into auth.users(email, encrypted_password) values ($1,$2) on conflict (email) do update set encrypted_password = excluded.encrypted_password returning id",
          [email.toLowerCase(), hash],
        )
      ).rows[0].id,
  );
}
