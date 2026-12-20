# SafeDrive — Golden Hour Response Platform

Road Safety Hackathon 2027 (IIT Madras CoERS, Theme 3: Emergency Care).

Post-crash response, end to end: automatic crash detection → SOS → ambulance
dispatch in timed broadcast waves → Time-Dependent Cost hospital routing with
dynamic re-planning → hospital pre-admission → trauma-team request inbox →
case workflow, accident record and scheme packet filing.

All four apps run on a **client-side dummy backend** (localStorage with
same-origin live sync) — no Supabase, no paid APIs, no API keys needed.

## Structure

pnpm monorepo — four isolated Next.js 14 apps + one shared package:

| App | Path (gateway) | Purpose |
|---|---|---|
| `apps/user` | `/user` | Citizen PWA (installable): always-on crash detection while driving, 30 s / 60 s cancel countdown (10 s only with `?debug=1`), manual SOS, mock 112 call in demo mode, bystander accident report (C3, pending verification) + road-issue reports, offline queue, incident reporting, first aid, emergency profile |
| `apps/ambulance` | `/ambulance` | Light driver console: broadcast offers with slide-to-accept (plus a **Simulate crash alert** demo button), reference-only live map with hazard zones, two-leg ETA (time + distance to scene, then to hospital, traffic condition), TDC hospital ranking with Tier 1/2 capability tiers, dynamic re-planning, Patient Care Report (versioned), hospital requests |
| `apps/hospital` | `/hospital` | Read-only information portal: **Incoming** board with live ETA, latest care report, vitals/shock index, requested resources and preparation checklist; **Overview** with facility readiness (CT/OT/Blood/ICU/ventilators), doctors on duty and caseload — no data entry or status updates |
| `apps/control` | `/control` | Control room: live map, bystander verification queue, phone-call incident intake (C4), unit assign/reassign, hazard zones, reports queue, analytics, demo reset; sole writer of broadcast wave advances |
| `packages/shared` | — | Types, seed data, localStorage DB, dummy RPC contract, routing/replan/severity/eligibility/heartbeat engines, PDF builders, UI kit, map, PWA helpers |
| `scripts/` | — | Same-origin gateway + dev runner, PWA icon generator |
| `tests/` | — | Vitest setup (in-memory storage shim) |

## Run

```bash
pnpm install
pnpm dev        # 4 apps + same-origin gateway → http://localhost:3000
```

`pnpm dev` starts each app with `SETU_BASE_PATH=/<app>` and a tiny zero-dependency
gateway on **http://localhost:3000**:

- http://localhost:3000/user
- http://localhost:3000/ambulance
- http://localhost:3000/hospital
- http://localhost:3000/control
- http://localhost:3000/ → redirects to `/user`

Same-origin is what makes live cross-app sync work: open the four pages in
four tabs/windows and changes in one appear instantly in the others
(`localStorage` + `storage`/custom events).

The gateway proxies HTTP and WebSocket upgrades per prefix; Next.js HMR works
through it — editing a source file hot-reloads the page on `:3000` without a
full page reload (verified; editing while the react-leaflet Route tab is open
can need a manual refresh).

Prefer separate ports? `pnpm dev:apps` runs the four apps directly on
3001–3004 (`pnpm --filter @setu/user dev`, etc.). Cross-app sync then only
works within the same origin (same port), so the gateway is recommended.

Production build: `pnpm build` then `pnpm start` in each app (or the gateway +
`next start` on each port).

## Demo accounts

Password for every account: **`demo1234`** (login screens have quick-fill
chips for each demo account).

| App | Account | Notes |
|---|---|---|
| Citizen | `arun@safedrive.demo` | Full profile — O+, vehicle, insurance, relative |
| Citizen | `meena@safedrive.demo` | Sparse profile |
| Citizen | `vikram@safedrive.demo` | Full profile |
| Ambulance | `driver1@safedrive.demo` … `driver5@safedrive.demo` | Units AMB-101 … AMB-105 (AMB-105 is offline) |
| Hospital | `h1.staff@safedrive.demo` … `h6.staff@safedrive.demo` | Map to hospitals h1–h6; h1/h2/h3 pre-seeded with demo cases |
| Control | `control@safedrive.demo` | Control Room Admin |

Hospital login also offers a staff-role chip (Doctor / Nurse / Billing / Admin)
that drives UI permissions in the demo (billing → schemes + read-only patient,
Readiness tab hidden; nurse/doctor → clinical; admin → all).

## 2-minute demo script

Open the four URLs in four tabs/windows on **one browser** (sync is same-origin
`localStorage`, so one browser profile only). Use different accounts per app —
each app has its own session, but two tabs of the *same* app share its session.
The script starts with the **bystander path (C3)**, then the phone-call path
(C4), then the crew/hospital flow.

