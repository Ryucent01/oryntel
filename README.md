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

The dashboard and platform pages display planned features. The guest and staff pages support the demo towel workflow when connected to Supabase.

Copy `.env.example` to `.env.local` when a Supabase project is available. Use its publishable key. The shells run without credentials. The server client can write auth cookies in Server Actions or Route Handlers.

## Verify

```sh
npm run lint
npm run build
npm start
```

Run `npm test` in another terminal while the app is running. Set `ORYNTEL_TEST_URL` to use a different port. Production serves the PWA manifest and registers an offline fallback. Inspect installation from a supported browser over localhost or HTTPS.

To export the demo UI for static hosting, run `ORYNTEL_STATIC_PREVIEW=1 npm run build`. The output is in `out/`. Use the normal server build for future live routes and Supabase operations.

## Enable the demo towel workflow

Apply `supabase/migrations/202612100001_guest_requests.sql` to a development Supabase project. Create an email/password user in Supabase Authentication and enroll its user ID as demo staff with the SQL editor:

```sql
insert into public.staff_members (user_id) values ('<auth-user-id>');
```

Set both variables from `.env.example` in `.env.local` and restart Next.js. Open `/stay/demo-hotel` as the guest and `/staff` in another browser as staff. The guest requests towels for room 101. Staff sign in and advance the ticket twice. Guest status refreshes every five seconds and survives a page reload in the same browser. For a test QR, encode the guest page's HTTPS URL.

This workflow uses a fixed demo room. A real hotel rollout needs stay-based guest access, property-scoped staff assignments, and abuse controls on submissions.
