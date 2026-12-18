# SETU112 — Golden Hour Response Platform

Road Safety Hackathon 2027 (IIT Madras CoERS, Theme 3: Emergency Care).
Post-crash response: automatic crash detection → SOS → ambulance dispatch →
hospital pre-admission → scheme filing.

## Structure

pnpm monorepo — four isolated Next.js 14 apps + shared package:

| App | Port | Purpose |
|---|---|---|
| `apps/user` | 3001 | Citizen PWA — crash detection, SOS, cancel window, report, first aid, profile |
| `apps/ambulance` | 3002 | Driver console — dispatch alerts, triage, hospital routing, MIST, QR passport |
| `apps/hospital` | 3003 | Hospital portal — readiness, incoming board, requests, patient record, schemes |
| `apps/control` | 3004 | Control room — live map, oversight, timelines, analytics |
| `packages/shared` | — | Types, mock data, RPC stubs (zod + localStorage), UI kit, map, store |
| `supabase/` | — | SQL migrations (tables, RLS, RPCs, realtime), seed |

## Run (UI-only demo, no backend needed)

```bash
pnpm install
pnpm dev        # starts all four apps in parallel
```

Or per app: `pnpm --filter @setu/user dev` (ports 3001–3004).

Demo flow: open `/user` → Drive Mode → simulate crash → cancel window expires
→ SOS. Open `/ambulance` → Accept → triage → pick hospital. Open `/hospital` →
login (any role) → demo cases auto-seed → answer requests → admit → schemes.
Cross-app state syncs via localStorage in the same browser.

## Supabase backend (optional)

Migrations in `supabase/migrations/` create the schema, RLS policies, RPC
functions (`select_hospital`, `send_request`, `answer_request`,
`set_case_status`, `verify_patient`, `add_note`, `save_accident_record`,
`compute_eligibility`, `set_packet_status`) and realtime publication.
`supabase/seed.sql` seeds 6 Madurai hospitals, 5 ambulances, demo users.
Set `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` (see
`.env.example`) to switch RPC stubs to the real backend.
