# Insulin and glucose diary (Diário de insulina e glicemia) — technical plan

Checked against branch feat/diario-insulina (the shipped 1.3.2 code plus later fixes, HEAD 7a9db1d1) on 2026-12-11.
Acceptance checklist: docs/specs/diario-insulina.md (draft, not signed). Approved picture: docs/design/diario-insulina.html (14 screens, light and dark).
Nothing here is built. Publication waits for the regulatory consultant (panel 6c23105f).

## 0. Decisions that are final (not reopened here)
- The whole insulin diary counts as ONE protocol against the free-plan limit, whatever that limit is for the account (1 for new accounts, 3 for older ones, see section 5).
- A catalog insulin always takes the insulin path. An unknown name in "Pronto para uso" asks "É uma insulina?". The protocol page has an "É uma insulina" switch.
- Units are typed freely, never calculated, suggested, pre-filled or limited. Glucose has no colour, band, word, range, alert, average, graph or streak.
- Hard line (CLAUDE.md, AI / SaMD): the diary only stores and shows what the person typed.

## 1. What the code looks like today (verified in this worktree)
- Insulin catalog: only 4 entries exist, `rtu_insulin_lispro / aspart / glargine / degludec` in `lib/compounds.js` (ALIASES lines 40-43, RTU_KEYS line 156). The design lists 14 (Toujeo, Semglee, Basaglar, NPH, Fiasp, Lyumjev, Apidra, Regular, NovoMix 30, Humalog Mix and so on). The new ones must be added.
- No curve: `CURVE_EXCLUDED` (`lib/halfLives.js:279`) holds only the 4 names above; `getHalfLifeEntry` (line 405) checks it. Any other insulin name has no key, so it gets no curve by luck but is not known as insulin either. The new `is_insulin` guard must sit before `resolveHalfLifeKey`.
- The only insulin text today: `insulin_no_curve_note` (`i18n/translations.js:2187`), shown at `screens/ProtocolsScreen.js:3461-3462` when `compoundId` starts with `rtu_insulin_`.
- Protocol type: `protocols.type` is `recon`, `rtu` or `oral`. There are about 165 `type ===` / `type !==` checks across `lib`, `screens`, `components` and `App.js`. A fourth type would touch all of them, so insulin is a flag on `type = 'rtu'` (see section 2).
- New-protocol type cards: `screens/ProtocolsScreen.js` around lines 3425-3440 (a three-item array `recon / rtu / oral`, `setType(typeOpt.val)`).
- dose_logs (`lib/schema.js`): `dose_amount REAL`, `dose_unit TEXT`, `slot_at`, `outcome`, `outcome_by_person`, `dose_context`, `dose_note`, `client_id`. `insertDoseLog` (`lib/database.js:487`) stamps a dose from the protocol when `dose_amount` is null, and the server trigger `dt_stamp_dose` (migration `20261027020000_dose_amount_per_dose.sql`) does the same. An insulin row must always send its own typed amount.
- Take path: `recordDoseTaken` (`lib/doseActions.js:62`) is called by `markTaken` (`screens/TodayScreen.js:1142`), which also fires `Analytics.doseLogged` (line 1185). That event must NOT fire for insulin.
- Sync engine: `lab_prefs` is the newest "late table" and the template (`lib/syncCore.js` TABLES line 32, LATE_TABLES line 47, insert and update pull branches at about lines 791 and 901; `lib/syncMappers.js` CLOUD_FIELDS line 36 and OPTIONAL_COLUMNS line 52; `lib/changeSeq.js:23`; `lib/schema.js` DDL line 275, indexes lines 326 and 340, `CLIENT_ID_TABLES` line 393; `lib/database.js` sign-out wipe line 1055 and local-owner list line 1137; `lib/unsentSummary.js:51`; `supabase/functions/delete-user/index.ts:143`). The migration is `supabase/migrations/20261026000000_lab_prefs.sql`. Tests to copy and extend: `a143ClientIdInsert`, `a119Round3`, `dv011DeleteUserLiveTables`, `dv006LabPrefsTable`.
- Export: `getAllDataForExport` (`lib/database.js:1153`) loops over `exportTableNames(TABLES)`, so a new synced table is exported automatically.
- Meu corpo hub (changed since the draft): `screens/BodyScreen.js` lines 1117-1190 draw two tiles side by side (Diário de exames left, Diário de vacinas right, spec `docs/specs/my-body-tiles.md` MB2-1) with "Quantidade estimada no corpo" full width below. The picture of screen 9 shows three stacked cards in a column, so it was drawn before that layout. Pure hub rules: `lib/bodyHub.js` (43 lines).
- Records export: CSV and PDF are built in `screens/BodyScreen.js` (CSV about line 1049, `expo-print` about line 1067). Fixed file names live in `lib/exportFile.js` (`SHARED_FILE_NAMES`, line 17), removed by the sign-out, delete and account-switch wipes.
- Reminders: one `reminder_time` per protocol (`lib/schema.js:28`, `lib/notificationPlan.js:459`). The iPhone server sender (`supabase/functions/send-reminders`) uses `shared.gen.js`, generated from `lib/notificationPlan.js` by `scripts/gen-server-reminders.cjs`; `__tests__/serverReminders.test.js` fails when it is stale. The 64-notification budget (`lib/notifications.js:325-327`, `doseBudget`) counts every active protocol row.
- Server-reminder privacy: names appear only while "Show names in notifications" is on (`docs/specs/server-reminders.md`, SR-8; `__tests__/sr18PrivacyServerReminders.test.js`).

