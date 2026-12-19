import { api } from "@/lib/api";
import { checkout, checkin } from "@/lib/services/loans";
import { withService, withUser } from "@/lib/db";
import { toAppError } from "@/lib/errors";
import { notify, managerEmails } from "@/lib/services/notifications";
import { fromIstInput } from "@/lib/format";
import type { CurrentUser } from "@/lib/auth";

type Action = { client_uuid: string; kind: "checkout" | "checkin"; payload: Record<string, unknown>; created_at: string; label: string };

/**
 * A photo is mandatory for every check-out and check-in, but one captured offline cannot be uploaded until the
 * device is back online — and that is exactly when this sync runs. So for an offline action whose photos have not
 * reached the server yet, we record a placeholder "Deferred" photo intent per item, which satisfies the evidence
 * rule and shows on the loan as an upload still pending until the real photo syncs.
 */
async function ensureOfflinePhotos(u: CurrentUser, kind: "checkout" | "checkin", p: Record<string, unknown>): Promise<void> {
  const dbKind = kind === "checkout" ? "Check-out" : "Check-in";
  await withUser(u.id, async (c) => {
    let itemIds: string[] = [];
    if (p.item_id) itemIds = [String(p.item_id)];
    else if (p.kit_id) itemIds = (await c.query("select item_id from kit_items where kit_id = $1", [p.kit_id])).rows.map((r) => r.item_id as string);
    else if (p.loan_id) itemIds = (await c.query("select item_id from loan_lines where loan_id = $1 and active", [p.loan_id])).rows.map((r) => r.item_id as string);
    const ids: string[] = [];
    for (const it of itemIds) {
      const r = await c.query(
        "insert into photos(item_id, kind, provider, provider_file_id, taken_by, upload_state) values ($1, $2, 'local', 'offline-pending', auth.uid(), 'pending') returning id",
        [it, dbKind],
      );
      ids.push(r.rows[0].id);
    }
    p.photo_ids = ids;
  });
}

/** NFR-014: replay queued offline actions. Server time wins; rejections become sync_conflicts flagged to Managers. */
export const POST = api(async (u, req) => {
  const { actions } = (await req.json()) as { actions: Action[] };
  const results: { client_uuid: string; ok: boolean; error?: string; loan_id?: string }[] = [];
  for (const a of (actions ?? []).slice(0, 50)) {
    try {
      const p: Record<string, unknown> = { ...a.payload, client_uuid: a.client_uuid, offline: true };
      if (typeof p.quantity === "string") p.quantity = Number(p.quantity) || 1;
      if (typeof p.due_at === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(p.due_at)) p.due_at = fromIstInput(p.due_at);
      // the real photos uploaded from the device (if any) win; otherwise record deferred placeholders
      if (!Array.isArray(p.photo_ids) || p.photo_ids.length === 0) await ensureOfflinePhotos(u, a.kind, p);
      const r = a.kind === "checkout" ? await checkout(u, p) : await checkin(u, p);
      results.push({ client_uuid: a.client_uuid, ok: true, loan_id: r.loan_id });
    } catch (e) {
      const err = toAppError(e);
      await withService((c) =>
        c.query("insert into sync_conflicts(client_uuid, user_id, action, client_created_at, error_code, error) values ($1,$2,$3,$4,$5,$6)", [
          a.client_uuid,
          u.id,
          a,
          a.created_at,
          err.code,
          err.message,
        ]),
      );
      await notify({
        code: "SYNC-CONFLICT",
        dedupe: `SYNC:${a.client_uuid}`,
        to: await managerEmails(),
        subject: `Offline action rejected: ${a.label}`,
        text: `${u.name}'s offline action "${a.label}" (queued ${a.created_at}) was rejected: ${err.code} ${err.message}`,
      });
      results.push({ client_uuid: a.client_uuid, ok: false, error: err.code });
    }
  }
  return { results };
});
