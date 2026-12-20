import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { listLoans } from "@/lib/services/loans";
import { Scanner } from "@/components/Scanner";
import { PageHeader, Section, Badge, Empty } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";

export const metadata = { title: "Check in / out" };

/**
 * Desk (SCR-desk): the one place staff go to check items out and in, without first hunting
 * through the inventory. Scan a label or type an ID to open the item, where the Check out /
 * Check in buttons live; open loans are listed below so returns are one tap away.
 */
export default async function DeskPage() {
  const u = await requireUser();
  const open = await listLoans(u, { status: "open" });
  return (
    <>
      <PageHeader title="Check in / out" sub="Scan a Madtown QR label or type an item ID to check it out. To check something back in, pick it from the list below." />
      <Section title="Find an item">
        <Scanner />
      </Section>
      <Section title="Currently checked out" description={open.length ? `${open.length} open loan${open.length === 1 ? "" : "s"}` : undefined}>
        {open.length === 0 ? (
          <Empty>Nothing is checked out right now.</Empty>
        ) : (
          <ul className="flex flex-col gap-2" data-testid="desk-open-loans">
            {open.map((l) => (
              <li key={l.id}>
                <Link href={`/loans/${l.id}`} className="card flex items-center justify-between gap-3 p-3 hover:border-[var(--color-brand)]" style={{ minHeight: 52 }}>
                  <span className="min-w-0">
                    <span className="font-medium">{l.kit_id ? `${l.kit_id}` : l.items}</span>
                    <span className="muted block truncate text-sm">
                      {l.borrower_name} · out {l.checked_out_at ? fmtDateTime(l.checked_out_at) : "—"}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <Badge v={l.status} />
                    <ArrowRight size={18} className="opacity-60" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
