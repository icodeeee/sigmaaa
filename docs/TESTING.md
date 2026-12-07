# Testing SIGMA

This is a practical QA checklist for the local-first PWA. Automated unit tests are not included in v1; the build, type system, and the checklist below are the quality gate.

For notification checks, use a **production build** and a **real device** where possible:

```bash
npm run check
npm run start
```

Service workers and notifications are disabled in `next dev` by design.

---

## 1. Environment matrix

At minimum:

| Area | Values |
| --- | --- |
| Viewports | 390 × 844 (primary), 320 × 568 (short phone), 1440 × 900 (desktop) |
| Themes | Light, dark, system |
| Browsers | Chrome or Edge desktop, Android Chrome, iOS Safari 16.4+ |
| Install states | Browser tab, installed PWA |
| Network | Online, offline, flaky/reconnect |
| Notifications | Default, granted, denied, unsupported; quiet hours on/off |
| Data | Empty, seeded, overdue, recurring, imported backup |

Use a clean browser profile for first-run tests. To reset: DevTools → **Application → Storage → Clear site data**, then reload.

---

## 2. First run and onboarding

- [ ] On a fresh profile, the onboarding screen appears with the SIGMA mark and "Remember less. Do more."
- [ ] Name accepts text, Enter advances, and `Skip for now` completes onboarding without requesting notification permission.
- [ ] On desktop/Android with permission `default`, the reminders toggle is on by default. Completing onboarding requests permission once.
- [ ] On non-installed iOS Safari, the reminder toggle is disabled and explains that SIGMA must be installed first. No permission prompt appears.
- [ ] If permission is already `granted` or `denied`, the onboarding reminder choice is hidden.
- [ ] After finishing, the Home screen appears; reload keeps the name and completion state.
- [ ] The onboarding layout fits 320 × 568 with no horizontal scroll and the primary CTA visible without zooming.
- [ ] At 390 × 844 with safe-area simulation, the header and bottom actions are not clipped.

---

## 3. Tasks: create, edit, complete, delete

### Create

- [ ] Tap **+**. The sheet opens with the title focused and date defaulted to today.
- [ ] Quick choices work: Now, 15 min, 30 min, 1 hour, Tonight, Tomorrow, Custom.
- [ ] Choosing a time turns the reminder toggle on; clearing the time turns it off and disables it.
- [ ] Title is required; whitespace-only titles cannot be saved.
- [ ] Save shows a calm toast and the task appears in the correct list.
- [ ] Priority (high/medium/low) is reflected in the row indicator.
- [ ] The sheet content scrolls on a short screen; the save button remains reachable.

### Edit

- [ ] Tapping a task title opens the sheet prefilled with all values.
- [ ] Changing title, date, time, priority, repeat, or reminder saves and updates the row.
- [ ] Changing a task's schedule clears today's reminder/snooze/follow-up bookkeeping so the new time can fire.
- [ ] Editing an open task due today shows **Snooze today's reminder** with 15 min / 1 hr chips.
- [ ] Snooze writes the new time, closes the sheet, shows `Snoozed for 15 min`, and re-fires after the interval (or immediately if you move the system clock forward).
- [ ] Completed tasks do not show snooze controls.

### Complete and delete

- [ ] The checkbox toggles complete/incomplete with a visible check and strike-through.
- [ ] Progress count/percentage updates immediately; completing all tasks shows "All done for today. Nice."
- [ ] Completing a recurring task affects only that date; the next occurrence remains open.
- [ ] Delete asks for confirmation, then removes the task and its history.
- [ ] The list empty states are helpful and do not show stale counts.

---

## 4. Home, focus, streak, review

- [ ] Greeting matches the time of day and uses the first name.
- [ ] Today's progress matches the Tasks tab.
- [ ] **What matters today?** allows up to three tasks; a fourth choice is refused with a toast.
- [ ] Focus choices persist across reload and are scoped to the date.
- [ ] **Also today** shows the correct number of open, non-focus tasks.
- [ ] The daily quote is stable for the date and changes with the motivation style.
- [ ] A streak appears only at 2+ consecutive fully completed days. An unfinished today does not erase yesterday's streak.
- [ ] After 8 PM with tasks today, the evening review appears (dismissible for the day).
- [ ] Review **Move unfinished to tomorrow** moves only open one-time tasks and leaves repeating/completed tasks alone.
- [ ] Review **Delete unfinished** removes only open one-time tasks after confirmation.
- [ ] Overdue tasks from previous days appear in their own section and are not counted in today's progress.
- [ ] The iOS install tip appears only on non-installed iOS and can be dismissed permanently.