## 2. Data model (recommended)
Choice: ONE protocol row per insulin, flagged `is_insulin`, shown grouped as one protocol on screen. Applications are normal `dose_logs` rows. Glucose, meal and note live in a new synced table.

Why per-insulin rows and not one protocol holding a list of insulins:
- Today, reminders, dose_logs (`protocol_id`), tombstones, restore, early-dose guard, delete and the server sender all work on one protocol with one time. Lantus 07:30 with a reminder and Humalog with no fixed time need two rows to work with that code unchanged. One row with a JSON list or a child table would rewrite all of them.
- The free-limit rule counts the group as 1 in one pure function (section 5), so the founder's rule holds.
- The screens can still look like the design. The protocol list shows one card "Insulinas" (names with kind, as on screen 5); opening it shows the compound list, one switch "É uma insulina", and each insulin's own habitual time and reminder. Today shows one line per insulin (screen 6) and the dose sheet marks one or two at once (screen 7). Grouping needs no group id: the diary is all active `is_insulin` rows of the account (there is only one diary per account).
- Cost: the iPhone 64-notification budget counts each insulin row; the list code needs one grouped-card branch.

Local SQLite and cloud (Supabase):
- `protocols.is_insulin INTEGER DEFAULT 0` and `protocols.insulin_kind TEXT` (`basal`, `rapid`, `premix`, `other`). Both are CLEARABLE_COLUMNS (`lib/syncMappers.js:71`), NOT optional: OPTIONAL columns are sent only when truthy (`toCloudPayload`, lines 129-142), so switching the flag off would never reach the cloud. They are sent always, NULL / 0 included, and need hand-written lines in `toCloudPayload` and in both protocols pull branches of `lib/syncCore.js` (~700), with the PGRST204 retry and optional_pending the clearable path already has (`lib/syncCore.js:601-618`).
  - A catalog insulin keeps `compound_id = 'rtu_insulin_*'` (new catalog ids for the new brands). A typed insulin has `compound_id` null and its name in `name`.
  - `type` stays `rtu`. `dose`, `amount`, `water`, `concentration`, vial and syringe stay empty.
  - Switching the "É uma insulina" switch only changes `is_insulin` (and asks the kind when it turns on). History, dose_logs and reminders stay.