1. **Citizen — bystander report** (`/user`, any account or sign in as
   `arun@safedrive.demo`): **Report** tab is split into *Report accident*
   (emergency) and *Road issue* (non-emergency). Under **Report accident**,
   attach a photo (required), confirm the GPS pin, optionally add a note and
   phone (profile phone prefilled; a guest number needs the demo OTP `123456`).
   Submit → the incident is created as **Pending verification** and is *not*
   broadcast yet. "My accident reports" shows the status page
   (Verifying → Confirmed → On the way → Good Samaritan receipt).
2. **Control — verify & dispatch** (`/control`, `control@safedrive.demo`): the
   **Verification queue** sits at the top of Ops with the photo, map pin,
   reporter phone, live wait timer (red after 60 s, escalated after 120 s) and
   a duplicate badge when another open incident is within 150 m / 3 min.
   Actions: **Call reporter** (mock call log), **Confirm & dispatch** (wave 1
   goes out in the same moment), **Reject** (with reason), **Merge**, or —
   after marking the call unanswered — **Dispatch unverified** (reason
   required, flagged in audit). Golden Hour runs from report time; verification
   time shows up in Analytics → Avg verification.
3. **Citizen — phone call path (C4)**: on Control, tap **Phone incident**,
   enter the caller phone and pick/search the location — dispatch is
   immediate (the operator is the verifier; source = `phone_call`).
4. **Citizen — auto/manual SOS (C1/C2)**: `?debug=1` reveals *Simulate crash*
   and uses a 10 s countdown; let it expire → dispatch immediately, no
   verification. Manual **SOS** sends immediately too. `Call 112` keeps the
   mock call dialog in demo mode.
5. **Ambulance** (`/ambulance`, `driver1@safedrive.demo`): driver1 starts with a
   pre-seeded mission (`inc-8f3a21`, Dispatched, destination Govt. Rajaji
   Hospital). A new incident is broadcast in waves of 3 to the nearest idle
   units — log in as whichever unit receives the offer (e.g.
   `driver2@safedrive.demo`) to see the full-screen CRASH ALERT with its 45 s
   countdown. Slide to accept (keyboard `Enter` / `ArrowRight` also works).
   **Route** is reference-only: scene pin, hospital pin, route line, distance
   and ETA — no turn-by-turn. Hazard zones (seeded festival, road work, heavy
   traffic + the old closure as a blocked zone) render as shaded circles;
   **Flag hazard here** submits a pending zone for Control approval.
   **Patient Care** (unified Triage + MIST): one-tap form under 60 s — patient
   name/age/sex, AVPU, airway, breathing, bleeding, HR/SBP/SpO2 with auto
   shock index and severity, injury chips, mechanism, treatment en route,
   "Assessed by". Required resources are suggested for one-tap confirm, then
   **Send report to hospital**. Later edits send as version 2, 3…
6. **Hospital** (`/hospital`, `h1.staff@safedrive.demo`): information-only
   portal. **Incoming** shows each case with ETA, the latest care report,
   vitals/shock index, requested resources and a preparation checklist derived
   from the report — staff observe and prepare, no forms or status buttons.
   **Overview** shows facility readiness (trauma level, CT/OT/Blood/ICU beds/
   ventilators, heartbeat status), doctors on duty and the caseload. The
   60 s heartbeat still pings so routing sees the hospital as online.
7. **Control** (`/control`, `control@safedrive.demo`): live map with incidents,
   units, hospital readiness and hazard zones (create/edit/expire; citizen
   road reports can be **Promoted to zone** from the Reports tab). Selecting
   an incident shows the Golden Hour ring, timeline, offers, requests,
   packets, notifications and audit trail; assign/reassign units, add a
   unit, **Next wave**, no-accept flag, citizen report queue, **Analytics**
   (incl. Avg verification) and **Reset demo data**.

Timers and waves: offer expiry (45 s), the "No unit accepted" flag (60 s) and
the urgent-request flag (90 s) are all derived from stored timestamps on read
— nothing depends on a background timer to flip a flag. Only **Control** writes
wave advances: its page polls `expireOffers` every 4 s while open. With no
Control tab open, offers still stop being acceptable at the 45 s timestamp and
the ambulance card disappears on its own clock, but the stored wave stays put —
reopen Control and within a few seconds it marks the wave expired, advances to
the next wave (up to 4) or leaves it empty, and the incident shows "No unit".
Declining every offer in a wave still advances the wave immediately (driven by
the decline action, not a timer).

## What's implemented (spec coverage)

