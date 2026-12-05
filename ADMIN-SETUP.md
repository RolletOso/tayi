# Tayi admin setup

The private control panel is available at \`/admin\`. It uses Supabase Auth and the \`public.admin_users\` allow-list. The browser app only uses the Supabase publishable key; never add a service-role or secret key to Vercel's \`VITE_*\` variables.

## One-time setup

The Tayi Supabase project already has the core transport tables and administrator allow-list migration.

1. In Supabase Dashboard → Authentication → Users, create your administrator user with a strong password. Disable public sign-up if the project does not need it.
2. Copy the user's UUID and run this in the SQL Editor:
   \`\`\`sql
   insert into public.admin_users (user_id) values ('YOUR-AUTH-USER-UUID');
   \`\`\`
3. Add \`VITE_SUPABASE_URL\` and \`VITE_SUPABASE_PUBLISHABLE_KEY\` to the Vercel project environment variables, then redeploy.
4. Open \`/admin\` and sign in.

## Admin features

- Add, edit and delete vehicle types, places, transport stops, place-to-stop links, route connections and fares.
- Add search aliases for familiar places.
- Mark places, stops, route connections and fares approved or pending.
- Review and approve/reject community reports.
- View record counts and search existing records.

Admin updates are saved to Supabase. The public rider journey planner currently reads the sample data in \`src/data.ts\`; dashboard changes will not automatically appear in public route searches until the rider experience is connected to the live database. Reports submitted by the current browser preview remain local until the rider app is connected to Supabase.

## Access and security

Only users whose UUIDs are in \`public.admin_users\` can manage operational records. Row-level security enforces this in the database, not just in the dashboard UI. Use a distinct administrator password and do not share the account. The database migration moves the security-definer authorization helper into a non-exposed \`private\` schema.
