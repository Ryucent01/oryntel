"use client";

import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { forgetStay, rememberedStay, saveStay } from "@/lib/stay-link";

type InstallPrompt = Event & { prompt(): Promise<{ outcome: "accepted" | "dismissed" }> };

export function StayShortcut({ path }: { path: string | null }) {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [standalone, setStandalone] = useState(false);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    function onPrompt(event: Event) {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    }
    const frame = window.requestAnimationFrame(() => {
      setSavedPath(rememberedStay());
      setStandalone(window.matchMedia("(display-mode: standalone)").matches);
    });
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("beforeinstallprompt", onPrompt);
    };
  }, []);

  if (!path) return null;

  const activePath = path;
  async function install() {
    try {
      saveStay(activePath);
      setSavedPath(activePath);
    } catch {
      setMessage("This browser couldn’t remember the stay. Keep the original link handy.");
      return;
    }
    if (!prompt) {
      setMessage("Stay remembered. Use your browser’s Add to Home Screen or Install option if available. If asked when Oryntel opens, paste your stay link once.");
      return;
    }
    try {
      const { outcome } = await prompt.prompt();
      setMessage(outcome === "accepted" ? "Stay remembered. Open Oryntel from your home screen." : "Stay remembered on this device.");
    } catch {
      setMessage("Stay remembered. Use your browser’s install option if available.");
    } finally {
      setPrompt(null);
    }
  }

  return (
    <section className="rounded-xl border border-border p-4">
      <h2 className="font-semibold">{standalone ? "Stay shortcut" : "Add to Home Screen"}</h2>
      <p className="mt-1 text-sm text-muted-foreground">Remember this stay on a device you control. It expires at checkout.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={buttonVariants({ variant: "outline" })} onClick={install}>{prompt ? "Install Oryntel" : "Remember this stay"}</button>
        {savedPath === path && <button className={buttonVariants({ variant: "outline" })} onClick={() => {
          forgetStay(path);
          setSavedPath(null);
          setMessage("Stay shortcut removed.");
        }}>Forget shortcut</button>}
      </div>
      <p role="status" className="mt-2 text-sm">{message}</p>
    </section>
  );
}
