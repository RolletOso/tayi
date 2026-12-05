# Tayi admin setup

The private control panel is available at \`/admin\`. It uses Supabase Auth and the \`public.admin_users\` allow-list. The browser app only uses the Supabase publishable key; never add a service-role or secret key to Vercel's \`VITE_*\` variables.

## One-time database setup

1. Confirm the core schema in \`supabase/schema.sql\` and \`supabase/seed.sql\` has been applied to the Tayi Supabase project.
2. Run \`supabase/admin.sql\` in the Supabase SQL Editor. It adds an administrator allow-list and grants management access only to listed administrator accounts.
3. In Supabase Dashboard → Authentication → Users, create your administrator user with a strong password. Disable public sign-up if the project does not need it.
4. Copy the user's UUID and run:
   \`\`\`sql
   insert into public.admin_users (user_id) values ('YOUR-AUTH-USER-UUID');
   \`\`\`
5. Add \`VITE_SUPABASE_URL\` and \`VITE_SUPABASE_PUBLISHABLE_KEY\` to the Vercel project environment variables, then redeploy.

## Admin features

- Manage cities and transport vehicle types.
- Add, edit, publish/hide and delete places, stops, route connections and fares.
- Connect familiar places to their nearest transport stops.
- Review and approve/reject community reports.
- View record counts and search existing records.

Changes are saved to Supabase. The public rider app currently uses the sample data in \`src/data.ts\`; it needs a separate integration change before dashboard edits automatically appear in rider search. Community reports submitted by the current browser preview remain local until the rider app is connected to Supabase.

## Access and security

Only a user whose UUID is in \`public.admin_users\` can manage records. Row-level security enforces this in the database, not just in the dashboard UI. Use a distinct administrator password and do not share the account.
