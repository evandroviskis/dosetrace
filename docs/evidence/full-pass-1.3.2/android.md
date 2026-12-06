# Full pass 1.3.2, Android side (dt1 + Fold)

Written 2026-12-05 19:25 EST, branch feat/referral-link. The chair merges this into docs/review/full-pass.md.

## Build and devices

- Release APK built locally from the branch (gradlew assembleRelease, JDK 17, arm64-v8a, debug-signed), versionName 1.3.2. Rebuilt three times as the branch moved: 35c8b115, then 60f44694 (chair's Today card header fix), then HEAD plus the two fixes below. The last one is on both emulators. Its bundle carries the new German footer ("medizinische Fachperson" ×2, "Sprich mit deinem Arzt" ×0).
- fold7 (emulator-5554, open 1968x2184, density 420). The folded screen was reproduced on the same emulator with `wm size 1080x2520` (the fold7c AVD's screen: 1080x2520 at density 420), then reset.
- dt1 (emulator-5556, 1080x2340, density 450), started for this pass. It has Google Play services, so it gets a real Expo push token.
- Accounts: +qa6 (alarms, Mark as taken, L-62), +qa7 (German copy, screen 4), +qa3 (restored on dt1 at the end), appreview (task C only). Sign-in used a recovery token set by SQL, then the confirm-email deep link.
- Both emulators report the same Android device id (a:4e529429690358a5): same system image and same signing key. The server sees them as one phone.
- Restored at the end: font scale 1.0 and light theme on both, fold7 back to its open size, dt1 clock back on automatic time, qa6 protocols back to 23:00 daily and 09:00 every 4 days (the added Composto 3 removed, the dose logged with the moved clock deleted), qa7's test protocol and the fake iPhone device row removed, dt1 signed in again as +qa3 in Portuguese.

## A. QA re-walk (delta QA engineer, RE-WALK, Android part)

| Link | What was done | Themes | Result |
|---|---|---|---|
| L-03 / L-04 / L-12 alarm count | qa6 with 3 protocols at 2×/day (08:07/20:07, 09:13/21:13, 10:19/22:19; times moved off the hour so they don't collide with the 07:00 summary, the 09:00 vial alert, the 10:00 weekly and the 20:00 food alarms). `adb shell dumpsys alarm` counted, grouped by fire time. **Persistent off: 137 alarms.** 3 × 41 dose alarms (21-day window, today's evening slot plus 20 days × 2), 6 × 07:00 summary, 1 × 09:00 vial, 2 × 10:00, 5 × 20:00 food (reality check open). **Persistent on: 194.** Each protocol 60 (the Android cap, min(60, 400/3)): all 41 main reminders, plus +5/+10 for the next 24 h, plus repeats days out until the cap. **Off again: 137.** Every count equals what `lib/notificationPlan` (doseBudget android + doseSlots) computes for this setup. No server push on Android. The vial-low push was posted ("Frasco acabando", channel vial-alerts) together with the Today alert. | on light, off dark | pass |
| L-03 vs 1.3.1 | Persistent off: identical to 1.3.1 (same budget: 21-day window, 60 per protocol, 41 each). Persistent on: the same total (60 per protocol), but in a different order. 1.3.1 filled the 60 slot by slot (main reminder + 2 repeats), so it covered about 10 days. 1.3.2 keeps every main reminder for 21 days and adds the repeats of the next 24 h first (REM Gate B F6, 0053a376, 2026-10-20). That order was already in the 12-03 pass build. The server reminders change nothing on Android: `usesServerPush` was a constant false in 12-03 and is now removed. | | pass, by design |
| L-08 Mark as taken, app killed | The app process was killed (`am kill`) and the clock moved to 20:06:45. The 20:07 Composto 1 reminder fired ("Hora da sua dose de 1,4 mg", buttons Marcar como concluída / Em 1 hora). The process was killed again and "Marcar como concluída" tapped: the app opened on the injection-site sheet. This is S-25 (injectables ask for the site), same category as 1.3.1. "Pular" logged it: a Taken row on the server, vial 6 → 5 doses left, the notification removed, today's 20:07 dropped from the alarms. Clock restored. | dark | pass |
| L-62 offline sign-out | **dt1 (real token):** qa6 had 1 push_tokens row (device a:4e52…, 1.3.2, pt). Wi-Fi and data off, then Abmelden: signed out in 4 s (nothing unsent, so no sheet). Back online, cold start signed out. The app called `rpc/forget_push_token` (edge log 00:12:47 UTC, DoseTrace/1.3.2), but production answered **404: the function does not exist**, so the row is still there. Migration `20261205230000_server_reminders_hardening.sql` (forget_push_token) is not applied: the last applied migration is 20261205195813 server_reminders. The same 404 also hits every token registration (SR-16 "forget the other accounts' row"); it is caught, but that protection does nothing until the migration is applied. **fold7 (appreview, no token, notifications blocked):** offline sign-out with 60 unsent changes showed "Änderungen noch nicht gesichert" within 3 s, then "Trotzdem abmelden" went to the welcome screen. | light | **app side pass. Server side blocked by the unapplied migration.** After it is applied, the next cold start of dt1 should clear qa6's row (the token is still remembered on the phone). Store binary: same check. |
| L-39 / L-57 sign-in screens | Welcome screen (German, largest text). Confirm-email link with no other device: "E-Mail bestätigt" after the device check (fold7, dt1). qa7 marked as active on a fake iPhone by SQL, then the confirm link on dt1: screen 4 "Dein Konto auf diesem Handy nutzen?" with **no** confirm notice over it. "Auf diesem Handy abmelden" (= Sair deste celular) went to the welcome screen. Second try, dark: "Hier nutzen" led to the takeover notice ("Dein Konto war auf einem anderen Gerät … Verstanden"). No confirm notice afterwards: by design, `createConfirmNotice` drops it once the check was held (D-1). Online sign-out finished in about 13 s. | light + dark | pass |
| German copy, largest font (font_scale 1.3), fold7c size and dt1 | Today footer "Wende dich an deine medizinische Fachperson" (both devices, both themes). Today card header with the chair's fix (dt1). Syringe empty state "Ergänze deine Dosisangaben, um die Einheiten auf der Spritze zu sehen." (protocol without vial data, both themes). Onboarding: intro "Die Einheiten auf der Spritze, ohne zu rechnen", goal "Die Einheiten auf der Spritze für deine Dosis sehen", the ready card "Sobald du dein Konto erstellt hast, zeigen wir dir die Einheiten auf der Spritze …". Paywall "Kostenlos vs. Premium" table (both themes). Settings › Datenschutzrichtlinie section 4, the offline sign-out sentence (both themes). | light + dark | **2 defects found and fixed** (below). Everything else fits. |
| L-59 how-to video | FAQ "Wie trage ich ein angemischtes Fläschchen ein?" › Video ansehen. Plays on the folded size (0:06, 0:12, German captions), keeps playing through the unfold to the open size (0:26 of 0:28). | player is dark | pass |

### Defects found and fixed (test first)

1. **Onboarding ready card: the loading dots ran off the card** (German, fold7c size, largest text). The dots of "Deine Spritzenberechnung wird vorbereitet" were drawn past the card's right edge. Cause: the title shares a row with the dots and had no flexShrink. Fix: `prepTitleInline` (flexShrink 1) and dots flexShrink 0 in screens/components/OnboardingProtocolSteps.js. Test `__tests__/obReadyPrepDotsFit.test.js` failed first, then passed. Checked after the fix on fold7c size (light and dark) and on dt1 (light), and at the normal size: the dots stay inside.
2. **Paywall top bar: "< Zurück" overlapped the title "Upgrade auf Premium"** (dt1, 411 dp wide, German, largest text). Cause: the back label had no bound, so adjustsFontSizeToFit never ran, and the title took all the room it wanted. Fix: navBackText flexShrink 1 and navTitle maxWidth 60% in screens/PaywallScreen.js. Test `__tests__/paywallNavFit.test.js` failed first, then passed. Checked after the fix on dt1, dark and light. The other back bars (FAQ, Referral, Body, Protocols) put the title on its own line and are not affected.

After both fixes: `npm test` 5648 tests, 5645 pass, 0 fail, 2 skipped (opt-in), 1 todo. `npx expo export --platform ios` ok.

## B. Tests of every app-map link (L-01…L-62) on the final tree

Each link's own test files (docs/review/app-map.md, column "Existing test") were run on their own with `node --test`: 111 files, **2102 tests, 2102 pass, 0 fail**. 62 of 62 links green.

| Link | Test files | Pass | Result |
|---|---|---|---|
| L-01 | schedule, a121EndDate, a157SlotAfterEnd | 54/54 | pass |
| L-02 | schedule, halfLives, compounds, serumModel, curvePastTaken, curveEndedRestart, a121EndDate, a157SlotAfterEnd | 88/88 | pass |
| L-03 | notificationPlan, a121EndDate, a157SlotAfterEnd | 60/60 | pass |
| L-04 | notificationPlan, a121EndDate, a157SlotAfterEnd | 60/60 | pass |
| L-05 | 4 files | 81/81 | pass |
| L-06 | 2 files | 20/20 | pass |
| L-07 | 2 files | 29/29 | pass |
| L-08 | 3 files | 56/56 | pass |
| L-09 | 1 file | 19/19 | pass |
| L-10 | 1 file | 11/11 | pass |
| L-11 | 3 files | 13/13 | pass |
| L-12 | 3 files | 16/16 | pass |
| L-13 | 2 files | 16/16 | pass |
| L-14 | 1 file | 11/11 | pass |
| L-15 | 1 file | 11/11 | pass |
| L-16 | 3 files | 9/9 | pass |
| L-17 | 2 files | 72/72 | pass |
| L-18 | 1 file | 38/38 | pass |
| L-19 | 1 file | 13/13 | pass |
| L-20 | 4 files | 35/35 | pass |
| L-21 | 5 files | 48/48 | pass |
| L-22 | 1 file | 23/23 | pass |
| L-23 | 1 file | 19/19 | pass |
| L-24 | 1 file | 19/19 | pass |
| L-25 | 1 file | 4/4 | pass |
| L-26 | 3 files | 68/68 | pass |
| L-27 | 1 file | 34/34 | pass |
| L-28 | 1 file | 11/11 | pass |
| L-29 | 2 files | 26/26 | pass |
| L-30 | 1 file | 11/11 | pass |
| L-31 | 2 files | 51/51 | pass |
| L-32 | 1 file | 4/4 | pass |
| L-33 | 1 file | 25/25 | pass |
| L-34 | 3 files | 13/13 | pass |
| L-35 | 3 files | 9/9 | pass |
| L-36 | 2 files | 28/28 | pass |
| L-37 | 2 files | 34/34 | pass |
| L-38 | 1 file | 4/4 | pass |
| L-39 | 3 files | 43/43 | pass |
| L-40 | 3 files | 51/51 | pass |
| L-41 | 3 files | 8/8 | pass |
| L-42 | 2 files | 18/18 | pass |
| L-43 | 3 files | 24/24 | pass |
| L-44 | 4 files | 39/39 | pass |
| L-45 | 5 files | 62/62 | pass |
| L-46 | 1 file | 11/11 | pass |
| L-47 | 3 files | 40/40 | pass |
| L-48 | 3 files | 64/64 | pass |
| L-49 | 2 files | 53/53 | pass |
| L-50 | 1 file | 34/34 | pass |
| L-51 | 3 files | 53/53 | pass |
| L-52 | 2 files | 46/46 | pass |
| L-53 | 1 file | 17/17 | pass |
| L-54 | 1 file | 12/12 | pass |
| L-55 | 11 files | 108/108 | pass |
| L-56 | 4 files | 20/20 | pass |
| L-57 | 3 files | 21/21 | pass |
| L-58 | 6 files | 57/57 | pass |
| L-59 | 7 files | 45/45 | pass |
| L-60 | 7 files | 51/51 | pass |
| L-61 | 5 files | 66/66 | pass |
| L-62 | 2 files | 16/16 | pass |

## C. Store photo 3, German, Android

store/screenshots/raw-android/de/03_doses.png, recaptured on fold7 at the cover-screen size (1080x2520, status bar cropped to 1080x2409), light theme, Deutsch, appreview, same frame as raw-android/en/03_doses.png. Tirzepatid card "Auf der Spritze 50,0 u · 0,5 ml*", 1 von 2 erledigt, Erledigte Dosen Bacopa Monnieri, Morgen 2 Dosen, footer "… Wende dich an deine medizinische Fachperson." Slides rebuilt with `node scripts/store-slides.cjs de` (fit ok). Only play/de/03_doses.png changed for real; play/de/01_curve.png changed by rendering noise only and was checked out.

appreview's data on the server is unchanged. Today showed the end-of-cycle question for Bacopa and the "still going?" question for Test. I answered them on the phone **offline** to get the en frame (Bacopa continues, Test hidden), took the picture, then signed out offline with "Trotzdem abmelden": the 60 local changes were discarded. Checked by SQL: no new dose_logs, and the protocols are as before.

Leftovers on appreview:
- account_devices.active_device = fold7 (a:4e52…), because an offline sign-out never releases the device (DL-108). The iPhone side takes it back with an explicit sign-in (expected, said in the brief).
- To sign appreview in on fold7 by confirm link, its active_device was set to null and fold7's replaced_at was cleared by SQL. A confirm link is a "silent" claim, so it cannot take over a device another phone holds.

## Still owed on the store binary

L-62 with the migration applied (offline sign-out, then online start: 0 push_tokens rows; second account on the same phone keeps only its own row). L-35 purchase and restore. L-55 install referrer. L-57 a real emailed https link. L-61 (iPhone server reminders; Android not involved). S25 P0 #1: update over Play 1.3.1 without opening, reminder fires, Mark as taken with the app killed, alarm count after a reboot.

## Release blocker found

Migration `supabase/migrations/20261205230000_server_reminders_hardening.sql` (forget_push_token) is not on production. Without it, the 1.3.2 offline sign-out and the second-account protection (SR-16) do nothing: their RPC returns 404. It must be applied before 1.3.2 goes out (the delta council planned the migrations for publication day). It is not applied here: no production changes from this pass.
