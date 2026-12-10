"use client";

import { useEffect, useState, type FormEvent } from "react";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/browser";

type Request = { id: string; room: string; status: string };
const client = process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  ? createClient()
  : null;

export function StaffInbox() {
  const [signedIn, setSignedIn] = useState(false);
  const [requests, setRequests] = useState<Request[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session));
      if (!session) setRequests([]);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!signedIn || !client) return;
    const backend = client;
    let active = true;
    async function refresh() {
      const membership = await backend.from("staff_members").select("user_id").maybeSingle();
      if (!active) return;
      if (membership.error || !membership.data) {
        setRequests([]);
        setMessage(membership.error ? "Couldn’t load staff access." : "This account has no staff access.");
        return;
      }
      const { data, error } = await backend.from("guest_requests").select("id, room, status").order("created_at", { ascending: false });
      if (!active) return;
      if (error) setMessage("Couldn’t load the inbox.");
      else setRequests(data);
    }
    void refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [signedIn]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const { error } = await client.auth.signInWithPassword({
        email: String(form.get("email")),
        password: String(form.get("password")),
      });
      if (error) setMessage("Sign-in failed. Check your staff credentials.");
    } catch {
      setMessage("Couldn’t reach the sign-in service.");
    } finally {
      setBusy(false);
    }
  }

  async function advance(request: Request) {
    if (!client) return;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await client.rpc("advance_towel_request", { p_id: request.id, p_current: request.status });
      if (error) throw error;
      if (!data) setMessage("The request changed. The inbox will refresh shortly.");
      else setRequests((current) => current.map((item) => item.id === request.id && item.status === request.status
        ? { ...item, status: request.status === "Submitted" ? "In progress" : "Completed" }
        : item));
    } catch {
      setMessage("Couldn’t update the request. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-border bg-white p-6" aria-labelledby="inbox-heading">
      <h2 id="inbox-heading" className="text-xl font-semibold">Guest requests</h2>
      {!client && <p className="mt-2">The inbox is awaiting a database connection.</p>}
      {client && !signedIn && (
        <form className="mt-4 grid max-w-sm gap-3" onSubmit={signIn}>
          <label className="grid gap-1">Staff email<input name="email" type="email" autoComplete="username" className="rounded-lg border border-border px-3 py-2" required /></label>
          <label className="grid gap-1">Password<input name="password" type="password" autoComplete="current-password" className="rounded-lg border border-border px-3 py-2" required /></label>
          <button className={buttonVariants()} disabled={busy}>Sign in</button>
        </form>
      )}
      {client && signedIn && (
        <>
          <button className={buttonVariants({ variant: "outline" }) + " mt-3"} onClick={async () => {
            const { error } = await client.auth.signOut();
            setMessage(error ? "Couldn’t sign out. Try again." : "");
          }}>Sign out</button>
          {!requests.length && !message && <p className="mt-4 text-muted-foreground">No guest requests in the inbox.</p>}
          <ul className="mt-4 grid gap-3">
            {requests.map((request) => (
              <li key={request.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4">
                <div><p className="font-semibold">Extra towels · Room {request.room}</p><p className="text-muted-foreground">{request.status}</p></div>
                {request.status !== "Completed" && <button className={buttonVariants()} disabled={busy} onClick={() => advance(request)}>{request.status === "Submitted" ? "Mark in progress" : "Mark completed"}</button>}
              </li>
            ))}
          </ul>
        </>
      )}
      <p role="status" className="mt-2 text-sm text-red-800">{message}</p>
    </section>
  );
}
