"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/browser";

type Hotel = { slug: string; name: string };
const client = process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  ? createClient()
  : null;

export function PlatformOnboarding() {
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [directory, setDirectory] = useState<{ owner: string; hotels: Hotel[] | null } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!client || !userId) return;
    const backend = client;
    const owner = userId;
    let active = true;

    async function load() {
      try {
        const membership = await backend.from("platform_admins").select("user_id").maybeSingle();
        if (membership.error) throw membership.error;
        if (!membership.data) {
          if (active) setDirectory({ owner, hotels: null });
          return;
        }
        const { data, error } = await backend.from("hotels").select("slug, name").order("name").order("slug");
        if (error) throw error;
        if (active) setDirectory({ owner, hotels: data });
      } catch {
        if (active) setMessage("Couldn’t load the hotel directory.");
      }
    }

    void load();
    return () => { active = false; };
  }, [userId, revision]);

  async function onboard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || !directory || directory.owner !== userId || !directory.hotels) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setMessage("");

    try {
      const { data, error } = await client.rpc("onboard_hotel", {
        p_name: String(fields.get("name")).trim(),
        p_slug: String(fields.get("slug")).trim(),
        p_manager: String(fields.get("manager")).trim(),
      });
      if (error?.code === "23503") {
        setMessage("Create the manager’s Supabase Auth account first, then use its User UID.");
        return;
      }
      if (error) throw error;
      if (data) {
        form.reset();
        setRevision((value) => value + 1);
      }
      setMessage(data ? "Hotel created and manager access granted." : "A hotel already uses that slug.");
    } catch {
      setMessage("Couldn’t onboard the hotel. Check the fields and your access.");
    } finally {
      setBusy(false);
    }
  }

  if (!client) return <p className="mt-4">Platform admin is awaiting a database connection.</p>;
  if (userId === undefined) return <p role="status" className="mt-4">Checking your session…</p>;
  if (!userId) return <Link href="/staff" className={buttonVariants() + " mt-4"}>Sign in at the staff workspace</Link>;

  return (
    <div className="mt-6 grid gap-5">
      <p role="status">{message}</p>
      {directory?.owner !== userId && (message
        ? <button className={buttonVariants({ variant: "outline" }) + " justify-self-start"} onClick={() => {
          setMessage("");
          setRevision((value) => value + 1);
        }}>Retry</button>
        : <p>Loading hotel directory…</p>)}
      {directory?.owner === userId && directory.hotels === null && <p>Your account has no platform admin access.</p>}
      {directory?.owner === userId && directory.hotels && (
        <>
          <section className="rounded-xl border border-border bg-white p-5">
            <h2 className="text-xl font-semibold">Onboard a hotel</h2>
            <form className="mt-4 grid max-w-lg gap-4" onSubmit={onboard}>
              <label className="grid gap-1">Hotel name<input name="name" className="rounded-lg border border-border px-3 py-2" maxLength={100} required /></label>
              <label className="grid gap-1">
                Hotel slug
                <input name="slug" className="rounded-lg border border-border px-3 py-2" pattern="[A-Za-z0-9]+(?:\x2D[A-Za-z0-9]+)*" maxLength={60} placeholder="harbor-hotel" required />
              </label>
              <label className="grid gap-1">
                First manager’s User UID
                <input name="manager" className="rounded-lg border border-border px-3 py-2" pattern="[A-Fa-f0-9]{8}\x2D[A-Fa-f0-9]{4}\x2D[A-Fa-f0-9]{4}\x2D[A-Fa-f0-9]{4}\x2D[A-Fa-f0-9]{12}" maxLength={36} required />
                <span className="text-sm text-muted-foreground">Copy it from Authentication → Users in Supabase.</span>
              </label>
              <button className={buttonVariants() + " justify-self-start"} disabled={busy}>{busy ? "Creating…" : "Create hotel"}</button>
            </form>
          </section>
          <section className="rounded-xl border border-border bg-white p-5">
            <h2 className="text-xl font-semibold">Hotels</h2>
            <ul className="mt-3 divide-y divide-border">
              {directory.hotels.map((hotel) => <li key={hotel.slug} className="flex flex-wrap justify-between gap-2 py-3"><span className="font-medium">{hotel.name}</span><span className="text-muted-foreground">{hotel.slug}</span></li>)}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
