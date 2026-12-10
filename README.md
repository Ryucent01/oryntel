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

The workspace pages display planned features. They contain demo copy and have no authenticated actions or live hotel data.

Copy `.env.example` to `.env.local` when a Supabase project is available. Use its publishable key. The shells run without credentials. The server client can write auth cookies in Server Actions or Route Handlers.

## Verify

```sh
npm run lint
npm run build
npm start
```

Run `npm test` in another terminal while the app is running. Set `ORYNTEL_TEST_URL` to use a different port. Production serves the PWA manifest and registers an offline fallback. Inspect installation from a supported browser over localhost or HTTPS.

To export the demo UI for static hosting, run `ORYNTEL_STATIC_PREVIEW=1 npm run build`. The output is in `out/`. Use the normal server build for future live routes and Supabase operations.
