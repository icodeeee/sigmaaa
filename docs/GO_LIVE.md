# Launch SIGMA on Vercel + Supabase

The code supports background Web Push for task assignments, delegation, comments,
status updates and timed reminders. This repository has not been deployed to your
Vercel account or connected to your production Supabase project automatically.

## 1. Create the production database

Run these SQL migrations in Supabase SQL Editor, in order:

1. supabase/migrations/0001_sigma_v2.sql
2. supabase/migrations/0002_admin_managed_companies.sql
3. supabase/migrations/0003_task_categories_and_hierarchy.sql
4. supabase/migrations/0004_background_push.sql

If the first three are already applied, run only the fourth.

Use the Supabase project's URL, public anon key and server-only service-role key.
Never expose the service-role key as a NEXT_PUBLIC variable. Direct device and
delivery writes are restricted to the server API.

The Rupali Homes demo currently lives in the local .sigma-data/db.json database.
It is not automatically copied to Supabase. After deployment, create the real
company from Set up company and create its employee accounts from Admin. Hosted
accounts will receive their own generated IDs. Do not publish shared demo passwords
as real employee credentials.

## 2. Generate deployment secrets

Use Node.js 22 for the development scripts.

~~~sh
npm install
npm run push:keys
~~~

This writes a private, ignored file at .sigma-data/production-push.env.
It does not overwrite an existing file. It contains a VAPID key pair, an
authentication secret and a cron secret. Fill in:

- VAPID_SUBJECT: a real contact email, for example mailto:admin@your-company.com.
- NEXT_PUBLIC_SITE_URL: your final HTTPS app address.
- NEXT_PUBLIC_SUPABASE_URL
- NEXT_PUBLIC_SUPABASE_ANON_KEY
- SUPABASE_SERVICE_ROLE_KEY

Copy every variable from that file into Vercel Project Settings → Environment
Variables → Production, then deploy/redeploy. Only the public VAPID key is sent
to the browser. Keep VAPID_PRIVATE_KEY and SIGMA_AUTH_SECRET stable across normal
deployments; rotating push keys requires devices to reconnect.

SIGMA_TIMEZONE defaults to Asia/Kolkata. Deadline times and quiet hours are
interpreted in this configured business timezone, independently of Vercel's UTC
runtime. Use the timezone matching your companies' schedule.

If NEXT_PUBLIC_SITE_URL is not known until the first Vercel deploy, deploy once,
set the resulting HTTPS production URL, then redeploy.

## 3. Enable the scheduler

The checked-in vercel.json invokes /api/cron/push once per minute. It performs
daily rollover, sends pending team alerts and due reminders, and retries
transient failures. CRON_SECRET is mandatory; requests without the matching
Authorization header are rejected. Vercel supplies that header automatically.

This schedule requires Vercel Pro or Enterprise. Hobby allows only daily cron
jobs, which cannot provide useful due-time reminders. If using another authenticated
scheduler, remove the crons entry from vercel.json and have that scheduler call
GET /api/cron/push every minute with Authorization: Bearer YOUR_CRON_SECRET.

See [Vercel cron limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)
and [scheduler authentication](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs).

Check Vercel's Cron Jobs logs for successful runs. Failed/unavailable subscriptions
are removed when the push provider returns 404/410. Delivery leases prevent
overlapping runs from sending the same alert concurrently; retries use a stable
notification tag/topic. A provider acceptance is not proof that the phone displayed
the message. Network/OS controls can still delay or suppress delivery.

## 4. Install on employees' devices

### iPhone / iPad

Requires iOS/iPadOS 16.4 or later for Web Push.

1. Open the live HTTPS address in Safari.
2. Open Share (it may be inside the Page Menu).
3. Choose Add to Home Screen.
4. Keep Open as Web App enabled if that option appears, then tap Add.
5. Launch SIGMA from its new Home Screen icon.
6. Sign in with the employee ID and password.
7. Open Profile → Enable notifications → Allow.
8. Check that Profile says Background notifications are on.

No App Store download or Apple Developer account is required for this web app.
Once enabled, notifications can appear in Notification Centre and on the lock
screen while the app is closed, subject to the device's notification and Focus
settings.

[Apple installation instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios)
and [WebKit push requirements](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

### Android

1. Open the live HTTPS address in Chrome.
2. Use the browser menu → Install app / Add to Home screen.
3. Open SIGMA, sign in, then Profile → Enable notifications → Allow.
4. Verify that browser/app notifications are enabled in Android settings.

## 5. Verify before inviting employees

~~~sh
npm test
npm run check
npm run readiness
npm run readiness -- --live
~~~

Readiness checks read .env.local for local verification; alternatively provide the
same variables through your shell. --live checks database tables and the deployed
push configuration without modifying production data. It never prints private keys.

Then test on an actual iPhone and Android phone:

1. Use Profile → Send test and confirm the server notification appears.
2. Close the app; assign a new task to that employee from another account.
3. Confirm the notification appears and tapping it opens the correct task.
4. Set a reminder 2–3 minutes ahead, close the app, and confirm delivery.
5. Complete the task and confirm follow-ups stop.
6. Sign out and verify that the shared device no longer shows the old account's
   private task text.

Quiet hours default to 22:00–07:00. Timed reminders are considered for up to two
hours after their due time, or four hours with smart follow-ups enabled.
Smart follow-ups are capped at two, with the user's configured interval.
Team inbox alerts expire after 24 hours and are skipped if read or no longer
visible under hierarchy permissions.

Keep the app connected to the live server for task creation and synchronization.
Offline app-shell installation alone does not provide server push.
