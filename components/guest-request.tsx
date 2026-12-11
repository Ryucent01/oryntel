"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { GuestDirectory } from "@/components/guest-directory";
import { StayShortcut } from "@/components/stay-shortcut";
import { forgetStay, stayToken } from "@/lib/stay-link";
import { buttonVariants } from "@/components/ui/button";
import { loadCategories, type Category } from "@/lib/request-categories";
import { createClient } from "@/lib/supabase/browser";

type Stay = { room: string; hotel_name: string; hotel_info: string; requests: { id: string; status: string; category_code: string; promised_at: string | null }[] };
const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
function readToken() {
  return stayToken(window.location.hash);
}

export function GuestRequest({ property }: { property: string }) {
  const [token, setToken] = useState("");
  const [stay, setStay] = useState<Stay | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [category, setCategory] = useState("towels");
  const [busy, setBusy] = useState(false);
  const [stayMessage, setStayMessage] = useState("");
  const [submitMessage, setSubmitMessage] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    function syncLink() {
      setToken(readToken());
      setStay(null);
      setStayMessage("");
      setSubmitMessage("");
    }
    syncLink();
    window.addEventListener("hashchange", syncLink);
    return () => window.removeEventListener("hashchange", syncLink);
  }, []);

  useEffect(() => {
    if (!configured || !token) return;
    const client = createClient();
    let active = true;
    let checking = false;
    async function load() {
      if (checking) return;
      checking = true;
      try {
        const { data, error } = await client.rpc("guest_stay_status", { p_token: token, p_property: property });
        if (error) throw error;
        if (!active || readToken() !== token) return;
        if (!data) forgetStay(`/stay/${property}#stay=${token}`);
        setStay(data);
        setStayMessage(data ? "" : "This stay link has expired or is invalid.");
      } catch {
        if (!active || readToken() !== token) return;
        setStay(null);
        setStayMessage("Couldn’t check your stay. Retrying…");
      } finally {
        checking = false;
      }
    }
    void load();
    const timer = window.setInterval(load, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [property, refresh, token]);

  const hasStay = Boolean(stay);
  const hasMenu = categories.length > 0;
  useEffect(() => {
    if (!hasStay || hasMenu) return;
    let active = true;
    async function loadMenu() {
      try {
        const menu = await loadCategories(createClient());
        if (active && menu.length) {
          setCategories(menu);
          setSubmitMessage("");
        }
      } catch {
        if (active) setSubmitMessage("Couldn’t load the request menu.");
      }
    }
    void loadMenu();
    const timer = window.setInterval(loadMenu, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [hasStay, hasMenu]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setSubmitMessage("");
    const storageKey = `oryntel:pending-request:${token}:${category}`;
    try {
      const receipt = sessionStorage.getItem(storageKey) ?? crypto.randomUUID();
      sessionStorage.setItem(storageKey, receipt);
      const { data, error } = await createClient().rpc("submit_stay_request", {
        p_token: token, p_property: property, p_receipt: receipt, p_category: category,
      });
      if (error) throw error;
      if (readToken() !== token) return;
      sessionStorage.removeItem(storageKey);
      if (!data) setStay(null);
      setSubmitMessage(data ? "Request sent." : "Couldn’t send this request.");
      setRefresh((value) => value + 1);
    } catch {
      if (readToken() === token) setSubmitMessage("Couldn’t confirm your request. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-3xl space-y-4 rounded-2xl border border-border bg-white p-6" aria-labelledby="request-heading">
      <div>
        {stay && <p className="font-medium text-primary">{stay.hotel_name}</p>}
        <h1 id="request-heading" className="text-3xl font-semibold tracking-tight">Guest services</h1>
      </div>
      <div className="mt-2" aria-live="polite">
        {!configured && <p>Guest requests are awaiting a database connection.</p>}
        {configured && !token && <p>Open the stay link provided by the front desk.</p>}
        {stayMessage && <p>{stayMessage}</p>}
        {!stay && <Link href="/stay" className="text-primary underline">Open a stay link</Link>}
        {stay && <p className="text-muted-foreground">Room {stay.room}</p>}
      </div>
      {stay && (
        <>
          {hasMenu && (
            <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={submit}>
              <label className="grid gap-1">
                Request type
                <select id="guest-request-type" className="rounded-lg border border-border px-3 py-2" disabled={busy} value={category} onChange={(event) => setCategory(event.target.value)}>
                  {categories.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
                </select>
              </label>
              <button className={buttonVariants()} disabled={busy}>{busy ? "Sending…" : "Send request"}</button>
            </form>
          )}
          <p role="status" className="mt-2 text-sm">{submitMessage}</p>
          <h2 className="font-semibold">Your requests</h2>
          {!stay.requests.length && <p className="text-sm text-muted-foreground">No requests yet.</p>}
          <ul className="grid gap-2" aria-label="Request status" aria-live="polite">
            {stay.requests.map((request) => (
              <li key={request.id}>
                {categories.find((item) => item.code === request.category_code)?.label ?? "Guest request"} · {request.status}
                {request.promised_at && request.status !== "Completed" && (
                  <p className="text-sm text-muted-foreground">Estimated by <time dateTime={request.promised_at}>{new Date(request.promised_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time></p>
                )}
              </li>
            ))}
          </ul>
          <GuestDirectory key={`${property}/${token}`} property={property} token={token} onRequest={(code) => {
            setCategory(code);
            document.getElementById("guest-request-type")?.focus();
          }} />
          <section className="rounded-xl border border-border p-4">
            <h2 className="font-semibold">Hotel information</h2>
            <p className="mt-2 whitespace-pre-wrap break-words text-muted-foreground">{stay.hotel_info || "Contact the front desk for hotel information."}</p>
          </section>
        </>
      )}
      <StayShortcut path={stay ? `/stay/${property}#stay=${token}` : null} />
    </section>
  );
}
