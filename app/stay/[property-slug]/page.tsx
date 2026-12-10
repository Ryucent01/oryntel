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
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) notFound();
  return <><AreaShell area={areas[0]} property={slug === demoProperty.slug ? demoProperty.name : undefined} /><div className="mx-auto max-w-3xl"><GuestRequest property={slug} /></div></>;
}
