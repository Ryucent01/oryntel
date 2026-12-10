"use client";

import { useEffect, useState, type FormEvent } from "react";
import { buttonVariants } from "@/components/ui/button";
import { parseStayLink, rememberedStay } from "@/lib/stay-link";

export function StayLauncher() {
  const [message, setMessage] = useState("");

  useEffect(() => {
    const path = rememberedStay();
    if (path) window.location.replace(path);
  }, []);

  function openStay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const link = String(new FormData(event.currentTarget).get("link")).trim();
    const path = parseStayLink(link, window.location.origin);
    if (path) window.location.assign(path);
    else setMessage("Use the Oryntel stay link provided by the front desk.");
  }

  return (
    <form className="mt-5 grid gap-3" onSubmit={openStay}>
      <label className="grid gap-1">Stay link<input name="link" type="url" required className="rounded-lg border border-border px-3 py-2" /></label>
      <button className={buttonVariants() + " justify-self-start"}>Open stay</button>
      <p role="status">{message}</p>
    </form>
  );
}
