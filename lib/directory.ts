export type Hours = { day: number; opens: string; closes: string };
export const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const directoryCategories = ["Dining", "Facilities", "Services"] as const;

export type Listing = {
  id: string;
  name: string;
  category: string;
  description: string;
  location: string;
  menu_url: string;
  hours: Hours[];
  request_category: string | null;
};

export type GuestListing = Listing & { accepts_bookings: boolean; is_open: boolean | null; override_note: string | null; override_until: string | null };

export function menuLink(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
