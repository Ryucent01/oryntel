"use client";

import { useEffect, useState, type FormEvent } from "react";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/browser";

export function GuestInformationEditor({ property }: { property: string }) {
  const [information, setInformation] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data, error } = await createClient().rpc("manager_guest_information", { p_property: property });
        if (error || data === null) throw new Error("Unavailable");
        if (active) setInformation(data);
      } catch {
        if (active) setMessage("Couldn’t load hotel information.");
      }
    })();
    return () => { active = false; };
  }, [property, revision]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (information === null) return;
    const value = information.trim();
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await createClient().rpc("manager_set_guest_information", {
        p_property: property, p_information: value,
      });
      if (error || !data) throw new Error("Unavailable");
      setInformation(value);
      setMessage("Hotel information saved.");
    } catch {
      setMessage("Couldn’t save hotel information.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-border bg-white p-5">
      <h2 className="text-xl font-semibold">Hotel information for guests</h2>
      {information === null ? (
        message ? <button className={buttonVariants({ variant: "outline" }) + " mt-3"} onClick={() => {
          setMessage("");
          setRevision((value) => value + 1);
        }}>Retry</button> : <p className="mt-2">Loading hotel information…</p>
      ) : (
        <form className="mt-3 grid gap-3" onSubmit={save}>
          <label className="grid gap-1">
            What guests should know
            <textarea className="rounded-lg border border-border px-3 py-2" rows={5} maxLength={3000} disabled={busy} value={information} onChange={(event) => setInformation(event.target.value)} placeholder="Breakfast hours, checkout time, and front desk details" />
          </label>
          <button className={buttonVariants() + " justify-self-start"} disabled={busy}>{busy ? "Saving…" : "Save guest information"}</button>
        </form>
      )}
      <p role="status" className="mt-2">{message}</p>
    </section>
  );
}