- **Shared engines** (`packages/shared/src`): Time-Dependent Cost router
  (`routing/tdc.ts`) with hard exclusions (>40 km, stale heartbeat, critical +
  PHC, critical + 0 ICU, critical + missing required specialty, blocked hazard
  zones), advisory/slow hazard-zone penalties, road-condition and readiness
  penalties, traffic factor, Golden Hour warnings, capability-first Tier 1/2
  hospital ranking (Tier 2 lists the missing capabilities), fallback nearest
  facility; heartbeat freshness (`isHeartbeatFresh`)
  computed on read; re-planner with hysteresis (`routing/replanner.ts`:
  auto-switch when invalid, suggest ≥ 4 min gain, 20 s cooldown); crash
  severity estimator (`severity.ts`); data-driven scheme eligibility
  (`schemes.ts`); audit-logged, event-emitting, idempotent dummy RPC (`rpc.ts`)
  including `hospitalHeartbeat`, `updateHospitalReadiness`, `setDoctorCount`;
  offline action queue (`offline.ts`); accident-record + scheme-packet PDF
  builders (`pdf.ts`, pdf-lib).
- **Citizen (U1–U9)**: role-gated login, emergency profile with completeness
  ring and up to 5 relatives, per-account SOS cancel window (30 s or 60 s;
  manual SOS sends immediately), always-on crash detection (GPS speed +
  accelerometer + speeding alert — no toggle; auto-notifies the department),
  full-screen cancel countdown (10 s only with
  `?debug=1`), auto + manual SOS escalation, escalation snapshot (last 4 of
  Aadhaar only), live status, mock Call 112 dialog outside production, offline
  queue, bystander **Report accident** flow (photo required, GPS, guest phone
  with demo OTP `123456`, status page through verification → dispatch →
  Good Samaritan receipt) and non-emergency **Road issue** reports that feed
  hazard zones, first aid guide, PWA manifest + service worker + icons.
- **Ambulance (A1–A10)**: light theme, availability toggle, 45 s offer alert
  with slide-to-accept/decline, map-first route view, TDC top-3 + nearby
  list, Golden Hour strip, dynamic re-planning (suggest / auto-switch /
  routing invalidated — re-ranks live when Readiness or requests change),
  phase buttons, unified **Patient Care Report** (one-tap AVPU/airway/
  breathing/bleeding/HR/SBP/SpO2 → shock index, injury + mechanism +
  treatment chips, suggested required resources, "Assessed by", versioned
  send to hospital), reference-only map with hazard zones + "Flag hazard
  here", offline QR trauma passport, hospital resource requests, live request
  statuses + ready checklist, simulated movement.
- **Hospital (H1–H6)**: phone-first portal, live **Readiness** (CT scan / OT /
  Blood bank / PM-RAHAT toggles, ICU bed and ventilator steppers, doctors on
  duty per specialty; auto heartbeat every 60 s while open, on tab focus and a
  manual *Send heartbeat* when offline; Offline after 5 min computed on read;
  confirm dialog listing affected critical en-route patients before reducing a
  critical capability; changes re-rank ambulance routing live), incoming board
  with ETA/trauma/standby banners + care report panel (latest version,
  history, requested resources, preparation checklist), request inbox
  (Accept / Ready / Cannot-do
  with reason, urgent flag after 90 s), patient verification (QR scan or manual
  ID), case pipeline, PHC transfer gate, notes, documents, accident record with
  autofill from the imported care report/lock/addenda + PDF, scheme packets +
  PDFs, keyboard shortcuts
  (`Alt+1..5` tabs, `n` new note, `Esc` closes modals).
- **Control (C1–C8)**: live map with layers, incident detail (Golden Hour
  ring, timeline, offers with timed-out ones shown as Expired on read,
  requests, packets, notifications, audits, verification/reporter detail),
  **verification queue** for bystander reports (photo, pin, reporter phone,
  60 s red / 120 s escalation timers, 150 m / 3 min duplicate badge, call /
  confirm-and-dispatch / reject / merge / dispatch-unverified-with-reason,
  mock call log), **phone-call incident intake** (C4, immediate dispatch,
  `phone_call` source), unit assign/reassign, add unit,
  broadcast waves (sole writer of wave advances, 4 s poll while open),
  no-accept flag, **hazard zones** (create/edit/expire, promote citizen road
  reports, driver-flagged pending zones), citizen report queue, analytics
  dashboard (incl. avg verification time), reset demo data.

Deliberately out of scope per problem statement: vehicle-class selectors,
simulated dead-zone/SMS-decoder/traffic-rule tools, landing pages, role
switchers across apps, AI diagnosis, full Aadhaar storage, real government
API calls, paid APIs. Government scheme lookups are clearly badged
"Sandbox / Mock Govt API".

## Tests

```bash
pnpm test
```

