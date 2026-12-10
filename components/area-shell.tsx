import Link from "next/link";
import { AreaIcon } from "./area-icon";
import { buttonVariants } from "./ui/button";
import { areas } from "@/lib/areas";

export function AreaShell({ area, property }: { area: (typeof areas)[number]; property?: string }) {
  return (
    <section className="mx-auto max-w-3xl">
      <Link href="/" className={buttonVariants({ variant: "outline" })}>All interfaces</Link>
      <div className="mt-6 rounded-3xl border border-border bg-white p-6 sm:p-10">
        <AreaIcon icon={area.icon} />
        {property && <p className="mt-4 font-semibold text-primary">{property}</p>}
        <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl">{area.title}</h1>
        <p className="mt-3 max-w-xl text-lg leading-relaxed text-muted-foreground">{area.description}</p>
        <h2 className="mt-8 text-lg font-semibold">Planned features</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-3">
          {area.sections.map((section) => <li key={section} className="rounded-xl bg-accent px-4 py-3 font-medium">{section}</li>)}
        </ul>
      </div>
    </section>
  );
}
