"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/browser";

type Hotel = { slug: string; name: string; manager_ready: boolean; rooms_ready: boolean };
const uidPattern = "[A-Fa-f0-9]{8}[-][A-Fa-f0-9]{4}[-][A-Fa-f0-9]{4}[-][A-Fa-f0-9]{4}[-][A-Fa-f0-9]{12}".replaceAll("[-]", String.raw`\x2D`);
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
        const { data, error } = await backend.rpc("platform_hotel_directory");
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

  async function recoverManager(event: FormEvent<HTMLFormElement>, slug: string) {
    event.preventDefault();
    if (!client) return;
    const form = event.currentTarget;
    const uid = String(new FormData(form).get("manager")).trim();
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await client.rpc("platform_assign_missing_manager", { p_slug: slug, p_manager: uid });
      if (error?.code === "23503") {
        setMessage("Use the UID of an existing Supabase Auth user.");
        return;
      }
      if (error) throw error;
      if (data) form.reset();
      setMessage(data ? "Manager access granted." : "The hotel is unavailable or already has a manager.");
      setRevision((value) => value + 1);
    } catch {
      setMessage("Couldn’t assign the manager.");
    } finally {
      setBusy(false);
    }
  }

  async function copyHandoff(hotel: Hotel) {
    const origin = window.location.origin;
    try {
      await navigator.clipboard.writeText(
        `Your manager access for ${hotel.name} (${hotel.slug}) is ready. Sign in at ${origin}/staff, open ${origin}/dashboard, select ${hotel.slug}, and add your rooms. Return to Staff → Rooms to start a stay and copy its guest link.`,
      );
      setMessage("Manager handoff copied.");
    } catch {
      setMessage("Couldn’t copy the handoff. Ask the manager to sign in at /staff and select the hotel in /dashboard.");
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-semibold">Hotels</h2>
              <button className={buttonVariants({ variant: "outline" })} disabled={busy} onClick={() => setRevision((value) => value + 1)}>Refresh setup status</button>
            </div>
            <ul className="mt-3 divide-y divide-border">
              {directory.hotels.map((hotel) => (
                <li key={hotel.slug} className="grid gap-3 py-4">
                  <div>
                    <p className="font-semibold">{hotel.name}</p>
                    <p className="text-muted-foreground">{hotel.slug} · {hotel.manager_ready ? "Manager assigned" : "Manager needed"} · {hotel.rooms_ready ? "Rooms configured" : "Rooms needed"}</p>
                  </div>
                  {hotel.manager_ready ? (
                    <button className={buttonVariants({ variant: "outline" }) + " justify-self-start"} onClick={() => copyHandoff(hotel)}>Copy manager handoff</button>
                  ) : (
                    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => recoverManager(event, hotel.slug)}>
                      <label className="grid gap-1">Manager’s User UID<input name="manager" required maxLength={36} pattern={uidPattern} className="rounded-lg border border-border px-3 py-2" /></label>
                      <button className={buttonVariants()} disabled={busy}>Assign manager</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