---

## 5. Tasks tab and calendar

- [ ] Filters switch between Today, Upcoming, Repeating, and Done.
- [ ] Upcoming is grouped chronologically by next occurrence.
- [ ] Repeating shows the next occurrence and correct repeat label (daily, weekdays, weekly, custom).
- [ ] Done shows completed tasks in reverse chronological order.
- [ ] Overdue tasks appear on the Today filter below the today list.
- [ ] Calendar starts on the current month and selects today.
- [ ] Previous/next month navigation works; **Today** returns to the current month.
- [ ] Days show completion state; future days do not show false completion.
- [ ] Selecting a day lists its tasks; adding a task from a day prefills that date.
- [ ] The grid does not overflow or create horizontal scrolling at 320 px.

---

## 6. Recurrence

Create one task per rule and verify:

- [ ] **Never:** appears only on its date; appears as overdue the next day if unfinished.
- [ ] **Daily:** appears every day from the start date; completion is per day.
- [ ] **Weekdays:** skips Saturday/Sunday.
- [ ] **Weekly:** repeats every 7 days from the start date.
- [ ] **Custom:** every N days/weeks, including N = 1.
- [ ] Editing the start date or rule recalculates future occurrences without losing past completions.
- [ ] Repeating tasks do not show up in Overdue (only one-time tasks do).

---

## 7. Notifications

Run these checks in the installed PWA or a production browser tab. Keep SIGMA open unless the test says otherwise.

### Permission states

- [ ] `default`: Settings shows **Enable notifications**; tapping prompts the browser.
- [ ] `granted`: Settings shows **Notifications are on** and **Send test**.
- [ ] `denied`: Settings explains how to unblock; no prompt is attempted.
- [ ] Unsupported browser: Settings says notifications are unavailable; the app remains usable.
- [ ] iOS non-installed: install guidance is shown instead of a permission prompt.

### Delivery and dedupe

- [ ] **Send test** shows a notification with the SIGMA icon/badge and opens the app when tapped.
- [ ] A task due in 1–2 minutes fires once, with title, "Was due at…", and Done / Snooze 15 min / Snooze 1 hr actions where supported.
- [ ] The notification tag is `sigma-task-<taskId>-<date>` (inspect via DevTools if needed).
- [ ] Reloading within two hours does not fire the same reminder again immediately.
- [ ] A reminder more than two hours stale does not fire on reload.
- [ ] A task with no time or reminders off never notifies.
- [ ] Completing a task cancels its pending reminder.
- [ ] Quiet hours suppress reminders and nudges. A due reminder still inside the two-hour freshness window fires after quiet hours end; older ones are skipped.

### Actions

- [ ] Notification **Done** marks the occurrence complete. Reopen/focus SIGMA and confirm the checkbox/progress updated without a reload.
- [ ] **Snooze 15 min** updates the task's snooze timestamp and re-notifies after 15 minutes.
- [ ] **Snooze 1 hr** behaves the same for 60 minutes.
- [ ] Snooze only affects the current occurrence.
- [ ] If actions are unsupported by the OS, tapping the notification opens SIGMA at the task context.

### Smart follow-ups

- [ ] With **Smart follow-ups** on, an incomplete task due 40+ minutes ago with `reminded` set 31+ minutes ago fires a follow-up with "Still pending. Do it now?"
- [ ] At most two follow-ups are sent; they stop four hours after the due time.
- [ ] Turning Smart follow-ups off stops additional nudges.
- [ ] Follow-ups are suppressed by quiet hours.

### Motivation

