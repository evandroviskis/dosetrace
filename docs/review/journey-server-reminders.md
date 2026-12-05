# Journey review — server-sent iPhone reminders (AD-87 B, docs/specs/server-reminders.md)

- date: 2026-12-05, before building (CLAUDE.md: substantive flow change). Brief, by the builder; the
  independent pass belongs to dt-council before the build.
- intent: a person still taking something keeps getting reminders on iPhone however long the app stays
  closed; the server only adds after the phone's own window, never removes, never sends twice.

## What may already have happened before the person "opens" this feature

| # | Real situation | What the design does | Verdict |
|---|---|---|---|
| J1 | Updated to 1.3.2 by iOS auto-update and has not opened the app since. | No report yet, so the server sends nothing (SR-1). Same as today; covered from the first open. | accepted gap (nothing can be planned without a report) |
| J2 | Opened 1.3.2 while offline (plane, no signal). | Report waits for the next resync; the AD-87 A sentence stays on the last local reminder because the server is not confirmed (SR-17). | covered |
| J3 | Created a protocol offline and never synced before going quiet. | The server does not know it (no row): only the phone's 10 days. | accepted gap — noted for the founder; nothing to build |
| J4 | Changed the reminder time offline, then stopped opening the app. | The server uses the old time after the window until the edit syncs. The phone's window (10 days) almost always outlasts the offline period. | accepted |
| J5 | Travelled to another time zone without opening the app. | The server uses the last reported zone; the phone's local reminders are absolute instants planned in that same zone — same behaviour on both sides (SR-12). | parity |
| J6 | Revoked notifications in iOS Settings without opening the app. | The server keeps sending; iOS drops them silently. At the next open the report says "denied" and sends stop (SR-16). | harmless |
| J7 | Deleted the app without signing out. | Expo/Apple answer DeviceNotRegistered → token and report deleted (SR-15). | covered |
| J8 | Signed in on a new phone (A-119). | The old phone's token goes with the takeover (OD-16) → its report cascades away; the server also checks the account's active device. | covered |
| J9 | Persistent reminders on, ignored the server reminder. | +5/+10 repeats from the server while the slot is not handled; never a pile: one item per slot per run, latest due (SR-14). | covered |
| J10 | A finite course ends while the app is closed. | dueDateKeys stops at schedule_total on the server too (SR-6, generated copy). | covered |
| J11 | Premium ended while the app was closed; reality check still open. | RevenueCat read on the server → grace week / free days / locked, same rule as the phone (SR-11). Unknown answer → keep the plan (as the phone). | covered |
| J12 | Answered a server reminder with Mark complete. | iOS opens the app (category), the action reads origId from the data, logs that slot, resync, report moves "planned until" → server stops for that period (SR-5, SR-10). | covered |
| J13 | Logged the dose in the app while offline, did not reopen. | The server cannot see the Taken row until it syncs: repeats may come for that slot. Only after the phone's window; rare. | accepted |
| J14 | The kill switch is turned off after phones believed they were covered. | A phone only learns it at its next open; until then its last local reminder had no AD-87 A sentence. | residual risk — the switch is for emergencies; say so in the runbook |
| J15 | The 64 safety cut removed planned reminders after the plan was made. | The report lowers every "planned until" to the first request the cut removed, so the server covers them (no gap). | found while reviewing — built |
| J16 | Meal times chosen (MR) instead of the single 20:00 question. | The phone plans the day's last reminder for 7 days but other meals only 24 h ahead on iPhone; the report carries both bounds (food_until, meal_until) so the server neither skips nor doubles. | found while reviewing — built |

## Missing requirements found (built, not asked: they follow from "no gap, no duplicate")
1. J15: the report must account for the 64-pending safety cut.
2. J16: two food bounds (evening/last meal 7 days; other meals 24 h on iPhone).
3. Server notifications carry the phone's local protocol id and local notification id (origId), or Mark complete / snooze / a tap would not find the slot (local ids differ from the cloud uuids).
4. A protocol the server knows but the report did not list (synced after the report) has no local id: it is still reminded (never miss), with a plain tap that opens Today and no buttons.
