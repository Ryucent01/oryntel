"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { DirectoryWorkspace } from "@/components/directory-workspace";
import { DepartmentReport } from "@/components/department-report";
import { GuestInformationEditor } from "@/components/guest-information-editor";
import { HotelTeam } from "@/components/hotel-team";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/browser";

type Operations = {
  rooms: { room: string; occupied: boolean }[];
  open_count: number;
  unassigned_count: number;
  completed_24h: number;
  overdue_count: number;
  promised_completed_24h: number;
  on_time_24h: number;
  oldest_open: string | null;
  department_load: { department: string; open_count: number; unassigned_count: number; overdue_count: number }[];
};

const client = process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  ? createClient()
  : null;

export function HotelOperations() {
  const sections = ["Overview", "Rooms", "Team", "Guest information", "Directory", "Reports"] as const;
  const [section, setSection] = useState<(typeof sections)[number]>("Overview");
  const [staffId, setStaffId] = useState<string | null | undefined>(undefined);
  const lastStaffId = useRef<string | null | undefined>(undefined);
  const [properties, setProperties] = useState<string[] | null>(null);
  const [selection, setSelection] = useState("");
  const [operations, setOperations] = useState<Operations | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const property = properties?.includes(selection) ? selection : properties?.[0];

  useEffect(() => {
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      const nextId = session?.user.id ?? null;
      if (lastStaffId.current === nextId) return;
      lastStaffId.current = nextId;
      setProperties(null);
      setSelection("");
      setOperations(null);
      setError("");
      setMessage("");
      setStaffId(nextId);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!staffId || !client) return;
    const backend = client;
    let active = true;
    async function listProperties() {
      try {
        const { data, error } = await backend.from("property_managers").select("property_slug").order("property_slug");
        if (error) throw error;
        if (active) {
          setProperties(data.map((item) => item.property_slug));
          setError("");
        }
      } catch {
        if (active) setError("Couldn’t load manager assignments.");
      }
    }
    void listProperties();
    return () => { active = false; };
  }, [staffId, revision]);

  useEffect(() => {
    if (!staffId || !property || !client) return;
    const backend = client;
    let active = true;
    let reading = false;
    async function load() {
      if (reading) return;
      reading = true;
      try {
        const { data, error } = await backend.rpc("manager_operations", { p_property: property });
        if (error) throw error;
        if (!active) return;
        setOperations(data);
        setError(data ? "" : "Access to this property is unavailable.");
      } catch {
        if (active) setError("Couldn’t refresh hotel operations.");
      } finally {
        reading = false;
      }
    }
    void load();
    const timer = window.setInterval(load, 10000);
    return () => { active = false; window.clearInterval(timer); };
  }, [property, staffId, revision]);

  async function addRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || !property) return;
    const form = event.currentTarget;
    const room = String(new FormData(form).get("room") ?? "").trim().toUpperCase();
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await client.rpc("manager_add_room", { p_property: property, p_room: room });
      if (error) throw error;
      setMessage(data ? `Room ${room} added to the front desk.` : `Room ${room} already exists.`);
      if (data) form.reset();
      setRevision((value) => value + 1);
    } catch {
      setMessage("Couldn’t add the room. Check your access and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!client) return <p className="mt-4">The dashboard is awaiting a database connection.</p>;
  if (staffId === undefined) return <p role="status" className="mt-4">Checking your session…</p>;
  if (!staffId) return <Link href="/staff" className={buttonVariants() + " mt-4"}>Sign in at the staff workspace</Link>;

  return (
    <div className="mt-6 grid gap-5">
      {error && <p role="status">{error} <button className="underline" onClick={() => setRevision((value) => value + 1)}>Retry</button></p>}
      {!properties && !error && <p role="status">Loading manager assignments…</p>}
      {properties?.length === 0 && <p>Your account has no hotel manager assignments.</p>}
      {property && (
        <label className="grid max-w-xs gap-1 font-medium">
          Property
          <select className="rounded-lg border border-border bg-white p-2" value={property} disabled={busy} onChange={(event) => {
            setOperations(null);
            setMessage("");
            setSelection(event.target.value);
          }}>
            {properties?.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
      )}
      {property && !operations && !error && <p role="status">Loading hotel operations…</p>}
      {operations && property && (
        <>
          <nav className="flex flex-wrap gap-2" aria-label="Hotel dashboard views">
            {sections.map((item) => (
              <button key={item} aria-pressed={section === item} className={buttonVariants({ variant: section === item ? "default" : "outline" })} onClick={() => setSection(item)}>{item}</button>
            ))}
          </nav>
          <div hidden={section !== "Overview"} className="space-y-5">
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Open requests", operations.open_count],
              ["Unassigned", operations.unassigned_count],
              ["Completed in 24 hours", operations.completed_24h],
              ["Occupied rooms", `${operations.rooms.filter((room) => room.occupied).length} of ${operations.rooms.length}`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-border bg-white p-4">
                <dt className="text-muted-foreground">{label}</dt><dd className="mt-2 text-2xl font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <section className="rounded-xl border border-border bg-white p-5">
            <h2 className="text-xl font-semibold">Guest promises</h2>
            <dl className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border p-3">
                <dt className="text-muted-foreground">Overdue now</dt>
                <dd className={operations.overdue_count ? "mt-1 text-2xl font-semibold text-red-800" : "mt-1 text-2xl font-semibold"}>{operations.overdue_count}</dd>
              </div>
              <div className="rounded-lg border border-border p-3">
                <dt className="text-muted-foreground">Latest promise met · Past 24 hours</dt>
                <dd className="mt-1 text-2xl font-semibold">
                  {operations.promised_completed_24h ? `${operations.on_time_24h} of ${operations.promised_completed_24h}` : "No completed promises"}
                </dd>
              </div>
            </dl>
          </section>
          <section className="rounded-xl border border-border bg-white p-5">
            <h2 className="text-xl font-semibold">Department workload</h2>
            {operations.oldest_open && <p className="mt-2 text-muted-foreground">Oldest open request received <time dateTime={operations.oldest_open}>{new Date(operations.oldest_open).toLocaleString()}</time></p>}
            {operations.department_load.length ? (
              <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[24rem] text-left">
                <thead><tr><th scope="col" className="py-2">Department</th><th scope="col">Open</th><th scope="col">Unassigned</th><th scope="col">Overdue</th></tr></thead>
                <tbody>{operations.department_load.map((item) => (
                  <tr key={item.department} className="border-t border-border"><th scope="row" className="py-2 font-medium">{item.department}</th><td>{item.open_count}</td><td>{item.unassigned_count}</td><td className={item.overdue_count ? "font-semibold text-red-800" : undefined}>{item.overdue_count}</td></tr>
                ))}</tbody>
              </table></div>
            ) : <p className="mt-2 text-muted-foreground">No open requests.</p>}
            <Link href="/staff" className="mt-3 inline-block font-medium text-primary underline">Open staff dispatch</Link>
          </section>
          </div>
          <section hidden={section !== "Rooms"} className="rounded-xl border border-border bg-white p-5">
            <h2 className="text-xl font-semibold">Rooms</h2>
            <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={addRoom}>
              <label className="grid gap-1">Room name or number<input name="room" required maxLength={12} pattern="[A-Za-z0-9][A-Za-z0-9\x2D]{0,11}" title="Use up to 12 letters, digits, or hyphens." className="rounded-lg border border-border px-3 py-2" /></label>
              <button className={buttonVariants()} disabled={busy}>{busy ? "Adding…" : "Add room"}</button>
            </form>
            <p role="status" className="mt-2">{message}</p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {operations.rooms.map((room) => <li key={room.room} className="flex justify-between gap-3 rounded-lg border border-border px-3 py-2"><span>Room {room.room}</span><span className="text-muted-foreground">{room.occupied ? "Occupied" : "Vacant"}</span></li>)}
            </ul>
          </section>
          {section === "Guest information" && <GuestInformationEditor key={`info-${property}`} property={property} />}
          {section === "Team" && <HotelTeam key={property} property={property} />}
          {section === "Directory" && <DirectoryWorkspace key={property} property={property} manager />}
          {section === "Reports" && <DepartmentReport key={`report-${property}`} property={property} />}
        </>
      )}
    </div>
  );
}
