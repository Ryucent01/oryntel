import { StaffInbox } from "@/components/staff-inbox";
import { AreaShell } from "@/components/area-shell";
import { areas } from "@/lib/areas";

export const metadata = { title: "Staff workspace" };

export default function Page() {
  return <><AreaShell area={areas[1]} /><div className="mx-auto max-w-3xl"><StaffInbox /></div></>;
}
