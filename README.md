# ShizPOS — Restaurant ERP & QR Table Ordering

Complete restaurant system: owner dashboard, QR table ordering, POS
billing, kitchen display (KDS), waiter board, table & floor management,
inventory, suppliers, staff, customers, promotions, multi-branch
management, reports and cashier shifts — all editable in the app, no
demo data in the full system.

## Status: preview only

The full ShizPOS app is **preview-only** until the owner's phone checks
pass: Supabase login on the phone, a dish-photo upload, and a PDF
receipt check. Until those are confirmed, do not treat the full app as
live for a real restaurant. The static demo below saves nothing.

## Live demo (static, saves nothing)

- GitHub Pages: https://shizcon.github.io/shizpos/
- Muse static demo: https://muse.ai/s/shizpos-public-bk77xlgxd3n4h/OKPDEpw7-MPWArNVvLeYefDHD2fscxdqdb4QGWy0mx4

`index.html` at the repository root is that static public demo,
published with GitHub Pages. It is a client-side preview with sample
data — nothing entered in it is saved or sent to a server. The full
app source lives in the folders below and does not replace the demo.

## Cloud backend: Supabase

Login, database sync and dish photos run on **Supabase** (project
**`shizpos`**, ref `whqgilebhlyaerjexejb`, South Asia / Mumbai
`ap-south-1`, free tier — no card required):

- **Supabase Auth** — email/password sign-in, registration with email
  confirmation, password-reset emails. Roles are read from the
  `shizpos_accounts` table. The server-verified ShizPOS account and
  staff-PIN sign-in remain as fallback until Supabase sign-in is
  verified end-to-end on the owner's phone.
- **Supabase Postgres** — `shizpos_state` (one row per data section)
  and `shizpos_accounts`, protected by Row Level Security; guests can
  read only the public menu sections.
- **Supabase Storage** — bucket `shizpos-photos` (public) holds dish
  photos and the restaurant logo; uploads are staff-only.

The one-time setup SQL ([`supabase/setup.sql`](supabase/setup.sql),
also shown copyable in the app under Settings → Supabase) was run in
the Supabase dashboard on 2026-12-11 and the tables and bucket
policies were verified there. It is idempotent and deletes nothing,
so it is safe to run again. Full status, free-plan limits (pause
after ~1 week idle, no automatic backups; weekly export is built into
Settings) and the security model: **[DEPLOYMENT.md](DEPLOYMENT.md)**.

No service_role key, database password, account password or staff PIN
is stored in this repository. The Supabase anon/publishable key in
`client/src/supabase.ts` is a public client identifier by design;
access is controlled by the Row Level Security policies.

## Layout

| Path | What it is |
| --- | --- |
| `index.html` | Static public demo (GitHub Pages) — saves nothing |
| `client/` | React web app (Supabase client in `client/src/supabase.ts`) |
| `server/` | Muse-preview action layer (business rules, money checks) |
| `drizzle/` | Database schema migrations for the preview action layer |
| `supabase/setup.sql` | One-time idempotent setup: tables, RLS + storage policies |
| `.github/workflows/supabase-setup.yml` | Optional manual CI route to apply the setup SQL |
| `DEPLOYMENT.md` | Supabase setup, verified/pending status, go-live checklist |

Note: `client/` + `server/` currently run as the Muse preview (the
`@hatch/space-sdk` dependency in `package.json` is the Muse runtime).
Standalone hosting outside Muse is not built yet — see DEPLOYMENT.md.
The login hero image `client/src/assets/shizpos-hero.png` is a binary
asset; if it is missing after a text-only push, upload that one file
separately (see `client/src/assets/README.md` in the push package).
