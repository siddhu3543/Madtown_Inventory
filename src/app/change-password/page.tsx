import { redirect } from "next/navigation";
import { KeyRound } from "lucide-react";
import { getCurrentUser, changePassword } from "@/lib/auth";
import { ActionForm, Submit } from "@/components/ActionForm";
import { str, type ActionState } from "@/lib/actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Set a new password" };

async function submit(_: ActionState, fd: FormData): Promise<ActionState> {
  "use server";
  const pw = str(fd, "password");
  const confirm = str(fd, "confirm");
  if (pw !== confirm) return { error: "The two passwords do not match." };
  const err = await changePassword(pw);
  if (err) return { error: err };
  redirect("/");
}

export default async function ChangePassword() {
  const me = await getCurrentUser();
  if (!me) redirect("/login");

  return (
    <div className="flex min-h-screen flex-col justify-center px-5 py-10 sm:px-10">
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-brand)] text-[var(--color-brand-ink)]">
            <KeyRound size={20} aria-hidden />
          </span>
          <span className="text-lg font-semibold tracking-tight">Madtown Inventory</span>
        </div>

        <h1 className="text-2xl font-semibold tracking-tight">Choose a new password</h1>
        <p className="muted mt-1.5 mb-6">
          {me.mustChangePassword ? "You are signing in with the default password. Please set your own password to continue." : "Set a new password for your account."}
        </p>

        <ActionForm action={submit} className="flex flex-col gap-4">
          <label className="field">
            <span>New password</span>
            <input className="input" name="password" type="password" autoComplete="new-password" minLength={8} required placeholder="At least 8 characters" />
          </label>
          <label className="field">
            <span>Confirm new password</span>
            <input className="input" name="confirm" type="password" autoComplete="new-password" minLength={8} required />
          </label>
          <Submit className="btn btn-primary w-full">Save and continue</Submit>
        </ActionForm>
      </div>
    </div>
  );
}
