"use client";

import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/browser";

type DepartmentResult = { department: string; completed: number; promised: number; on_time: number; avg_minutes: number };
const ranges = [{ hours: 24, label: "Past 24 hours" }, { hours: 168, label: "Past 7 days" }, { hours: 720, label: "Past 30 days" }];

function csvCell(value: string | number) {
  const text = String(value);
  const safe = typeof value === "string" && /^\s*[=+@-]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function DepartmentReport({ property }: { property: string }) {
  const [hours, setHours] = useState(168);
  const [rows, setRows] = useState<DepartmentResult[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data, error } = await createClient().rpc("manager_department_report", { p_property: property, p_hours: hours });
        if (error) throw error;
        if (active) setRows(data);
      } catch {
        if (active) setFailed(true);
      }
    })();
    return () => { active = false; };
  }, [property, hours, revision]);

  function refresh() {
    setRows(null);
    setFailed(false);
    setRevision((value) => value + 1);
  }

  function download() {
    if (!rows?.length) return;
    const values = [
      ["Property", "Period in hours", "Department", "Completed", "With an ETA", "Latest promise met", "Average completion minutes"],
      ...rows.map((row) => [property, hours, row.department, row.completed, row.promised, row.on_time, row.avg_minutes]),
    ];
    const csv = values.map((line) => line.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `oryntel-${property}-${hours}h.csv`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="rounded-xl border border-border bg-white p-5">
      <h2 className="text-xl font-semibold">Department performance</h2>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="grid gap-1">Reporting period
          <select className="rounded-lg border border-border px-3 py-2" value={hours} onChange={(event) => {
            setRows(null);
            setFailed(false);
            setHours(Number(event.target.value));
          }}>
            {ranges.map((range) => <option key={range.hours} value={range.hours}>{range.label}</option>)}
          </select>
        </label>
        <button className={buttonVariants({ variant: "outline" })} onClick={refresh}>Refresh</button>
        <button className={buttonVariants()} disabled={!rows?.length} onClick={download}>Download CSV</button>
      </div>
      {failed ? <p role="status" className="mt-3">Couldn’t load the report. Use Refresh to retry.</p> : !rows ? (
        <p role="status" className="mt-3">Loading report…</p>
      ) : rows.length ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left">
            <thead><tr><th scope="col" className="py-2">Department</th><th scope="col">Completed</th><th scope="col">Latest promise met</th><th scope="col">Average completion</th></tr></thead>
            <tbody>{rows.map((row) => (
              <tr key={row.department} className="border-t border-border">
                <th scope="row" className="py-2 font-medium">{row.department}</th>
                <td>{row.completed}</td><td>{row.promised ? `${row.on_time} of ${row.promised}` : "No ETAs"}</td><td>{row.avg_minutes} min</td>
              </tr>
            ))}</tbody>
          </table>
          <p className="mt-3 text-sm text-muted-foreground">The promise measure uses each request’s latest ETA. Average completion runs from submission to completion.</p>
        </div>
      ) : <p className="mt-3 text-muted-foreground">No recorded completions in this period.</p>}
    </section>
  );
}
