import { GuestRequest } from "@/components/guest-request";
import { notFound } from "next/navigation";
import { demoProperty } from "@/lib/areas";

export const metadata = { title: "Guest stay" };

export function generateStaticParams() {
  return [{ "property-slug": demoProperty.slug }];
}

export default async function Page({ params }: { params: Promise<{ "property-slug": string }> }) {
  const { "property-slug": slug } = await params;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) notFound();
  return <GuestRequest property={slug} />;
}
