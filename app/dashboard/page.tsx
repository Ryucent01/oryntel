import { HotelOperations } from "@/components/hotel-operations";

export const metadata = { title: "Hotel dashboard" };

export default function Page() {
  return (
    <section>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Hotel dashboard</h1>
      <HotelOperations />
    </section>
  );
}
