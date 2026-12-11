"use client";

import { useEffect, useState, type FormEvent } from "react";
import { buttonVariants } from "@/components/ui/button";
import { days, directoryCategories, menuLink, type Hours, type Listing } from "@/lib/directory";
import { loadCategories, type Category } from "@/lib/request-categories";
import { createClient } from "@/lib/supabase/browser";

type Item = Listing & { booking_department: string | null; published: boolean; override_open: boolean | null; override_until: string | null; override_note: string };
const field = "rounded-lg border border-border px-3 py-2";

function ListingEditor({ item, categories, busy, save, cancel }: {
  item: Item | null; categories: Category[]; busy: boolean;
  save: (fields: FormData, hours: Hours[], published: boolean) => void; cancel: () => void;
}) {
  const [hours, setHours] = useState<Hours[]>(item?.hours ?? []);
  const [preview, setPreview] = useState<{ title: string; location: string; description: string; menu: string | null } | null>(null);

  function changeHours(index: number, update: Partial<Hours>) {
    setHours((current) => current.map((slot, i) => i === index ? { ...slot, ...update } : slot));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    if (action === "preview") {
      setPreview({ title: String(fields.get("name")), location: String(fields.get("location")), description: String(fields.get("description")), menu: menuLink(String(fields.get("menu"))) });
      return;
    }
    save(fields, hours, action === "publish");
  }

  return (
    <form onSubmit={submit} className="mt-4 grid gap-3 rounded-xl border border-border p-4">
      <h3 className="font-semibold">{item ? "Edit listing" : "New listing"}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">Name<input className={field} name="name" required maxLength={120} defaultValue={item?.name} /></label>
        <label className="grid gap-1">Category<select className={field} name="category" defaultValue={item?.category}>{directoryCategories.map((category) => <option key={category}>{category}</option>)}</select></label>
        <label className="grid gap-1">Location<input className={field} name="location" maxLength={160} defaultValue={item?.location} /></label>
        <label className="grid gap-1">Menu or details link<input className={field} name="menu" type="url" placeholder="https://" maxLength={2000} defaultValue={item?.menu_url} /></label>
      </div>
      <label className="grid gap-1">Description<textarea className={field} name="description" maxLength={2000} defaultValue={item?.description} /></label>
      <label className="grid gap-1">Guest request shortcut<select className={field} name="request" defaultValue={item?.request_category ?? ""}>
        <option value="">None</option>{categories.map((category) => <option key={category.code} value={category.code}>{category.label}</option>)}
      </select></label>
      <label className="grid gap-1">Booking enquiries go to<select className={field} name="booking_department" defaultValue={item?.booking_department ?? ""}>
        <option value="">Booking enquiries disabled</option>{["Front desk", "Housekeeping", "Maintenance"].map((department) => <option key={department}>{department}</option>)}
      </select></label>
      <fieldset className="grid gap-2">
        <legend className="font-medium">Weekly hours</legend>
        {hours.map((slot, index) => (
          <div key={index} className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1">Day<select className={field} value={slot.day} onChange={(e) => changeHours(index, { day: Number(e.target.value) })}>{days.map((day, i) => <option key={day} value={i + 1}>{day}</option>)}</select></label>
            <label className="grid gap-1">Opens<input className={field} type="time" required value={slot.opens} onChange={(e) => changeHours(index, { opens: e.target.value })} /></label>
            <label className="grid gap-1">Closes<input className={field} type="time" required value={slot.closes === "24:00" ? "00:00" : slot.closes} onChange={(e) => changeHours(index, { closes: e.target.value === "00:00" ? "24:00" : e.target.value })} /></label>
            <button className={buttonVariants({ variant: "outline" })} type="button" onClick={() => setHours((current) => current.filter((_, i) => i !== index))}>Remove hours</button>
          </div>
        ))}
        <button className={buttonVariants({ variant: "outline" }) + " justify-self-start"} type="button" disabled={hours.length >= 35} onClick={() => setHours((current) => [...current, { day: 1, opens: "09:00", closes: "17:00" }])}>Add hours</button>
        <p className="text-sm text-muted-foreground">A closing time earlier than opening continues into the next day.</p>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <button className={buttonVariants()} value="publish" disabled={busy}>Save and publish</button>
        <button className={buttonVariants({ variant: "outline" })} value="draft" disabled={busy}>Save as draft</button>
        <button className={buttonVariants({ variant: "outline" })} value="preview">Preview</button>
        <button className={buttonVariants({ variant: "outline" })} type="button" onClick={cancel}>Cancel</button>
      </div>
      {preview && <article className="rounded-lg border border-border p-3" aria-label="Guest preview">
        <p className="text-sm text-muted-foreground">Guest preview</p>
        <h4 className="font-semibold">{preview.title}</h4><p>{preview.location}</p>
        <p className="whitespace-pre-wrap break-words">{preview.description}</p>
        {preview.menu && <a href={preview.menu} target="_blank" rel="noopener noreferrer" className="text-primary underline">View menu</a>}
      </article>}
    </form>
  );
}

