import { StaffInbox } from "@/components/staff-inbox";

export const metadata = { title: "Staff workspace" };

export default function Page() {
  return (
    <section>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Staff workspace</h1>
      <StaffInbox />
    </section>
  );
}
