# Tayi

**Local transport guide for Nigerian cities.** Tayi helps people plan journeys using everyday landmarks, informal transport connections and community-reported fares.

> People move better when local knowledge is shared.

## Rider app

The rider planner reads approved places, aliases, stops, route connections, vehicle types and fares directly from the live Supabase database. It resolves familiar place names to linked transport stops, finds multi-leg journeys, and shows route instructions and fare estimates.

The rider app uses the live database only. If Supabase is unavailable, it displays a connection message rather than falling back to a demonstration network. Saved trips are not part of the rider experience.

The initial Port Harcourt guide was seeded from the project's starter route information. It is editable by the Tayi administrator. Route descriptions, travel times and fares can change and should be checked against current local conditions. Fares without a confirmation date are shown as guide estimates that may vary.

Community fare reports are stored as pending submissions. An administrator reviews each report and updates published fare information where appropriate; submissions do not change public fares automatically.

## Run locally

Requirements: Node.js 22+ and npm.

- `npm install`
- `npm run dev`
- `npm run build`

## Backend

The `supabase` folder contains the relational schema and the Port Harcourt starter network seed. The rider app reads approved records using the Supabase publishable key and row-level security. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local` for local development. Never expose a service-role key or secret key in browser code.

## Admin dashboard

A secure admin control panel is available at `/admin`. Sign in with the administrator's Supabase Auth account from any device. The same account can be used on a phone, tablet or computer. See [ADMIN-SETUP.md](ADMIN-SETUP.md) for setup instructions.

Administrators can manage vehicle types, places and aliases, stops, place-stop links, route connections and fares, and review community reports. Approved admin changes are loaded by the public rider planner from Supabase.

## Vehicle categories

| Vehicle | Typical capacity |
| --- | ---: |
| Keke (tricycle) | 4–5 |
| Keke Bus | 8 |
| Normal Bus | 14–18 |
| Coaster Bus | 23–30 |

## Principles

- Search places and landmarks, not only stop names.
- A missing fare is different from a missing connection.
- Route times and fares are guide information and may change; riders should confirm before boarding.
- Community reports stay pending until an administrator reviews them.
- Never show exact addresses or raw coordinates to riders.
- Keep city datasets separate from app logic.

Application source: MIT. Community transport dataset: intended for ODbL 1.0; see DATA-LICENSE.md.
