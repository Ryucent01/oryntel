"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/browser";

type Enquiry = {
  id: string; listing_name: string; timezone: string; preferred_at: string; party_size: number;
  status: "Pending" | "Confirmed" | "Proposed" | "Declined"; proposed_at: string | null; staff_note: string;
};
type StaffEnquiry = Enquiry & { room: string; department: string; guest_note: string };
const field = "rounded-lg border border-border px-3 py-2";
const formatTime = (value: string) => value.replace("T", " ").slice(0, 16);

export function GuestBookings({ property, token, selection, cancel }: {
  property: string; token: string; selection: { id: string; name: string; timezone: string } | null; cancel: () => void;
}) {
  const [items, setItems] = useState<Enquiry[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const retry = useRef<{ values: string; receipt: string } | null>(null);

  useEffect(() => {
    const client = createClient();
    let active = true;
    async function load() {
      try {
        const { data, error } = await client.rpc("guest_booking_enquiries", { p_property: property, p_token: token });
        if (error) throw error;
        if (active) { setItems(data); setLoadError(false); }
      } catch {
        if (active) setLoadError(true);
      }
    }
    void load();
    const timer = window.setInterval(load, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [property, token, revision]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selection) return;
    const fields = new FormData(event.currentTarget);
    const values = {
      p_property: property, p_token: token, p_listing: selection.id,
      p_preferred: String(fields.get("preferred")), p_party: Number(fields.get("party")), p_note: String(fields.get("note")),
    };
    setBusy(true);
    setMessage("");
    try {
      const key = JSON.stringify(values);
      if (retry.current?.values !== key) retry.current = { values: key, receipt: crypto.randomUUID() };
      const { data, error } = await createClient().rpc("submit_booking_enquiry", { ...values, p_receipt: retry.current.receipt });
      if (error?.code === "22023") { setMessage("Choose a future time within one year and a party of 1 to 50."); return; }
      if (error) throw error;
      if (!data) { setMessage("This listing or stay no longer accepts enquiries."); return; }
      retry.current = null;
      setMessage("Enquiry sent. The hotel will review your request.");
      cancel();
      setRevision((value) => value + 1);
    } catch {
      setMessage("Couldn’t confirm submission. Try again.");
    } finally { setBusy(false); }
  }

  async function respond(id: string, accept: boolean) {
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await createClient().rpc("guest_respond_booking", { p_property: property, p_token: token, p_id: id, p_accept: accept });
      if (error) throw error;
      setMessage(data ? accept ? "Alternative accepted. Your booking is confirmed." : "Alternative declined." : "This alternative is no longer available.");
      setRevision((value) => value + 1);
    } catch { setMessage("Couldn’t send your response."); }
    finally { setBusy(false); }
  }

  if (!selection && !items.length && !message && !loadError) return null;
  return (
    <section id="guest-bookings" className="space-y-3 rounded-xl border border-border p-4">
      <h2 className="font-semibold">Booking enquiries</h2>
      {selection && (
        <form key={selection.id} className="grid gap-2" onSubmit={submit}>
          <h3 className="font-medium">{selection.name}</h3>
          <label className="grid gap-1">Preferred date and time ({selection.timezone})<input className={field} type="datetime-local" name="preferred" required /></label>
          <label className="grid gap-1">Party size<input className={field} type="number" min={1} max={50} name="party" defaultValue={2} required /></label>
          <label className="grid gap-1">Note (optional)<textarea className={field} name="note" maxLength={500} /></label>
          <div className="flex gap-2">
            <button className={buttonVariants()} disabled={busy}>Send enquiry</button>
            <button className={buttonVariants({ variant: "outline" })} disabled={busy} type="button" onClick={cancel}>Cancel</button>
          </div>
        </form>
      )}
      <p role="status" className="text-sm">{message || (loadError ? "Couldn’t refresh enquiries. Retrying…" : "")}</p>
      {items.map((item) => (
        <article key={item.id} className="border-t border-border pt-3">
          <h3 className="font-medium">{item.listing_name} · {item.status}</h3>
          <p className="text-sm">Requested {formatTime(item.preferred_at)} ({item.timezone}) · {item.party_size} guests</p>
          {item.proposed_at && <p className="text-sm">{item.status === "Confirmed" ? "Confirmed for" : "Alternative time"} {formatTime(item.proposed_at)} ({item.timezone})</p>}
          {item.staff_note && <p className="whitespace-pre-wrap break-words text-sm">{item.staff_note}</p>}
          {item.status === "Proposed" && <div className="mt-2 flex gap-2">
            <button className={buttonVariants()} disabled={busy} onClick={() => respond(item.id, true)}>Accept time</button>
            <button className={buttonVariants({ variant: "outline" })} disabled={busy} onClick={() => respond(item.id, false)}>Decline time</button>
          </div>}
        </article>
      ))}
    </section>
  );
}

export function StaffBookings({ property }: { property: string }) {
  const [items, setItems] = useState<StaffEnquiry[] | null>(null);
  const [department, setDepartment] = useState("");
  const [view, setView] = useState("Pending");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const departments = ["Front desk", "Housekeeping", "Maintenance"];

  useEffect(() => {
    const client = createClient();
    let active = true;
    async function load() {
      try {
        let query = client.from("booking_enquiries")
          .select("id,room,listing_name,department,timezone,preferred_at,party_size,guest_note,staff_note,status,proposed_at")
          .eq("property_slug", property);
        if (department) query = query.eq("department", department);
        query = view === "Resolved" ? query.in("status", ["Confirmed", "Declined"]) : query.eq("status", view);
        const { data, error } = await query.order("created_at", { ascending: view === "Pending" }).order("id").limit(50);
        if (error) throw error;
        if (active) setItems(data);
      } catch {
        if (active) setMessage("Couldn’t refresh the booking queue. Retrying…");
      }
    }
    void load();
    const timer = window.setInterval(load, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [property, department, view, revision]);

  async function respond(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await createClient().rpc("staff_respond_booking", {
        p_id: id, p_action: String(fields.get("action")), p_proposed: String(fields.get("alternative")) || null,
        p_note: String(fields.get("note")),
      });
      if (error?.code === "22023") { setMessage("Choose a future alternative time within one year."); return; }
      if (error) throw error;
      setMessage(data ? "Response shared with the guest." : "This enquiry changed or the requested time has passed.");
      setRevision((value) => value + 1);
    } catch { setMessage("Couldn’t send the response."); }
    finally { setBusy(false); }
  }

  return (
    <section className="mt-4 space-y-3 rounded-xl border border-border p-5">
      <h2 className="text-xl font-semibold">Booking enquiries</h2>
      <div className="flex flex-wrap gap-2">
        <label className="grid gap-1">Department<select className={field} value={department} onChange={(event) => { setItems(null); setDepartment(event.target.value); }}>
          <option value="">All departments</option>{departments.map((name) => <option key={name}>{name}</option>)}
        </select></label>
        <label className="grid gap-1">Queue<select className={field} value={view} onChange={(event) => { setItems(null); setView(event.target.value); }}>
          <option>Pending</option><option value="Proposed">Awaiting guest</option><option>Resolved</option>
        </select></label>
      </div>
      <p role="status" className="text-sm">{message}</p>
      {!items ? <p>Loading enquiries…</p> : !items.length && <p>No enquiries in this queue.</p>}
      {items?.map((item) => (
        <article key={item.id} className="rounded-xl border border-border p-4">
          <h3 className="font-semibold">{item.listing_name} · Room {item.room}</h3>
          <p className="text-sm">{item.department} · {item.status} · {item.party_size} guests</p>
          <p className="text-sm">Requested {formatTime(item.preferred_at)} ({item.timezone})</p>
          {item.proposed_at && <p className="text-sm">Alternative {formatTime(item.proposed_at)} ({item.timezone})</p>}
          {item.guest_note && <p className="whitespace-pre-wrap break-words text-sm">Guest note: {item.guest_note}</p>}
          {item.staff_note && <p className="whitespace-pre-wrap break-words text-sm">Hotel response: {item.staff_note}</p>}
          {item.status === "Pending" && <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(event) => respond(event, item.id)}>
            <label className="grid gap-1">Response<select className={field} name="action" defaultValue="confirm"><option value="confirm">Confirm requested time</option><option value="propose">Propose another time</option><option value="decline">Decline</option></select></label>
            <label className="grid gap-1">Alternative time, if proposing<input className={field} type="datetime-local" name="alternative" /></label>
            <label className="grid gap-1">Guest message<input className={field} name="note" maxLength={500} /></label>
            <button className={buttonVariants()} disabled={busy}>Send response</button>
          </form>}
        </article>
      ))}
    </section>
  );
}
