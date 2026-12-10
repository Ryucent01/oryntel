import { AreaShell } from "@/components/area-shell";
import { areas } from "@/lib/areas";

export const metadata = { title: "Staff workspace" };

export default function Page() {
  return <AreaShell area={areas[1]} />;
}