- [ ] Motivation is off by default. Enabling it does not fire an immediate notification.
- [ ] Nudges only occur between 9 AM and 9 PM local time.
- [ ] Low = max 1/day, 5-hour gap; Medium = max 3/day, 3-hour gap; High = max 5/day, 90-minute gap.
- [ ] A nudge appears only when at least one task is still open today.
- [ ] The body reports the correct pending count.
- [ ] Quiet hours suppress nudges.
- [ ] The daily quote in Settings matches the selected style.

> Optional DevTools setup: to test motivation immediately, set `meta.lastMotivationAt` to `Date.now() - 2 * 60 * 60 * 1000` and reload. The planner will deliver on the next tick. Clear site data afterward.

---

## 8. Settings and data

- [ ] Name edits commit on blur/Enter and persist.
- [ ] Theme switches light/dark/system immediately and survives reload without a flash.
- [ ] Theme choice updates the status-bar/browser theme color.
- [ ] Quiet-hours inputs accept valid times; overlapping/overnight windows work.
- [ ] Install section reflects installed vs. not installed and shows platform-correct guidance.
- [ ] Export downloads a JSON file with `app: "SIGMA"`, tasks, and settings.
- [ ] Import previews task/skipped counts; confirming replaces tasks and restores settings.
- [ ] Invalid JSON or a non-SIGMA file shows a clear error and changes nothing.
- [ ] An import with malformed task entries skips them and reports the count.
- [ ] Delete all tasks removes tasks/history/focus but keeps preferences; confirmation is required.
- [ ] Clearing site data and reloading returns to onboarding.

---

## 9. PWA and offline

### Install

- [ ] Production HTTPS (or localhost) shows the install affordance in Chrome/Edge.
- [ ] Android installs to the home screen and launches standalone.
- [ ] iOS Safari → Share → Add to Home Screen installs; launch has no browser chrome.
- [ ] Standalone launch respects safe areas and does not show a white flash in dark mode.
- [ ] Manifest icons render correctly (including maskable) and the app name is SIGMA.
- [ ] App shortcuts (`Add a task`, `Today's tasks`) open the right view.
- [ ] The manifest is served as `application/manifest+json`.
- [ ] The service worker controls the page after the first reload in production.

### Offline

- [ ] Load online once, then go offline and reload. The app shell and local tasks load.
- [ ] Directly open `/offline`; the offline page renders and can retry.
- [ ] Add/edit/complete a task offline; the UI updates.
- [ ] Return online; the task remains and syncs across open tabs via `BroadcastChannel`.
- [ ] Close and reopen the installed PWA offline; it still launches.
- [ ] Kill the network mid-navigation; a cached shell or the offline page appears instead of a browser error.

### Updates

- [ ] Deploy a new build, focus the app, and confirm the service worker updates.
- [ ] Bump `VERSION` in `public/sw.js` and confirm old caches are deleted on activation.
- [ ] After an update, local tasks are intact.

---

## 10. Accessibility and polish

- [ ] All interactive controls are reachable by keyboard; focus is visible.
- [ ] `N` opens the add sheet from anywhere outside inputs (desktop affordance).
- [ ] Sheets close with Escape and the close button; focus returns sensibly.
- [ ] Checkbox roles/labels announce complete/incomplete correctly.
- [ ] Toggles expose `role="switch"` and `aria-checked`.
- [ ] Color contrast is sufficient in light and dark themes, including `high` priority text.
- [ ] `prefers-reduced-motion` disables meaningful animation.
- [ ] No horizontal scroll at 320, 390, or 430 px.
- [ ] No layout shift when the keyboard opens; title input remains visible.
- [ ] Toasts are announced/visible and do not stack indefinitely.
- [ ] Screen-reader traversal of Home, Tasks, Calendar, and Settings is logical.

---

## 11. Regression checklist before each release

1. `npm run check`
2. Onboarding → add task → reminder → complete → reload
3. Edit/delete → recurrence → overdue → evening review
4. Offline reload → install → standalone launch
5. Export → delete all → import
6. Notification test on a real phone
7. Check the production `/sw.js` and manifest headers
8. Verify no console errors and no stale service worker

If a notification test fails only when the app is closed or the screen is locked, that is the documented platform limitation — not a regression. Document actual delivery behavior per device if you rely on it.
