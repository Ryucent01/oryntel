"use client";

import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/browser";

type Stay = { room: string; requests: { id: string; status: string }[] };
const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const tokenPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readToken() {
  const value = new URLSearchParams(window.location.hash.slice(1)).get("stay");
  return value && tokenPattern.test(value) ? value : "";
}

export function GuestRequest({ property }: { property: string }) {
  const [token, setToken] = useState("");
  const [stay, setStay] = useState<Stay | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!configured) return;
    const client = createClient();
    let active = true;
    let checking = false;
    async function load() {
      if (checking) return;
      checking = true;
      try {
        const value = readToken();
        if (value !== token || !value) {
          setStay(null);
          setMessage("");
          setToken(value);
          if (value !== token || !value) return;
        }
        const { data, error } = await client.rpc("guest_stay_status", { p_token: value, p_property: property });
        if (!active || readToken() !== value) return;
        setStay(error ? null : data);
        setMessage(error ? "Couldn’t check your stay. Retrying…" : data ? "" : "This stay link has expired or is invalid.");
      } finally {
        checking = false;
      }
    }
    void load();
    window.addEventListener("hashchange", load);
    const timer = window.setInterval(load, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("hashchange", load);
    };
  }, [property, refresh, token]);

  async function submit() {
    setBusy(true);
    const storageKey = `oryntel:pending-towels:${token}`;
    try {
      const receipt = sessionStorage.getItem(storageKey) ?? crypto.randomUUID();
      sessionStorage.setItem(storageKey, receipt);
      const { data, error } = await createClient().rpc("submit_stay_towel_request", {
        p_token: token, p_property: property, p_receipt: receipt,
      });
      if (error) throw error;
      if (readToken() !== token) return;
      sessionStorage.removeItem(storageKey);
      if (!data) setStay(null);
      setRefresh((value) => value + 1);
    } catch {
      setMessage("Couldn’t confirm your request. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-border bg-white p-6" aria-labelledby="towel-heading">
      <h2 id="towel-heading" className="text-xl font-semibold">Extra towels</h2>
      <div className="mt-2" aria-live="polite">
        {!configured && <p>Guest requests are awaiting a database connection.</p>}
        {configured && !token && <p>Open the stay link provided by the front desk.</p>}
        {message && <p>{message}</p>}
        {stay && <p className="text-muted-foreground">Room {stay.room}</p>}
      </div>
      {stay && (
        <>
          <button className={buttonVariants() + " mt-3"} disabled={busy} onClick={submit}>{busy ? "Sending…" : "Request towels"}</button>
          <ul className="mt-4 grid gap-2" aria-label="Request status" aria-live="polite">
            {stay.requests.map((request) => <li key={request.id}>Extra towels · {request.status}</li>)}
          </ul>
        </>
      )}
    </section>
  );
}
