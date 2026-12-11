"use client";

import { useEffect, useState } from "react";
import { GuestBookings } from "@/components/booking-enquiries";
import { days, menuLink, type GuestListing } from "@/lib/directory";
import { createClient } from "@/lib/supabase/browser";

type Directory = { timezone: string | null; listings: GuestListing[] };

export function GuestDirectory({ property, token, onRequest }: { property: string; token: string; onRequest: (category: string) => void }) {
  const [directory, setDirectory] = useState<Directory | null>(null);
  const [selected, setSelected] = useState<GuestListing | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let loading = false;
    const client = createClient();
    async function load() {
      if (loading) return;
      loading = true;
      try {
        const { data, error } = await client.rpc("guest_directory", { p_property: property, p_token: token });
        if (error) throw error;
        if (active) { setDirectory(data); setFailed(false); }
      } catch {
        if (active) { setDirectory(null); setFailed(true); }
      } finally {
        loading = false;
      }
    }
    void load();
    const timer = window.setInterval(load, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [property, token]);


  return (
    <section className="space-y-3" aria-label="Hotel directory">
      {failed && <p role="status">Couldn’t refresh the hotel directory. Retrying…</p>}
      {!!directory?.listings.length && <h2 className="text-xl font-semibold">Explore the hotel</h2>}
      {directory?.timezone && <p className="text-sm text-muted-foreground">Hours in {directory.timezone.replaceAll("_", " ")}</p>}
      {directory?.listings.map((item) => {
        const menu = menuLink(item.menu_url);
        return (
          <article key={item.id} className="rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><p className="text-sm text-muted-foreground">{item.category}</p><h3 className="font-semibold">{item.name}</h3></div>
              <span className={item.is_open ? "font-medium text-primary" : "text-muted-foreground"}>{item.is_open === null ? "Ask for hours" : item.is_open ? "Open now" : "Closed"}</span>
            </div>
            {item.location && <p className="mt-1 text-sm">{item.location}</p>}
            {item.description && <p className="mt-2 whitespace-pre-wrap break-words text-muted-foreground">{item.description}</p>}
            {item.override_until && <p className="mt-2 text-sm font-medium">{item.override_note || "Temporary hours update"}</p>}
            {item.hours.length > 0 && (
              <details className="mt-2 text-sm"><summary className="cursor-pointer">Weekly hours</summary>
                <ul className="mt-1">{[...item.hours].sort((a,b) => a.day-b.day || a.opens.localeCompare(b.opens)).map((slot, index) =>
                  <li key={index}>{days[slot.day - 1]} {slot.opens}–{slot.closes}{slot.closes < slot.opens ? " (next day)" : ""}</li>
                )}</ul>
              </details>
            )}
            <div className="mt-2 flex flex-wrap gap-4 text-sm font-medium text-primary">
              {menu && <a className="underline" href={menu} target="_blank" rel="noopener noreferrer">View menu</a>}
              {item.accepts_bookings && <button className="underline" onClick={() => setSelected(item)}>Request a booking</button>}
              {item.request_category && <button className="underline" onClick={() => onRequest(item.request_category!)}>Request help</button>}
            </div>
          </article>
        );
      })}
      <GuestBookings property={property} token={token} selection={selected && directory?.timezone && directory.listings.some((item) => item.id === selected.id && item.accepts_bookings)
        ? { id: selected.id, name: selected.name, timezone: directory.timezone } : null} cancel={() => setSelected(null)} />
    </section>
  );
}
