# Oryntel

Phase 1 is a runnable Next.js App Router foundation with TypeScript, Tailwind, shadcn-compatible components, a PWA shell, and Supabase client setup.

## Run locally

Use Node.js 22 or newer.

```sh
npm ci
npm run dev
```

| Route | Interface |
| --- | --- |
| `/` | Product homepage |
| `/stay/demo-hotel` | Guest stay |
| `/staff` | Staff workspace |
| `/dashboard` | Property administration |
| `/platform` | Oryntel platform administration |

The guest, staff, hotel dashboard, and platform admin pages connect to Supabase.

Copy `.env.example` to `.env.local` when a Supabase project is available. Use its publishable key. The shells run without credentials. The server client can write auth cookies in Server Actions or Route Handlers.

## Verify

```sh
npm run lint
npm run build
npm start
```

Run `npm test` in another terminal while the app is running. Set `ORYNTEL_TEST_URL` to use a different port. Production serves the PWA manifest and registers an offline fallback. Inspect installation from a supported browser over localhost or HTTPS.

To export the demo UI for static hosting, run `ORYNTEL_STATIC_PREVIEW=1 npm run build`. The output is in `out/`. Use the normal server build for future live routes and Supabase operations.

## Test stay-based guest access

1. For a fresh development Supabase project, run all files in `supabase/migrations/` in filename order. For a project already running the towel demo, apply the remaining migrations in order. For an existing project, apply pending migrations in order, starting after the last one already applied. Existing requests become Extra towels and keep their current status. Use this branch with the upgraded database.
2. When creating a new demo staff user in Supabase Auth, assign it to the demo property with the SQL editor:

   ```sql
   insert into public.property_staff (user_id, property_slug)
   values ('<auth-user-id>', 'demo-hotel');
   ```

3. Set both variables from `.env.example` in `.env.local` and run `npm run dev`. Sign in at `/staff`, start stays for rooms 101 and 102, and copy each guest link.
4. Open the links in separate browser windows. Request towels in both, and verify the staff inbox routes each request to its room. Mark one completed and verify the status on that guest page.
5. Check out one room. Verify the old link can no longer submit requests or read their status. The other room's link should still work.

The link grants access to the stay until checkout. Share it with the intended guest. To test from a phone, use an HTTPS development or preview URL accessible from both devices. The browser needs a secure context to copy guest links and generate request IDs.

## Test request categories

Open an active guest link and send requests from the menu. Extra towels and Room cleaning route to Housekeeping, Maintenance help routes to Maintenance, and Front desk help routes to Front desk. In the staff inbox, filter by department, complete a request, and check that the guest sees the correct request label and updated status. The department filter is an inbox view. Staff permissions are scoped by property.

## Test staff dispatch

Open two staff sessions assigned to the same property and send a guest request. In **Open**, requests appear oldest first. Claim it from one session, verify it appears in **Mine**, and check that the other session cannot complete it. Release it so another staff member can claim it under **Unassigned**, then complete it and verify the guest sees **Completed**. The guest sees **In progress** during a handoff. Older in-progress requests without an owner can be claimed from **Unassigned**.

## Enable the hotel manager dashboard

Apply `202612100005_hotel_operations.sql` after the dispatch migration. An existing property staff user can be given manager access in Supabase SQL Editor:

```sql
insert into public.property_managers (user_id, property_slug)
values ('<auth-user-id>', 'demo-hotel')
on conflict do nothing;
```

Sign in at `/staff` and open `/dashboard` in the same browser. Add a room, then check that it appears under **Rooms and guest links** in the staff workspace. Start a stay there, send a guest request, and verify that the dashboard reflects room occupancy and department workload. The dashboard refreshes every ten seconds. The 24-hour completion count uses completion timestamps recorded by dispatch.

## Onboard a hotel from the platform workspace

Apply `202612100006_platform_onboarding.sql` after hotel operations. It registers existing hotels from room and staff data. Grant platform access to your existing Supabase Auth user in SQL Editor:

