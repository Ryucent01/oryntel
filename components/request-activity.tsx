"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/browser";

type Activity = { id: number; event: string; occurred_at: string; promised_at: string | null };
const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function RequestActivity({ requestId, revision }: { requestId: string; revision: string }) {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<Activity[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!open) return;
    const client = createClient();
    let active = true;
    async function load() {
      try {
        const { data, error } = await client.from("request_activity")
          .select("id, event, occurred_at, promised_at").eq("request_id", requestId)
          .order("occurred_at", { ascending: false }).order("id", { ascending: false }).limit(50);
        if (error) throw error;
        if (active) {
          setHistory(data);
          setError(false);
        }
      } catch {
        if (active) setError(true);
      }
    }
    void load();
    const timer = window.setInterval(load, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [open, requestId, revision]);

  return (
    <details className="w-full border-t border-border pt-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-medium text-primary">Request history</summary>
      {open && (
        <div className="mt-2 text-sm">
          {error ? <p>Couldn’t load history. Retrying…</p> : !history ? <p>Loading history…</p> : (
            history.length ? (
              <ol className="grid gap-2">
                {history.map((item) => (
                  <li key={item.id}>
                    <span className="font-medium">{item.event}</span>{" · "}
                    <time dateTime={item.occurred_at}>{timeFormat.format(new Date(item.occurred_at))}</time>
                    {item.promised_at && <> · Estimated by <time dateTime={item.promised_at}>{timeFormat.format(new Date(item.promised_at))}</time></>}
                  </li>
                ))}
              </ol>
            ) : <p>No history available.</p>
          )}
        </div>
      )}
    </details>
  );
}
