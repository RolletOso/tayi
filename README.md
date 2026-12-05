# Tayi

**Local transport guide for Nigerian cities.** Tayi helps people plan journeys using everyday landmarks, informal transport connections and community-reported fares.

> People move better when local knowledge is shared.

## Current build

The rider planner loads approved places, aliases, stops, route connections, vehicle types and fares directly from Supabase. It resolves familiar place names to linked transport stops, finds multi-leg journeys, displays route instructions, and shows when a fare or travel time is not yet published. Community fare submissions are sent to the database as pending reports for admin review.

When the Supabase environment variables are not configured, the app uses the original Port Harcourt demonstration network and labels it as sample data. Those sample routes, times and fares have not been field-verified and must not be relied on as current fares or verified travel advice.

## Run locally

Requirements: Node.js 22+ and npm.

- npm install
- npm run dev
- npm run build

## Backend

The \`supabase\` folder contains the initial relational schema and seed. The rider app still runs in preview mode: saved trips and fare reports remain in this browser until the rider experience is connected to Supabase. Set \`VITE_SUPABASE_URL\` and \`VITE_SUPABASE_PUBLISHABLE_KEY\` in \`.env.local\` when ready. Never expose a service-role key or secret key in browser code.

## Admin dashboard

A secure admin control panel is available at \`/admin\`. See [ADMIN-SETUP.md](ADMIN-SETUP.md) for the one-time Supabase Auth and administrator allow-list setup. Administrators can manage vehicle types, places and aliases, stops, place-stop links, route connections and fares, and review community reports.

**Note:** Admin updates are saved in Supabase, but the public rider journey planner still reads the sample data in \`src/data.ts\`. A separate rider-data integration is required before admin changes appear in public route searches.

## Vehicle categories

| Vehicle | Typical capacity |
| --- | ---: |
| Keke (tricycle) | 4–5 |
| Keke Bus | 8 |
| Normal Bus | 14–18 |
| Coaster Bus | 23–30 |

## Principles

- Search places and landmarks, not only stop names.
- Route search must not depend on every fare being known.
- A missing fare is different from a missing connection.
- Community reports stay pending until approved.
- Never show exact addresses or raw coordinates to riders.
- Keep city datasets separate from app logic.

Application source: MIT. Community transport dataset: intended for ODbL 1.0; see DATA-LICENSE.md.
