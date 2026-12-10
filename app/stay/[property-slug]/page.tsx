import { GuestRequest } from "@/components/guest-request";
import { notFound } from "next/navigation";
import { AreaShell } from "@/components/area-shell";
import { areas, demoProperty } from "@/lib/areas";

export const metadata = { title: "Guest stay" };

export function generateStaticParams() {
  return [{ "property-slug": demoProperty.slug }];
}

export default async function Page({ params }: { params: Promise<{ "property-slug": string }> }) {
  const { "property-slug": slug } = await params;
  if (slug !== demoProperty.slug) notFound();
  return <><AreaShell area={areas[0]} property={demoProperty.name} /><div className="mx-auto max-w-3xl"><GuestRequest /></div></>;
}
