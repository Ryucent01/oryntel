import { AreaShell } from "@/components/area-shell";
import { areas } from "@/lib/areas";

export const metadata = { title: "Platform admin" };

export default function Page() {
  return <AreaShell area={areas[3]} />;
}
