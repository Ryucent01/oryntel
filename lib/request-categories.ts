import type { createClient } from "@/lib/supabase/browser";

export type Category = { code: string; label: string; department: string };

export async function loadCategories(client: ReturnType<typeof createClient>): Promise<Category[]> {
  const { data, error } = await client.from("request_categories")
    .select("code, label, department").order("display_order");
  if (error) throw error;
  return data;
}