- `dose_logs.diary_entry_id TEXT` (the client id of the entry; optional sync column). The typed units go in `dose_amount`, with `dose_unit = 'U'`. The insulin write ALWAYS sends the typed amount and 'U': the server trigger `dt_stamp_dose` (`20261027020000_dose_amount_per_dose.sql:16,28`) writes `dose_unit = coalesce(p.dose_unit, 'mg')` from the protocol when the row has no amount, which would label an insulin dose "mg". Add a display label for 'U' wherever dose units are drawn (`unitText` and the Dose log).
- New table `diary_entries`: `id`, `remote_id`, `client_id`, `user_id`, `logged_at`, `glucose_value REAL NULL`, `glucose_unit TEXT NULL` (`mg/dL` or `mmol/L`, stamped on every row, never converted), `meal TEXT`, `note TEXT`, `removed_at` (tombstone, like `lab_prefs`), `created_at`, `updated_at`, `sync_status`.
  - One row for each "Concluir dose" save that has glucose, meal or note, and one for each "Glicemia avulsa". An application with none of those needs no entry.
  - It is a LATE_TABLE like `lab_prefs`: while the cloud table does not exist the app keeps working and the rows wait (PGRST205 / 42P01 path in `lib/syncCore.js`).
- Server migration `supabase/migrations/2026121x_insulin_diary.sql` (new file, additive, re-runnable, NOT applied without the founder's go): the two protocol columns, `dose_logs.diary_entry_id`, the `diary_entries` table with the four owner-only RLS policies, the `set_updated_at` trigger, indexes, and the device guard: the migration must re-create `dt_pre_request()` starting from its NEWEST body, which sits in `20261124000100_account_profile.sql` (line ~166, the table list ends with `lab_prefs, account_profile`; the later `20261206080000_pre_request_denied_rpc_guard.sql` only wraps it as `dt_pre_request_guard`), plus `diary_entries`. Ordering trap: that account_profile migration is not applied yet; if this one ran first with an older list, or the older one ran after this one, `diary_entries` (or `account_profile`) would drop out of the device guard. Apply them in file order and test the final list contains both.
- Glucose unit: a "Glicemia" setting in Ajustes (mg/dL or mmol/L), chosen once. Each entry stores its own unit, so changing the setting never rewrites old rows. Local setting plus the unit on each row (recommended).

## 3. Screens and components (design screen to code)
- 1, type card: add a fourth item "Insulina" to the array at `ProtocolsScreen.js` ~3427. It is wizard-only: saved as `type = 'rtu'` with `is_insulin = 1`. New FeatureIcon in `components/featureIconsData.js` plus `assets/feature-icons/` (no emoji).
- 2, notice once: `screens/components/InsulinNotice.js`. The "seen" flag is durable and per account (local_meta or synced, not AsyncStorage alone, which is wiped on sign-out). The same text sits at the foot of the diary and of the sheet for the consultation.
- 3 and 3b, picker and schedule: `screens/components/InsulinPicker.js`, `InsulinSchedule.js`, pure `lib/insulinCatalog.js`. Basal / Rápida (with Regular) / Pré-misturas, search, multi-select, "Outra insulina" (typed name and kind). Creating inserts one `protocols` row per insulin. The footer carries the free-plan line.
- 4, "É uma insulina?": in the "Pronto para uso" name step. Pure rules in `lib/insulinDiary.js` (`isInsulinCompound`, `needsInsulinQuestion`). A catalog name never asks.
- 5, protocol page: grouped "Insulinas" page and the "É uma insulina" switch (`ProtocolsScreen.js`, `screens/components/ProtocolParts.js`).
- 6, Today: `screens/TodayScreen.js`; insulin rows read "name · kind" with "Horário habitual 07:30" or "Unidades a cada aplicação"; a "+ Glicemia" button in the header. Fold open: the right page must be checked (`docs/specs/fold-today-layout.md`).
- 7, 7b, "Concluir dose": `screens/components/InsulinDoseSheet.js`, with a numeric keypad per insulin (comma decimals per language via `parseDecimal`). The write is a new `recordInsulinDose` (one transaction: one dose row per insulin plus the entry). It does not reuse `markTaken`'s analytics. The 50 U check line is neutral text, never blocks. The design says 50 U; the 60 U on the picture is only the example.
- 8, glucose only: `screens/components/GlucoseSheet.js`.
- 9, Meu corpo card: `screens/BodyScreen.js` plus `lib/bodyHub.js`. The card text is only "Último registro: hoje, 12:48 · 19 nesta semana", no glucose number. Placement: with the two-tile hub of today, the new card goes full width directly under the two tiles and above "Quantidade estimada no corpo" (the picture's stacked order is out of date). This is a small layout difference from the picture and needs a fresh picture check before building (CLAUDE.md "show the layout first").
- 10, diary list: `screens/components/InsulinDiarySection.js`; days newest first, same ink and weight for every number, fixed notice at the foot. Edit or delete one entry through a DoseTrace sheet with a tombstone.
- 11, 11b, sheet for the consultation: pure `lib/insulinSheet.js` (14 days, 30 as option, oldest to newest, CSV, A4 HTML). CSV free, PDF Premium (existing gate). New fixed names in `lib/exportFile.js` `SHARED_FILE_NAMES` so the wipes remove them. Also extend `__tests__/a167ExportFile*.test.js`.
- Exclusions for insulin rows: see section 3a.

## 3a. As-needed schedule mode (first thing built; senior review, verified in code)
- Problem: a rapid insulin "sem horário fixo" has no fixed dose count. `expectedDosesOn` (`lib/schedule.js:54`) expects `doses_per_day || 1` per day, and `planMarkTaken` (`lib/markTaken.js:53`) refuses a second Taken once `doses_per_day` is reached. Without a mode, the app would count a missed dose every day and refuse the second meal bolus.
- Fix: an explicit as-needed mode on the protocol (expected doses 0 on every day, no ceiling on Taken rows), defined once in `lib/schedule.js` (pure) with tests before any other insulin work. Basal with a habitual time stays a normal 1/day schedule.
- Every schedule reader must honour it, each with its own test: `pendingYesterday`, `adherenceRings`, `pastDoses` (`lib/missedDoses.js`), `dosePageState`, `protocolSort`, `doseStreak`, `trackerStreak`, `adherenceReport`, `protocolTake`, `earlyDose`, `noDose`, `protocolEnd`, `notificationPlan`, `declared`, `serumModel` (never reached: no curve), and `screens/TodayScreen.js` and `screens/components/TodayTracker.js`. The list is found by grepping `expectedDosesOn` and its callers; the build re-greps and adds any new caller.
- Exclusions for `is_insulin` rows (each its own test): no curve; no vial, supply or syringe questions; no early-dose question; no auto-Missed rows or unrecorded-period questions; no streak, ring or adherence colour on glucose; no analytics dose event at all: `Analytics.doseLogged` fires at `screens/TodayScreen.js:1185` (Taken), `:1547` (Pular) and `lib/notificationActions.js:122` (notification Taken); app search never indexes glucose; notifications carry no units or glucose; "Quantidade estimada no corpo" ignores them.
- The site-of-injection question (`needsSiteQuestion`, `lib/siteQuestion.js`) stays OFF for insulin in v1. Open founder question (section 10).
- Remove one insulin from the group: defaults to End (keeps its history), never Delete.
- Delete a diary row: deletes what the row shows (its dose rows and its entry) after a confirmation sheet listing them, with tombstones.

## 4. Reminders and notifications
- Each insulin row has its own optional `reminder_time`. A rapid insulin with no fixed time has none and no dose reminder.
- The notification "Taken" button must not record an insulin dose without units. Today `lib/notificationActions.js:93-108` sends injectables to the site question and then `recordDoseTaken`. Insulin gets its own notification category whose only action opens the dose sheet; it never calls `recordDoseTaken`.
- The reminder body is built with a dose and unit from the protocol (`lib/notifications.js:339-341`, `notif_dose_body`); an insulin row has no dose, so the text would carry a blank dose. Insulin uses a text without a dose or units. This changes `lib/notificationPlan.js`, so run `node scripts/gen-server-reminders.cjs`, keep `__tests__/serverReminders.test.js` and `sr18PrivacyServerReminders` green, and update `supabase/functions/send-reminders` (server sender) in the same change.
- Names appear only while "Show names in notifications" is on.
- The iPhone 64-notification budget (`doseBudget`, `lib/notifications.js:325-327`) counts active protocol rows; insulin rows count only when they have a reminder time (to be changed in the budget count and tested).

## 5. Free-plan limit (rewritten on lib/freePlan.js)
- Today: `freeProtocolLimit(user)` returns 1 for an account created on or after `NEW_FREE_PLAN_FROM` (2026-12-10T17:00:00Z) and 3 for older accounts. `atFreeProtocolLimit({ activeCount, limit, premium })` compares. The count is `getActiveProtocols(user.id).length` in two places in `screens/ProtocolsScreen.js` (line 2425 the save safety net, line 2677 `isOverFreeLimit`, used by `openAdd` line 2683, Restart lines 1618 and 1655, Restore line 1675) and in `lib/onboardingApp.js:33` (the onboarding save, with `lib/onboardingDraftApply.js:26,47` and `lib/onboardingDraft.js` `applyDecision`). The draft's `FREE_PROTOCOL_LIMIT = 3` no longer exists.
- Change: one pure function in a new `lib/insulinDiary.js` (or next to `freePlan.js`): `freeLimitCount(protocols)` = number of active non-insulin protocols + 1 if any active `is_insulin` protocol exists. Every place above uses it instead of `.length`. The limit number itself (1 or 3) is not touched.
- Adding an insulin when the diary already exists never counts as a new protocol (so a free account with the diary can add or restore a second insulin). Adding the first insulin to a free account at its limit asks for Premium like any other protocol.
- The texts that say the limit (limit sheet, paywall row, FAQ) read it from `lib/freePlan.js` and are unchanged. The new line "Conta como 1 protocolo no plano grátis, com todas as insulinas." is a new string and must stay true for a limit of 1 or 3.
- Needs a senior review (money and data-loss area). Tests: extend `__tests__/freePlan.test.js` style cases (1 account, 3 account, with and without insulin, restart, restore, onboarding).

## 6. i18n (6 languages)
Prefix `ins_`, natural writing, pt formal ("Não foi possível…"), no regionalisms, parity test green, no emoji. Groups: type card; notice; picker (Basal, Rápida, Regular, Pré-misturas, "Outra insulina", kinds, "Continuar · {n} escolhidas"); schedule and free-plan line; "É uma insulina?" and the switch; Today lines and "+ Glicemia"; dose sheet (including "Confira se digitou certo: {n} U"); glucose sheet; hub card; diary list ("Sem insulina", Hoje, Ontem); the sheet and "Registro feito pelo usuário"; unit setting; delete-entry sheet. Brand names stay as brands.

## 7. Order of work (small commits, test first, one registry item per session)
1. As-needed schedule mode in lib/schedule.js (section 3a) with tests, BEFORE anything else.
2. The schedule-reader exclusions (section 3a list), each with its own test.
3. lib/insulinDiary.js pure rules (is-insulin, question rule, 50 U line, entry validation, glucose parsing, day grouping, freeLimitCount) with __tests__/insulinDiary.test.js; lib/insulinCatalog.js, the new catalog ids, CURVE_EXCLUDED and the is_insulin guard.
4. Schema, database upgrades and CRUD for the new columns and diary_entries (better-sqlite3 harness). Senior review.
5. Sync wiring (CLEARABLE_COLUMNS, section 2) and the migration file (not applied), delete-user list, wipe lists, unsentSummary, changeSeq; extend a143, a119Round3, dv011, dv006-style tests. Senior review plus Gate B.
6. Free limit through freeLimitCount in all places (section 5). Senior review.
7. Notifications: the insulin category, reminder text, notificationPlan and shared.gen.js (section 4).
8. Create flow (type card, notice, picker, schedule, "É uma insulina?"), then the protocol-page switch and the remove-one-insulin rule.
9. Today rows, dose sheet, recordInsulinDose, glucose sheet.
10. Meu corpo card and diary list with edit and delete.
11. Sheet for the consultation, CSV, PDF, file names and wipes.
12. i18n, theme-token sweep, spec rows with evidence, node scripts/spec-audit.cjs, then dt-council and ship-check.

## 8. What node tests can prove and what needs the four virtual devices
- Node: items 1-5 and 9 data parts, CSV and the A4 HTML string, i18n parity, token greps, the free-limit rule, sync against the harness with a fake cloud, every exclusion as a unit or source test.
- Simulators (iPhone, Duo, Fold open and closed, Android phone; light and dark): every new screen and sheet, the numeric keypad and keyboard lift, the Fold right page, the PDF and share sheet, real local notifications, update-over-old-version and re-auth with an existing diary, a real sign-out wipe, a free account at its limit.

## 9. Risks
1. Missing one of the ~165 type checks: an insulin row showing a vial question, curve or Missed row. Each exclusion needs its own test.
2. Health privacy (LGPD art. 11, GDPR art. 9, Washington MHMDA, FTC HBNR): no analytics, no logs, nothing on the lock screen, wipe on sign-out, `delete-user` lists the new table. Counsel review before publication.
3. The cloud table may not exist yet: the late-table path must be proven.
4. The server trigger `dt_stamp_dose`: always send the typed amount.
5. Regulatory line (no colour, range, average, alert, dose suggestion): the 50 U line is neutral and non-blocking; copy to be read by the regulatory consultant before publication.
6. Hub layout differs from the picture (section 3, screen 9): show a new picture before building.
7. A draft spec with missing rows fails the spec gate (see the spec file header).
8. Admin panel: it reads `dose_logs` (supabase_admin_rpcs.sql, web/adm.html) but nothing references `diary_entries`; check that its dose counts and any export do not expose insulin units.

## 10. Open questions for the founder
See the "Open questions" block at the end of docs/specs/diario-insulina.md: hub card place, a free account at its limit, site of injection for insulin (recommend off in v1), and whether the "É uma insulina" switch may bypass the free-plan count (the rule is one pure function, so either answer is one line).

## Perguntas da nuvem (sessão na nuvem, 2026-12-12)
Itens que dependem do senhor. Cada um com opções e a minha recomendação; o resto foi construído.
1. **Refeição na folha "Concluir dose" (DI-18).** O registro de comida não guarda nome de refeição (só o texto digitado). Construí botões com os tipos de refeição (Café da manhã, Almoço, Jantar, Lanche), opcionais. A) manter os botões (recomendo); B) mostrar o texto da última entrada do registro de comida; C) só nota livre.
2. **Unidade da glicemia antes de escolher em Ajustes (DI-17).** Hoje começa em mg/dL e muda em Ajustes (só aparece para quem tem insulina). A) manter mg/dL como início (recomendo: Brasil e EUA); B) perguntar a unidade na primeira glicemia.
3. **"19 nesta semana" no cartão de Meu corpo (DI-24).** Contei os últimos 7 dias, hoje incluído. A) manter (recomendo: o número não zera na segunda-feira); B) semana do calendário.
4. **Página agrupada "Insulinas" na lista de Protocolos (desenho tela 5).** Nesta sessão cada insulina aparece como um protocolo próprio, com o interruptor "É uma insulina" na sua página; o cartão agrupado não foi feito. A) fazer o cartão agrupado na próxima sessão (recomendo); B) aceitar assim por escrito como desvio.
5. **"É uma insulina?" no assistente de protocolo e no onboarding (DI-9).** Hoje aparece no formulário (Pronto para uso e Pó para diluir). A) só no formulário na v1 (recomendo: o assistente já monta dose e frasco); B) levar também ao assistente e ao onboarding.
6. **DI-36 (local da aplicação).** O desenho foi aprovado depois do handoff (painel 82349ef9 A). A) construir na próxima sessão (recomendo); B) deixar para depois da consulta regulatória.