export function DirectoryWorkspace({ property, manager }: { property: string; manager: boolean }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [timezone, setTimezone] = useState<string | null>(null);
  const [editor, setEditor] = useState<Item | "new" | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const client = createClient();
    let active = true;
    let loading = false;
    async function load() {
      if (loading) return;
      loading = true;
      try {
        let query = client.from("directory_listings").select("*").eq("property_slug", property).order("name");
        if (!manager) query = query.eq("published", true);
        const listing = await query;
        if (listing.error) throw listing.error;
        if (manager) {
          const [menu, zone] = await Promise.all([loadCategories(client), client.rpc("directory_timezone", { p_property: property })]);
          if (zone.error) throw zone.error;
          if (active) { setCategories(menu); setTimezone(zone.data); }
        }
        if (active) setItems(listing.data);
      } catch {
        if (active) setMessage("Couldn’t load the directory. Retrying…");
      } finally { loading = false; }
    }
    void load();
    const timer = window.setInterval(load, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [property, manager, revision]);

  async function act(action: () => Promise<string>) {
    setBusy(true);
    setMessage("");
    try {
      setMessage(await action());
      setRevision((value) => value + 1);
    } catch {
      setMessage("Couldn’t save. Check the values and your property access.");
    } finally { setBusy(false); }
  }

  function save(fields: FormData, hours: Hours[], published: boolean) {
    const menu = String(fields.get("menu")).trim();
    if (menu && !menuLink(menu)) { setMessage("Use an HTTPS menu link."); return; }
    if (hours.some((slot) => slot.opens === slot.closes)) { setMessage("Opening and closing times must be different."); return; }
    if (published && (hours.length || fields.get("booking_department")) && !timezone) { setMessage("Save the property time zone before publishing scheduled hours or booking enquiries."); return; }
    const values = {
      name: String(fields.get("name")).trim(), category: String(fields.get("category")),
      location: String(fields.get("location")).trim(), description: String(fields.get("description")).trim(),
      menu_url: menu, booking_department: String(fields.get("booking_department")) || null, request_category: String(fields.get("request")) || null, hours, published,
    };
    void act(async () => {
      const table = createClient().from("directory_listings");
      const operation = editor && editor !== "new" ? table.update(values).eq("id", editor.id) : table.insert({ ...values, property_slug: property });
      const { error } = await operation.select("id").single();
      if (error) throw error;
      setEditor(null);
      return published ? "Listing published." : "Draft saved.";
    });
  }

  function updateStatus(event: FormEvent<HTMLFormElement>, item: Item) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const status = String(fields.get("status"));
    void act(async () => {
      const { data, error } = await createClient().rpc("directory_override", {
        p_id: item.id, p_open: status === "schedule" ? null : status === "open",
        p_minutes: Number(fields.get("duration")), p_note: String(fields.get("note")),
      });
      if (error || !data) throw new Error("Unavailable");
      return status === "schedule" ? "Regular hours restored." : "Temporary status published.";
    });
  }

  return (
    <section className="mt-4 rounded-xl border border-border bg-white p-5">
      <h2 className="text-xl font-semibold">{manager ? "Guest directory" : "Live amenity status"}</h2>
      {manager && (
        <form className="mt-3 flex flex-wrap items-end gap-2" key={timezone ?? "unset"} onSubmit={(event) => {
          event.preventDefault();
          const zone = String(new FormData(event.currentTarget).get("zone")).trim();
          void act(async () => {
            const { data, error } = await createClient().rpc("directory_timezone", { p_property: property, p_timezone: zone });
            if (error) throw error;
            setTimezone(data);
            return "Property time zone saved.";
          });
        }}>
          <label className="grid gap-1">Property time zone<input className={field} name="zone" placeholder="Asia/Kolkata" defaultValue={timezone ?? ""} maxLength={100} required /></label>
          <button className={buttonVariants({ variant: "outline" })} disabled={busy}>Save time zone</button>
          <button className={buttonVariants()} type="button" disabled={busy} onClick={() => setEditor("new")}>Add listing</button>
        </form>
      )}
      <p role="status" className="mt-2 text-sm">{message}</p>
      {manager && editor && <ListingEditor key={editor === "new" ? "new" : editor.id} item={editor === "new" ? null : editor} categories={categories} busy={busy} save={save} cancel={() => setEditor(null)} />}
      {!items ? <p className="mt-3">Loading listings…</p> : !items.length ? <p className="mt-3">No {manager ? "" : "published "}listings yet.</p> : (
        <ul className="mt-3 divide-y divide-border">
          {items.map((item) => (
            <li key={item.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><p className="font-semibold">{item.name}</p><p className="text-sm text-muted-foreground">{item.category}{manager && (item.published ? " · Published" : " · Draft")}</p></div>
                {manager && <button className={buttonVariants({ variant: "outline" })} disabled={busy} onClick={() => setEditor(item)}>Edit listing</button>}
              </div>
              {!manager && (
                <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(event) => updateStatus(event, item)}>
                  {item.override_until && new Date(item.override_until) > new Date() && <p className="w-full text-sm">{item.override_open ? "Open" : "Closed"} until {new Date(item.override_until).toLocaleString()}{item.override_note && ` · ${item.override_note}`}</p>}
                  <label className="grid gap-1">Status<select className={field} name="status"><option value="open">Open temporarily</option><option value="closed">Closed temporarily</option><option value="schedule">Use regular hours</option></select></label>
                  <label className="grid gap-1">Duration<select className={field} name="duration" defaultValue="60">{[15, 30, 60, 120, 240, 720].map((minutes) => <option key={minutes} value={minutes}>{minutes} min</option>)}</select></label>
                  <label className="grid gap-1">Guest note<input className={field} name="note" maxLength={240} /></label>
                  <button className={buttonVariants()} disabled={busy}>Update status</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
