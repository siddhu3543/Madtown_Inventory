import "server-only";
import bcrypt from "bcryptjs";
import { withService } from "../db";
import { env } from "../env";
import { isAllowedEmail } from "./domain";
import { AppError } from "../errors";

/** Create the auth identity for a new login (Owner action). Supabase: Admin API (password account, or an invite email if no password); local: password account. */
export async function provisionAuthUser(email: string, tempPassword: string | null): Promise<string> {
  if (!isAllowedEmail(email)) throw new AppError("DOMAIN", "Only @madtown.in accounts can be given a login (NFR-003)");
  if (env.authProvider === "supabase") {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
      key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("SUPABASE_SERVICE_ROLE_KEY not configured");
    const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
    if (tempPassword) {
      // Preferred: create the account with a password the Admin hands over. No email is sent, so Supabase's built-in
      // email rate limit never applies, and the person can sign in straight away.
      if (tempPassword.length < 10) throw new AppError("PASSWORD", "Give a temporary password of at least 10 characters");
      const r = await fetch(`${url}/auth/v1/admin/users`, {
        method: "POST",
        headers,
        body: JSON.stringify({ email, password: tempPassword, email_confirm: true }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const msg = String(j.msg ?? j.message ?? j.error_description ?? r.status);
        if (/already|exists|registered/i.test(msg))
          throw new AppError("PROVISION", `${email} already has a Supabase account. Delete it under Authentication > Users in Supabase, then add the login again.`);
        throw new AppError("PROVISION", `Supabase could not create the login: ${msg}`);
      }
      return j.id;
    }
    // No password given: fall back to an invite email (subject to Supabase's email rate limit)
    const r = await fetch(`${url}/auth/v1/invite`, { method: "POST", headers, body: JSON.stringify({ email }) });
    const j = await r.json();
    if (!r.ok) throw new AppError("PROVISION", `Supabase invite failed: ${j.msg ?? r.status}. Enter a temporary password instead and no email is needed.`);
    return j.id;
  }
  if (!tempPassword || tempPassword.length < 10) throw new AppError("PASSWORD", "Give a temporary password of at least 10 characters (local environment only)");
  const hash = await bcrypt.hash(tempPassword, 10);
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
