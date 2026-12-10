"use client";

import { useEffect, useState, type FormEvent } from "react";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/browser";

type Member = { user_id: string; display_name: string | null; role: "Manager" | "Staff" };

export function HotelTeam({ property }: { property: string }) {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const client = createClient();
    let active = true;
    void (async () => {
      try {
        const { data, error } = await client.rpc("manager_team", { p_property: property });
        if (error) throw error;
        if (active) setMembers(data);
      } catch {
        if (active) setMessage("Couldn’t load the team.");
      }
    })();
    return () => { active = false; };
  }, [property, revision]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await createClient().rpc("manager_add_staff", {
        p_property: property, p_user: String(values.get("uid")).trim(), p_name: String(values.get("name")).trim(),
      });
      if (error?.code === "23503") {
        setMessage("Create the account in Supabase Auth first, then use its User UID.");
        return;
      }
      if (error) throw error;
      if (data) form.reset();
      setMessage(data ? "Staff access granted." : "This account already has property access.");
      setRevision((value) => value + 1);
    } catch {
      setMessage("Couldn’t grant staff access.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(member: Member) {
    if (!window.confirm(`Remove property access for ${member.display_name ?? member.user_id}? Their open requests will return to the unassigned queue.`)) return;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await createClient().rpc("manager_remove_staff", { p_property: property, p_user: member.user_id });
      if (error) throw error;
      if (data) setMembers((current) => current?.filter((item) => item.user_id !== member.user_id) ?? null);
      setMessage(data ? "Staff access removed." : "This membership can no longer be removed here.");
      setRevision((value) => value + 1);
    } catch {
      setMessage("Couldn’t remove staff access.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-border bg-white p-5">
      <h2 className="text-xl font-semibold">Property team</h2>
      <form onSubmit={add} className="mt-3 flex flex-wrap items-end gap-3">
        <label className="grid gap-1">Display name<input name="name" required maxLength={80} className="rounded-lg border border-border px-3 py-2" /></label>
        <label className="grid gap-1">Supabase User UID<input name="uid" required maxLength={36} pattern="[A-Fa-f0-9]{8}\x2D[A-Fa-f0-9]{4}\x2D[A-Fa-f0-9]{4}\x2D[A-Fa-f0-9]{4}\x2D[A-Fa-f0-9]{12}" className="rounded-lg border border-border px-3 py-2" /></label>
        <button className={buttonVariants()} disabled={busy}>Add staff</button>
      </form>
      <p role="status" className="mt-2">{message}</p>
      {!members && !message && <p className="mt-2">Loading property team…</p>}
      {members && (
        <ul className="mt-3 divide-y divide-border">
          {members.map((member) => (
            <li key={member.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div><p className="break-all font-medium">{member.display_name ?? member.user_id}</p><p className="text-muted-foreground">{member.role}</p></div>
              {member.role === "Staff" && <button className={buttonVariants({ variant: "outline" })} disabled={busy} onClick={() => remove(member)}>Remove access</button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
