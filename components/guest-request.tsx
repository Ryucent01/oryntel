"use client";

import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/browser";

const receiptKey = "oryntel:demo-hotel:101:receipt";

export function GuestRequest() {
  const [receipt, setReceipt] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

  useEffect(() => {
    if (!configured) return;
    let active = true;
    const client = createClient();
    async function refresh() {
      const saved = localStorage.getItem(receiptKey);
      if (!saved) return;
      const { data, error } = await client.rpc("towel_request_status", { p_receipt: saved });
      if (active && localStorage.getItem(receiptKey) === saved) {
        setReceipt(saved);
        if (!error) setStatus(data);
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [configured]);

  async function submit() {
    setBusy(true);
    setMessage("");
    try {
      const id = localStorage.getItem(receiptKey) ?? crypto.randomUUID();
      localStorage.setItem(receiptKey, id);
      setReceipt(id);
      const client = createClient();
      const { error } = await client.rpc("submit_towel_request", { p_receipt: id });
      if (error) throw error;
      const result = await client.rpc("towel_request_status", { p_receipt: id });
      if (result.error) throw result.error;
      setStatus(result.data);
    } catch {
      setMessage("We couldn’t confirm your request. Try again to check or resend it.");
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    localStorage.removeItem(receiptKey);
    setReceipt(null);
    setStatus(null);
    setMessage("");
  }

  return (
    <section className="mt-6 rounded-2xl border border-border bg-white p-6" aria-labelledby="towel-heading">
      <h2 id="towel-heading" className="text-xl font-semibold">Extra towels</h2>
      <p className="mt-1 text-muted-foreground">Demo Hotel · Room 101</p>
      <div className="mt-4" aria-live="polite">
        {status && <p className="font-semibold text-primary">{status}</p>}
        {message && <p className="mt-2 text-sm text-red-800">{message}</p>}
        {!configured && <p>Guest requests are awaiting a database connection.</p>}
      </div>
      {configured && !status && <button className={buttonVariants() + " mt-3 disabled:opacity-60"} disabled={busy} onClick={submit}>{busy ? "Sending…" : receipt ? "Retry request" : "Request towels"}</button>}
      {status === "Completed" && <button className={buttonVariants({ variant: "outline" }) + " mt-3"} onClick={reset}>Start another request</button>}
    </section>
  );
}