Vitest (`packages/shared/src/__tests__/core.test.ts` + `alignment.test.ts`,
39 tests) covers
severity estimation, routing-config timers (45 s offer window, 60 s no-accept
flag, 90 s urgent flag, 60 s heartbeat interval, 5 min stale threshold), TDC
ranking/exclusions/penalties/Golden Hour, heartbeat freshness computed on read
(60 s pings stay online; >5 min goes Offline and excludes from TDC), re-planner
hysteresis, scheme eligibility, the RPC contract (idempotency, broadcast
waves, accept races, offer expiry, decline-all wave advance, routing
invalidation, readiness updates + doctor counts re-ranking TDC live and
invalidating critical en-route cases, status machines, case/incident sync,
hospital changes, packets, accident record autofill/lock/addenda, control
actions, care report versions + admission import, bystander verification +
phone-call intake, hazard-zone routing, seeding) and PDF generation.

## Deploying

**Any Node host**: `pnpm install && pnpm build`, then run each app with its
`start` script (`next start -p 3001` etc.) behind a reverse proxy that maps
`/user`, `/ambulance`, `/hospital`, `/control` to the four ports (the same
mapping `scripts/gateway.mjs` performs locally; build with `SETU_BASE_PATH=/user`
etc., or route each app on its own subdomain without a base path).

**Vercel — multi-zone, single origin (recommended)**: create 4 projects from
this repo, one per app. `apps/user` owns `/` and rewrites `/ambulance`,
`/hospital` and `/control` to the other three deployment origins, so the
browser still sees **one origin** and cross-app live sync keeps working.

| Project | Root directory | Env vars |
|---|---|---|
| setu112-user | `apps/user` | `AMBULANCE_ORIGIN=https://<setu112-ambulance>.vercel.app`, `HOSPITAL_ORIGIN=https://<setu112-hospital>.vercel.app`, `CONTROL_ORIGIN=https://<setu112-control>.vercel.app` |
| setu112-ambulance | `apps/ambulance` | `SETU_BASE_PATH=/ambulance` |
| setu112-hospital | `apps/hospital` | `SETU_BASE_PATH=/hospital` |
| setu112-control | `apps/control` | `SETU_BASE_PATH=/control` |

Leave `SETU_BASE_PATH` unset for setu112-user. The rewrites are read from
`apps/user/next.config.mjs` at build time, so set the origins before the first
build (or redeploy after adding them).

**Vercel — 4 standalone projects (simplest)**: same table without base paths
or origins. Each app then lives on its own origin, which means **no live sync
between apps** — fine for showing one app at a time, not for the demo script.

**Important for both Vercel setups and any multi-device test: sync works only
within one browser.** State lives in `localStorage` and propagates via
`storage` events, which are scoped to one browser profile on one origin
(`localhost:3000` locally, the single Vercel origin in multi-zone mode). Two
different browsers, devices or incognito windows each get their own isolated
copy of the data — the README demo script therefore uses four tabs/windows of
the same browser.

**Demo call flag**: production builds (`pnpm build` / `next start` / Vercel)
render a real `tel:112` link by default. For a demo deploy where no call
should ever be dialled, set `NEXT_PUBLIC_SETU_DEMO_CALL=1` on the user project
(or build) to keep the mock call dialog instead. In dev (`pnpm dev`) demo mode
is on by default; `NEXT_PUBLIC_SETU_DEMO_CALL=0` forces the real link.

## Notes

- Data lives in `localStorage` under `setu112_*` keys; **Reset demo data** in
  Control → Analytics restores seeds. Clearing site data has the same effect.
- PWA icons are generated by `pnpm icons` (`scripts/make-icons.mjs`).
- `?debug=1` on the citizen app reveals the hidden *Simulate crash* button and
  switches the cancel countdown to 10 s for testing; without it the countdown
  uses the account's 30 s / 60 s setting (Profile → SOS cancel window).
- Hospital heartbeats: each hospital portal sends a heartbeat on sign-in, every
  60 s while open, when the tab becomes visible, and via *Send heartbeat* when
  offline. Freshness is computed on read — a hospital is **Offline** (and
  excluded from TDC routing) once its last heartbeat is older than 5 min. Seeds
  mark h6 stale; h1–h5 start fresh at seed time, so in a long demo they go
  offline about 5 min after the page was seeded unless their hospital portal is
  open (Reset demo data re-seeds fresh timestamps). Control's map shows the
  live online count.
- Timers: 45 s offer window, 60 s no-accept flag and 90 s urgent-request flag
  are derived from stored timestamps when rendered/validated. Only the Control
  app writes wave advances (`expireOffers`, every 4 s while open); declining
  all offers in a wave advances immediately from that action.
- The legacy `supabase/` folder and `packages/shared/src/supabase.ts` remain
  for reference only; nothing imports Supabase at runtime in dummy mode.