```sql
insert into public.platform_admins (user_id)
values ('<your-auth-user-id>')
on conflict do nothing;
```

Sign in through `/staff`, then open `/platform`. Enter the hotel name and slug and the UID of an existing Supabase Auth user who will manage that hotel. Creating the hotel grants that user staff and manager access to the new property in one transaction. They can sign in separately, open `/dashboard`, add a room, and start the first stay from `/staff`. Platform access alone does not assign hotel staff access.

## Manage a property team

After applying the pending migrations, sign in as a property manager and open **Property team** on `/dashboard`. Add an existing Supabase Auth user by UID and display name. That account can sign in to `/staff` for the assigned property. Removing access returns their open assignments to the queue and preserves completed requests. Manager memberships are protected from removal through this screen.

## Track promised request times

After applying the pending migrations, claim a request in `/staff`, choose an ETA, and select **Share ETA**. The guest sees the estimated time on their stay page. **Overdue** shows open requests past their promised time. A handoff keeps the existing promise until the next owner updates it. Completed requests retain their promised time in staff history.

## Review guest promises

The manager dashboard shows currently overdue requests by department and the number of requests completed within the latest ETA shared with the guest over the past 24 hours. Requests without an ETA are excluded from the promise metric. Managers can use the staff dispatch **Overdue** view to act on the backlog.

## Guest portal and home-screen access

Once the pending migrations are applied, a manager can save hotel information from `/dashboard`. A guest with an active stay link can see the hotel information, send service requests, and track status and ETAs.

Use a production build on localhost or HTTPS to try the home-screen flow. On an active stay page, use **Add to Home Screen** and remember the stay only on a device you control. The installed app opens `/stay`. If the installed app has separate browser storage, paste the original stay link once and remember it there. **Forget shortcut** removes the saved link from that browser. Checkout immediately revokes access on the server.

## Staff workspace

Choose a property in `/staff`. Use **Rooms** for check-in, guest links, and checkout. Use **Dispatch** for department queues, claiming, handoffs, ETA updates, and completion. Expand **Request history** to see recent activity. Existing requests retain their original submission time and any recorded completion time. Other activity begins recording after the workspace migration.

## Hotel dashboard

Select a property on `/dashboard`. **Overview** shows live occupancy, workload, and overdue requests. **Rooms**, **Team**, and **Guest information** manage the property. **Reports** shows department completions, average turnaround, and how many requests met their latest ETA over the preceding 24 hours, 7 days, or 30 days. Download the selected report as CSV. Legacy completions without a recorded completion timestamp are excluded from the date-based report.

### Verify a second hotel

After applying pending migrations, open the platform hotel directory. Create a second hotel with a separate existing Auth user as its first manager. Confirm **Manager assigned** and copy the manager handoff. Sign in separately as that manager, add a room, start a stay, and submit and complete a guest request. Confirm the first hotel cannot see that request. Refresh the directory and check **Rooms configured**. If a hotel has no manager, use **Assign manager** on its directory card.

## Guest directory and live amenity status

Apply migration `202612100014_guest_directory.sql` if the project is already at 013, or run the updated bundled SQL Editor script in `supabase/`. In **Dashboard → Directory**, set the property time zone and create a listing, preview it, and publish it. In **Staff → Amenities**, set a temporary open or closed status with a duration and optional guest note. The guest stay page shows published listings, scheduled hours, menus, and active updates. Once an update expires, status follows regular hours. A listing can link to an existing request category; booking enquiries are a separate workflow.

## Booking enquiries

Apply migration `202612100015_booking_enquiries.sql` after 014, or run the updated bundled SQL in Supabase SQL Editor. Under **Dashboard → Directory**, set the property time zone and enable booking enquiries on a published listing by choosing a department. From an active guest link, open the listing and send a preferred time, party size, and optional note. In **Staff → Bookings**, filter by department and confirm, decline, or propose an alternative. The guest can accept or decline the alternative from their stay page. Staff verify availability and record any confirmed reservation in their booking system as needed.
