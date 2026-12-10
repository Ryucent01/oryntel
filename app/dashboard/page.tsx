import { AreaShell } from "@/components/area-shell";
import { areas } from "@/lib/areas";

export const metadata = { title: "Hotel dashboard" };

export default function Page() {
  return <AreaShell area={areas[2]} />;
}
