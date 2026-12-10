import { PlatformOnboarding } from "@/components/platform-onboarding";

export const metadata = { title: "Platform admin" };

export default function Page() {
  return (
    <section>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Platform admin</h1>
      <PlatformOnboarding />
    </section>
  );
}
