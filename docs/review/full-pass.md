# Full pass before the next build (app-map, CLAUDE.md evolution rule 4)

Written 2026-12-05 20:50 EST for build 1.3.2 (branch feat/referral-link, HEAD 82c76c93). Overwritten in place for every build.

- Suite: `npm test` 5648 tests — 5645 pass, **0 fail**, 2 skipped (opt-in: A-119 Postgres rehearsal needs DT_PG_REHEARSAL=1; A-127/6 runs only on a release/x.y.z branch), 1 todo. `npx expo export --platform ios` ok. `node scripts/spec-audit.cjs` PASS (SR-10 / SR-24 approved for the store binary).
- Links: **62** (L-61 server reminders and L-62 sign-out push token added 2026-12-05). Each link's own tests run on their own on the final tree: 62 of 62 green (111 files, 2102 tests, 0 failures) — per-link table below (from docs/evidence/full-pass-1.3.2/android.md section B).
- Devices this round (2026-12-05, both themes): iPhone 17 Pro Max simulator + iPhone Duo (local Release build of the branch, ad-hoc signed) — docs/evidence/full-pass-1.3.2/ios.md; Android emulator dt1 + Fold emulator fold7 open and fold7c size (release APK of the branch) — docs/evidence/full-pass-1.3.2/android.md. Walked: L-03/L-04/L-12/L-58 (pending ≤64 iPhone, alarm counts Android = 1.3.1 rules), L-08 (Mark as taken, app killed), L-36, L-39/L-57 (screen 4, Sair deste celular, takeover notice), L-42 (taps), L-56 (free plan by created_at), L-59 (video fold/unfold), L-61 (iPhone plan report accepted by the server), L-62 (app side; server side waits for migration 20261205230000), changed copy in en/pt/de at normal and largest text.
- Defects found on the devices and fixed test first: Today card header at the largest text (60f44694), onboarding ready-card dots and paywall top bar in German at the largest text (82c76c93); German Today footer (35c8b115, found in store photo 3).
- **Owed on the store binary:** L-61 SR-10/SR-24 (real server push on an iPhone, test account via app_flags.test_users), L-62 with a real token after migration 20261205230000 (0 rows; a second account on the same phone keeps only its own), L-39 15 s offline sign-out ceiling, L-35 purchase/restore, L-55 install referrer, L-57 a real emailed https link, update over store 1.3.1 on both platforms (S25: reminder fires, Mark as taken with the app killed, alarm count after reboot; iPhone: pending reminders kept).
- **Server before testers install:** migration 20261205230000 (forget_push_token, covering, test_users) + send-reminders redeploy — founder panel 96fa2853.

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

