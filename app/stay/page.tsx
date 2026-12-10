import { StayLauncher } from "@/components/stay-launcher";

export const metadata = { title: "Open your stay" };

export default function Page() {
  return (
    <section className="mx-auto max-w-xl rounded-2xl border border-border bg-white p-6">
      <h1 className="text-3xl font-semibold tracking-tight">Open your stay</h1>
      <p className="mt-2 text-muted-foreground">Paste the stay link provided by the front desk.</p>
      <StayLauncher />
    </section>
  );
}
