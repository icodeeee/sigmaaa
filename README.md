# SIGMA

**Remember less. Do more.**

A mobile-first company task and accountability app built with Next.js, React, TypeScript and Tailwind. The interface keeps its near-black/white palette, lime accents, rounded sheets and compact task rows.

## Company model

Each company has an isolated workspace. Setting up a company creates its first admin. Employees do not self-register or join existing companies with invite codes.

1. Choose **Set up company**, enter company details and create the first admin account.
2. Open **Admin → Teams** to create or edit departments, teams and team leads.
3. Use **Admin → Create employee** to set a name, email, initial password, role, team, manager and assignment permissions.
4. The confirmation displays a permanent, generated **SG-xxxxx** login ID. Share that ID and the chosen password through the company's private onboarding channel.
5. Employees sign in with their ID (or work email) and password. They land on **My work** and use the task features allowed by their role.
6. Admins can edit employee roles, reporting lines and permissions. The last company admin cannot be demoted, and reporting lines cannot form cycles.

The admin panel is separate from employees' Team view. Permission checks run in the server API; hiding admin controls is not the authorization boundary. Company/team/manager references are validated against the authenticated company.

Login IDs are globally generated and immutable; custom company-specific usernames, account deactivation, password recovery, billing and a vendor-wide company management console are not included.

## Task visibility

Reporting lines determine visibility: company admins see company work; each manager can see tasks currently owned by their direct and indirect reports. Employees cannot browse tasks currently owned by their superiors, even if they previously created or handed off that task. A task assigned downward remains visible to its current owner. Unrelated peers have no general workload access; explicitly shared peer tasks remain visible to their participants.

Open **Team → Team tasks** for a reporting overview, or **People & Load** for yourself and your reports. The assignment directory can still include permitted managers, but their workload is marked private. Hidden tasks' comments, events and notifications are omitted from employee snapshots.

## Task workflow

- **Category backgrounds:** Calls use a faint phone photograph, meetings a conference room, and general work a desk. Titles are classified automatically (for example, “Calling Shyam Mishra” → Call). Open the task form to override the category, or return it to Auto. Existing tasks receive automatic artwork without migration of their individual records.
- **Quick capture:** type in the input on My work and press Enter. Defaults to yourself, today, no fixed time, medium priority and no repeat.
- Natural date/time phrases such as “Send report tomorrow at 3pm” appear in the preview and apply when saved. Mentioning a person's name does not automatically assign them.
- Select an owner directly in quick capture, or use **+ / Full form** for the compact task sheet. Full form carries the current quick-entry title and owner.
- The task sheet initially shows title, owner, and due date. **More options** reveals priority, notes, recurring schedules, reminders and additional time presets.
- **My work** combines personal and assigned tasks, grouped into Needs response, Overdue, Today and upcoming dates. All open is the default; Today, Upcoming, Repeating and Completed filters are available.
- **Assigned by me** tracks tasks created or handed off by you that another person currently owns.
- **Assign** on a task row opens one searchable owner picker with an optional note and a single confirmation button.
- Assignment keeps the task's permanent ID and audit trail. Conflict resolution can schedule and assign in one server mutation.
- Home's focus/swipe experience, Team workload, History, reminders and PWA installation remain available.

## Local development

Requires Node.js 22.

~~~sh
npm install
npm run dev -- --port 3001
~~~

Open <http://localhost:3001/>.

Without Supabase configuration the server uses .sigma-data/db.json. It includes a demo company with switchable personas in development. Demo accounts use the password sigma123; real admin-created accounts require a chosen password of at least 8 characters. Demo switching is disabled in production.

The file adapter is suitable for local development or a single persistent server process. It is not shared storage for multiple instances or ephemeral/serverless hosting.

## Checks

~~~sh
npm test
npm run check
~~~

The automated service tests use a disposable database. They cover company setup, employee ID login, provisioning permissions, reporting cycles, last-admin protection, task creation/assignment, cross-company isolation, role demotion and team editing. They never mutate the developer's workspace database.

## Production configuration

For a hosted multi-company installation:

1. Follow [the Vercel + Supabase launch guide](docs/GO_LIVE.md). Apply supabase/migrations/0001_sigma_v2.sql, 0002_admin_managed_companies.sql , 0003_task_categories_and_hierarchy.sql and 0004_background_push.sql to your Supabase project.
2. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and server-only SUPABASE_SERVICE_ROLE_KEY.
3. Set a random SIGMA_AUTH_SECRET (32+ characters recommended). Production refuses the development fallback secret.
4. Deploy the Next.js server over HTTPS. The service-role key must never be exposed to browser code.
5. Verify onboarding, employee creation and company isolation against the connected Supabase instance before inviting customer companies.

The second migration removes direct client mutation privileges on company/task tables. Writes go through the server API so authenticated clients cannot bypass role and company checks by calling PostgREST directly. Existing RLS policies continue to govern reads; personal preferences retain self-only policies. Device bindings and push delivery state are managed through the authenticated server API.

No Supabase project is provisioned or migrated automatically by this repository. Supabase service calls are implemented, but local checks do not substitute for testing a configured production project.

Copy .env.example for all available configuration, including the canonical site URL, cron protection and optional push configuration.

## Reminders and offline use

Background Web Push supports installed iPhone apps (iOS 16.4+) and supported Android browsers when VAPID keys, Supabase and the scheduler are configured. Profile shows whether this device is actually connected; permission alone does not mean background delivery is active. The server sends assignments and due-time reminders even when the app is closed, subject to network and OS controls. Local reminders remain a fallback while the app is running. See [installation and real-device validation](docs/GO_LIVE.md).

Older deployment/testing notes in docs/ describe the earlier personal-task version; the company account and deployment model above takes precedence.
