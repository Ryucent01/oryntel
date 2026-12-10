"use client";

import { useEffect, useState, type FormEvent } from "react";
import { buttonVariants } from "@/components/ui/button";
import { loadCategories, type Category } from "@/lib/request-categories";
import { createClient } from "@/lib/supabase/browser";

type Room = { property_slug: string; room: string };
type Stay = Room & { id: string; guest_token: string };
type GuestRequest = Room & { id: string; status: string; category_code: string; assigned_to: string | null; created_at: string; completed_at: string | null; promised_at: string | null };
const queueViews = ["Open", "Unassigned", "Mine", "Overdue", "Completed"] as const;
type QueueView = (typeof queueViews)[number];
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const client = process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  ? createClient()
  : null;

function guestLink(stay: Stay) {
  return new URL(`/stay/${encodeURIComponent(stay.property_slug)}#stay=${stay.guest_token}`, window.location.origin).href;
}

export function StaffInbox() {
  const [staffId, setStaffId] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState("");
  const [view, setView] = useState<QueueView>("Open");
  const [rooms, setRooms] = useState<Room[]>([]);
  const [stays, setStays] = useState<Stay[]>([]);
  const [requests, setRequests] = useState<GuestRequest[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [department, setDepartment] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      setStaffId(session?.user.id ?? null);
      if (!session) {
        setRooms([]);
        setStays([]);
        setRequests([]);
        setLoaded(false);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!staffId || !client) return;
    const userId = staffId;
    const backend = client;
    let active = true;
    let loading = false;
    async function load() {
      if (loading) return;
      loading = true;
      try {
        const menu = await loadCategories(backend);
        let inboxQuery = backend.from("guest_requests")
          .select("id, property_slug, room, status, category_code, assigned_to, created_at, completed_at, promised_at");
        const now = new Date().toISOString();
        if (view === "Completed") {
          inboxQuery = inboxQuery.eq("status", "Completed")
            .order("completed_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false });
        } else if (view === "Overdue") {
          inboxQuery = inboxQuery.neq("status", "Completed").lt("promised_at", now).order("promised_at");
        } else {
          inboxQuery = inboxQuery.neq("status", "Completed").order("created_at");
        }
        if (view === "Unassigned") inboxQuery = inboxQuery.is("assigned_to", null);
        if (view === "Mine") inboxQuery = inboxQuery.eq("assigned_to", userId);
        if (department) inboxQuery = inboxQuery.in("category_code", menu.filter((item) => item.department === department).map((item) => item.code));
        const [roomList, stayList, inbox] = await Promise.all([
          backend.from("hotel_rooms").select("property_slug, room").order("property_slug").order("room"),
          backend.from("hotel_stays").select("id, property_slug, room, guest_token").is("checked_out_at", null),
          inboxQuery.order("id").limit(50),
        ]);
        if (!active) return;
        if (roomList.error || stayList.error || inbox.error) throw new Error("Load failed");
        setRooms(roomList.data);
        setStays(stayList.data);
        setRequests(inbox.data);
        setCheckedAt(now);
        setCategories(menu);
        setLoaded(true);
      } catch {
        if (active) setMessage("Couldn’t refresh the workspace.");
      } finally {
        loading = false;
      }
    }
    void load();
    const timer = window.setInterval(load, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [staffId, refresh, department, view]);

  async function act(action: () => Promise<string>) {
    setBusy(true);
    setMessage("");
    try {
      setMessage(await action());
      setRefresh((value) => value + 1);
    } catch {
      setMessage("Couldn’t complete the action. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client) return;
    const backend = client;
    const form = new FormData(event.currentTarget);
    void act(async () => {
      const { error } = await backend.auth.signInWithPassword({
        email: String(form.get("email")), password: String(form.get("password")),
      });
      return error ? "Sign-in failed. Check your staff credentials." : "";
    });
  }

  const departments = [...new Set(categories.map((item) => item.department))];
  const categoryByCode = new Map(categories.map((item) => [item.code, item]));
  function promiseTime(event: FormEvent<HTMLFormElement>, request: GuestRequest) {
    event.preventDefault();
    if (!client) return;
    const backend = client;
    const minutes = Number(new FormData(event.currentTarget).get("minutes"));
    void act(async () => {
      const { data, error } = await backend.rpc("set_request_promise", { p_id: request.id, p_minutes: minutes });
      if (error) throw error;
      return data ? "Promised time shared with guest." : "This request changed or is unavailable. Refreshing.";
    });
  }

  function dispatch(request: GuestRequest, action: "claim" | "release" | "complete") {
    if (!client) return;
    const backend = client;
    void act(async () => {
      const { data, error } = await backend.rpc("dispatch_guest_request", { p_id: request.id, p_action: action });
      if (error) throw error;
      if (!data) return "This request changed or is unavailable. Refreshing the queue.";
      if (action === "claim") return "Request claimed.";
      if (action === "release") return "Request returned to the unassigned queue.";
      return "Request completed.";
    });
  }

  return (
    <section className="mt-6 rounded-2xl border border-border bg-white p-6" aria-labelledby="inbox-heading">
      <h2 id="inbox-heading" className="text-xl font-semibold">Front desk</h2>
      {!client && <p className="mt-2">The workspace is awaiting a database connection.</p>}
      {client && !staffId && (
        <form className="mt-4 grid max-w-sm gap-3" onSubmit={signIn}>
          <label className="grid gap-1">Staff email<input name="email" type="email" autoComplete="username" className="rounded-lg border border-border px-3 py-2" required /></label>
          <label className="grid gap-1">Password<input name="password" type="password" autoComplete="current-password" className="rounded-lg border border-border px-3 py-2" required /></label>
          <button className={buttonVariants()} disabled={busy}>Sign in</button>
        </form>
      )}
      {client && staffId && (
        <>
          <button className={buttonVariants({ variant: "outline" }) + " mt-3"} disabled={busy} onClick={() => act(async () => {
            const { error } = await client.auth.signOut();
            return error ? "Couldn’t sign out. Try again." : "";
          })}>Sign out</button>
          {!loaded && <p className="mt-4">Loading rooms and requests…</p>}
          {loaded && !rooms.length && <p className="mt-4">No rooms are available for your staff account.</p>}
          {rooms.length > 0 && (
            <>
              <details className="mt-6">
              <summary className="cursor-pointer text-lg font-semibold">Rooms and guest links</summary>
              <ul className="mt-3 grid gap-3">
                {rooms.map((room) => {
                  const stay = stays.find((item) => item.property_slug === room.property_slug && item.room === room.room);
                  return (
                    <li key={`${room.property_slug}/${room.room}`} className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-4">
                      <div className="mr-auto"><p className="font-semibold">Room {room.room}</p><p className="text-muted-foreground">{room.property_slug} · {stay ? "Stay active" : "No active stay"}</p></div>
                      {stay ? (
                        <>
                          <button className={buttonVariants({ variant: "outline" })} disabled={busy} onClick={() => act(async () => {
                            await navigator.clipboard.writeText(guestLink(stay));
                            return `Guest link copied for room ${room.room}.`;
                          })}>Copy guest link</button>
                          <button className={buttonVariants()} disabled={busy} onClick={() => act(async () => {
                            if (!window.confirm(`End the stay for room ${room.room}? The guest link will stop working.`)) return "";
                            const { data, error } = await client.rpc("end_hotel_stay", { p_id: stay.id });
                            if (error) throw error;
                            if (data) setStays((current) => current.filter((item) => item.id !== stay.id));
                            return data ? `Room ${room.room} checked out.` : "This stay is already closed or unavailable.";
                          })}>Check out</button>
                        </>
                      ) : (
                        <button className={buttonVariants()} disabled={busy} onClick={() => act(async () => {
                          const { error } = await client.rpc("start_hotel_stay", { p_property: room.property_slug, p_room: room.room });
                          if (error?.code === "23505") return "A stay already exists for this room. Refreshing.";
                          if (error) throw error;
                          return `Stay started for room ${room.room}.`;
                        })}>Start stay</button>
                      )}
                    </li>
                  );
                })}
              </ul>
              </details>
            </>
          )}
          <h3 className="mt-6 text-lg font-semibold">Dispatch queue</h3>
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Queue view">
            {queueViews.map((item) => (
              <button key={item} aria-pressed={view === item} className={buttonVariants({ variant: view === item ? "default" : "outline" })} onClick={() => {
                if (view === item) return;
                setRequests([]);
                setLoaded(false);
                setView(item);
              }}>{item}</button>
            ))}
          </div>
          {departments.length > 0 && (
            <label className="mt-3 grid max-w-xs gap-1">
              Department
              <select className="rounded-lg border border-border px-3 py-2" value={department} onChange={(event) => {
                setRequests([]);
                setLoaded(false);
                setDepartment(event.target.value);
              }}>
                <option value="">All departments</option>
                {departments.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
          )}
          {loaded && !requests.length && <p className="mt-2 text-muted-foreground">No requests in this view.</p>}
          <ul className="mt-3 grid gap-3">
            {requests.map((request) => {
              const category = categoryByCode.get(request.category_code);
              const mine = request.assigned_to === staffId;
              const complete = request.status === "Completed";
              const overdue = !complete && request.promised_at && new Date(request.promised_at) < new Date(checkedAt);
              return (
                <li key={request.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border p-4">
                  <div>
                    <p className="font-semibold">{category?.label ?? "Guest request"} · Room {request.room}</p>
                    <p className="text-muted-foreground">{request.property_slug} · {category?.department} · {request.status}</p>
                    <p className="text-sm text-muted-foreground">
                      {complete ? "Received" : mine ? "Assigned to you · Received" : request.assigned_to ? "Claimed by staff · Received" : "Unassigned · Received"}{" "}
                      <time dateTime={request.created_at}>{dateFormat.format(new Date(request.created_at))}</time>
                    </p>
                    {request.promised_at && (
                      <p className={overdue ? "text-sm font-semibold text-red-800" : "text-sm text-muted-foreground"}>
                        {overdue ? "Overdue · Promised for" : "Promised for"}{" "}
                        <time dateTime={request.promised_at}>{dateFormat.format(new Date(request.promised_at))}</time>
                      </p>
                    )}
                    {request.completed_at && <p className="text-sm text-muted-foreground">Completed <time dateTime={request.completed_at}>{dateFormat.format(new Date(request.completed_at))}</time></p>}
                  </div>
                  {!complete && !request.assigned_to && <button className={buttonVariants()} disabled={busy} onClick={() => dispatch(request, "claim")}>Claim request</button>}
                  {!complete && mine && (
                    <div className="flex flex-wrap items-end gap-2">
                      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => promiseTime(event, request)}>
                        <label className="grid gap-1 text-sm">ETA
                          <select name="minutes" defaultValue="15" className="min-h-11 rounded-lg border border-border px-2">
                            {[5, 10, 15, 30, 60, 120].map((minutes) => <option key={minutes} value={minutes}>{minutes} min</option>)}
                          </select>
                        </label>
                        <button className={buttonVariants({ variant: "outline" })} disabled={busy}>{request.promised_at ? "Update ETA" : "Share ETA"}</button>
                      </form>
                      <button className={buttonVariants({ variant: "outline" })} disabled={busy} onClick={() => dispatch(request, "release")}>Release</button>
                      <button className={buttonVariants()} disabled={busy} onClick={() => dispatch(request, "complete")}>Complete</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      <p role="status" className="mt-3 text-sm">{message}</p>
    </section>
  );
}
