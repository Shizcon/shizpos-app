# ShizPOS — Deployment Guide (Supabase)

ShizPOS has shifted from Firebase to **Supabase** (project **`shizpos`**,
ref `whqgilebhlyaerjexejb`, South Asia / Mumbai `ap-south-1`, free tier,
organization "Shizcon"). No card is required on the free tier.

| Piece | Where it runs |
| --- | --- |
| Login | Supabase Auth — email/password (+ password-reset emails). Google sign-in is **not** enabled in this project. The server-verified ShizPOS account and staff-PIN sign-in remain as fallback until Supabase sign-in is verified live. |
| Business data sync | Supabase Postgres — `public.shizpos_state` (one row per data section: profile, branches, tables, categories, menuItems, orders, inventory, suppliers, staff, customers, promotions, payments, shifts, meta) and `public.shizpos_accounts` (account roles), protected by Row Level Security. |
| Dish photos + restaurant logo | Supabase Storage bucket **`shizpos-photos`** (public read for the guest QR menu; uploads only for signed-in staff). |
| Web app + action server | The Muse preview (`client/` + `server/`) — unchanged by this shift; it syncs to Supabase from the signed-in dashboard. |

The old Firebase wiring (Realtime Database / Firestore mirror / Firebase
Storage / Firebase Auth, project `shizcon-restaurant`) is removed from the
app and from this package. Existing restaurant data was preserved exactly
through the shift — nothing was reseeded or deleted.

## Verified live vs still pending

Verified in the Supabase dashboard and by direct probes:

- ✅ Project reachable; Auth healthy, **email/password enabled**,
  Google disabled, email confirmation required for new accounts
  (`mailer_autoconfirm: false`).
- ✅ Storage bucket `shizpos-photos` exists and answers (public),
  with policies: public read, authenticated staff insert/update/delete.
- ✅ **Setup SQL run 2026-12-11** in the dashboard SQL Editor
  ("Success. No rows returned"); tables `shizpos_accounts` and
  `shizpos_state` verified in the Table Editor, with Row Level
  Security policies. The SQL is idempotent and deletes nothing.
- ⏳ **Preview only until the owner's phone checks pass:** Supabase
  login on the phone, a dish-photo upload, and a PDF receipt check
  have not yet been confirmed end-to-end with a real user. Verify with
  Settings → Supabase → "Run Supabase round-trip test", then a photo
  upload and a POS receipt on the phone. Until then the app keeps its
  server-verified account + staff-PIN fallback and reports sync
  status plainly — never a fake success.
- ⏳ Standalone hosting outside Muse (static hosting + a Supabase Edge
  Function implementing the `POST /actions` protocol) is **not** built
  yet. Do not treat the app as deployable outside Muse until that
  backend exists and passes the same money-rule checks
  (menu-snapshotted prices, server-recomputed tax, no duplicate
  billing, idempotent order placement). The static demo at the
  repository root (`index.html`, GitHub Pages) saves nothing and is
  not the full app.

## 1. One-time Supabase setup (already run 2026-12-11; safe to re-run)

1. Open the Supabase dashboard → project **shizpos** → **SQL Editor →
   New query**.
2. Paste the whole of [`supabase/setup.sql`](supabase/setup.sql) (the
   same SQL is shown copyable in the app under Settings → Supabase) and
   press **Run**. It is idempotent — safe to run again — and deletes
   nothing. It creates:
   - `public.shizpos_accounts` and `public.shizpos_state` tables,
   - Row Level Security policies (signed-in staff with an account read/
     write all sections; guests may read only the public menu sections;
     orders/money sections are never public),
   - the `shizpos-photos` bucket (public) and its storage policies
     (public read; staff-only upload/replace/delete).
3. In the app, use **Register** (or Sign In) with email + password.
   New accounts get a confirmation email from Supabase — click its link,
   then sign in. The role record is created automatically at first
   confirmed sign-in.
4. Verify in **Settings → Supabase**: project reachable, Auth enabled,
   tables exist, bucket exists; run the **round-trip test**, then
   **Sync photos to Supabase Storage**. The first signed-in dashboard
   load pushes the full existing data (profile, branches, dishes with
   quantity/amount, tables, staff, promotions, shifts…) into
   `shizpos_state` — that is the data migration; there is no separate
   import step and no demo data.

No service_role key and no database password are used anywhere in the
app. The anon/publishable key embedded in `client/src/supabase.ts` is a
public client identifier; access is controlled by the RLS policies.

## 2. Free-plan limits to know

- **Pause after inactivity:** a free Supabase project pauses after
  about a week without activity. Daily restaurant use avoids this; a
  paused project is restored from the dashboard (data is kept).
- **No automatic backups** on the free plan. Settings → Supabase has a
  **weekly backup export**: full JSON of all sections, plus CSV exports
  (orders, menu, tables, customers, inventory). Download one every week
  and keep it somewhere safe; the panel shows when the last backup on
  that device was taken.
- Free-tier quotas (database size, storage, bandwidth, auth emails)
  apply; the dashboard shows usage under Organization → Usage.

## 3. Security model

- Customer QR ordering never touches Supabase directly — orders go
  through the ShizPOS server, and a signed-in dashboard syncs them into
  Postgres. Guests need no Supabase account.
- Roles come from `shizpos_accounts`, read at sign-in — never picked in
  the UI. Only Super Admin / Restaurant Owner records can read all
  accounts; account rows can only be created/updated by their owner
  (or an owner/admin).
- Staff PINs and login passwords are never synced to Supabase.
- Dish photos and the logo are public in the bucket because they are
  the restaurant's public menu pictures; only signed-in staff can
  upload or replace them.

## 4. Applying the SQL from CI (optional)

`.github/workflows/supabase-setup.yml` can apply `supabase/setup.sql`
with `psql` when the repo secret `SUPABASE_DB_URL` is set (dashboard →
Project Settings → Database → connection string; set it in GitHub repo
Settings → Secrets, never in a file). It runs only on manual dispatch.
The dashboard SQL Editor route in step 1 needs no secret and is the
recommended path.
