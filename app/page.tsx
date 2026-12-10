import Link from "next/link";
import { AreaIcon } from "@/components/area-icon";
import { buttonVariants } from "@/components/ui/button";
import { areas } from "@/lib/areas";

export default function Home() {
  return (
    <>
      <section className="rounded-3xl bg-[#143d35] px-6 py-10 text-white sm:px-12 sm:py-14">
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-6xl">Guest services and hotel operations</h1>
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-[#d6ebe3]">Explore the guest stay and the workspaces for hotel teams, property managers, and Oryntel operators.</p>
        <Link href={areas[0].href} className={buttonVariants({ variant: "outline" }) + " mt-7"}>Open guest demo</Link>
      </section>
      <nav aria-label="Oryntel interfaces" className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {areas.map((area) => (
          <Link key={area.key} href={area.href} className="rounded-2xl border border-border bg-white p-5 transition-colors hover:border-primary">
            <AreaIcon icon={area.icon} />
            <h2 className="mt-4 text-lg font-semibold">{area.label}</h2>
            <p className="mt-2 leading-relaxed text-muted-foreground">{area.description}</p>
          </Link>
        ))}
      </nav>
    </>
  );
}
