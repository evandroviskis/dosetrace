# Insulin and glucose diary (Diário de insulina e glicemia)

- source: founder decision 2026-12-11 (panel decisions de08e016 A and 7336d472 A, recorded in Second Brain 02-decisoes.md 2026-12-11); approved picture docs/design/diario-insulina.html (14 screens, light and dark). Final founder decisions applied: the whole diary counts as ONE protocol against the free-plan limit whatever that limit is; a catalog insulin always takes the insulin path; an unknown name in "Pronto para uso" asks "É uma insulina?"; the protocol page has an "É uma insulina" switch; units typed freely, never calculated or suggested; glucose has no colour, range, alert or average; publication only after the regulatory consultant (panel 6c23105f).
- plan: docs/specs/diario-insulina-plano.md (data model: one protocol row per insulin flagged is_insulin, shown grouped; a new synced table diary_entries for glucose, meal and note).
- code (expected): lib/insulinDiary.js, lib/insulinCatalog.js, lib/insulinSheet.js, lib/schema.js, lib/database.js, lib/syncCore.js, lib/syncMappers.js, lib/changeSeq.js, lib/unsentSummary.js, lib/exportFile.js, lib/bodyHub.js, lib/freePlan.js users (screens/ProtocolsScreen.js, lib/onboardingApp.js), screens/TodayScreen.js, screens/BodyScreen.js, new screens/components/Insulin*.js and GlucoseSheet.js, supabase/functions/delete-user/index.ts, a new migration (NOT applied without the founder's go), i18n x6.
- status: draft, awaiting founder signature
- checklist-signed: pending
- committed-to: not committed to a build (the next build whose scope is still open, after the founder signs and the regulatory consultant clears publication)

## Acceptance checklist

| ID | Criterion | Status | Evidence | Deviation |
|---|---|---|---|---|
| DI-1 | Novo protocolo shows a fourth card "Insulina" (subtitle: basal, rápida ou as duas; registro em unidades, sem cálculo) next to the three existing cards, which are unchanged. | missing | | |
| DI-2 | Tapping "Insulina" shows the fixed notice once with one button "Entendi"; after that it is never shown again on the creation path (per account, durable, survives an update). | missing | | |
| DI-3 | The notice text is the approved text (no dose calculation, no glucose interpretation, no replacement of the doctor; in hypoglycemia or doubt follow the doctor's plan or seek urgent care) in six languages, and the same text sits at the foot of the diary, of the sheet for the consultation and of the PDF. | missing | | |
| DI-4 | The picker lists Basal, Rápida (including Regular) and Pré-misturas from the catalog (the 14 insulins of the picture), with search; the person marks one or several, basal and rápida together; "Continuar" shows the count. | missing | | |
| DI-5 | "Outra insulina" asks for a typed name and a kind (Basal, Rápida, Pré-mistura); a typed insulin creates a protocol like a catalog one. | missing | | |
| DI-6 | Each marked insulin has its own schedule line: basal with an optional habitual time and reminder; rápida with "Sem horário fixo", an optional time and an optional reminder; everything optional. | missing | | |
| DI-7 | The schedule step and its footer say "Conta como 1 protocolo no plano grátis, com todas as insulinas." and this is true for a free limit of 1 (new accounts) and of 3 (older accounts), read from lib/freePlan.js. | missing | | |
| DI-8 | Free-plan count: all active insulin protocols together count as 1 against freeProtocolLimit(user) in every gate (new protocol, save safety net, Restart, Restore, onboarding save); adding a second insulin or restoring one when the diary already exists is never refused; creating the first insulin at the limit asks for Premium like any other protocol; no other protocol is locked or hidden. | missing | | |
| DI-9 | In "Pronto para uso" (and any other creation path), an unknown typed name asks "É uma insulina?" Sim/Não on its own line under the field; Sim jumps straight to the insulin path (notice once, then the insulin schedule), skipping every vial, concentration, syringe and dose step; Não continues as today. | missing | | |
| DI-10 | A catalog insulin (the four existing rtu_insulin_* and the added ones, by name or alias) always goes to the insulin path and never asks the question. | missing | | |
| DI-11 | The protocol page has an "É uma insulina" switch; changing it changes only the mode, keeps all history and records, deletes nothing and asks nothing destructive. | missing | | |
| DI-12 | An insulin protocol never draws a dose curve, never asks for a vial, supply, syringe or concentration, and has no fixed dose. | missing | | |
| DI-13 | Today lists each insulin with "Concluir" (and "Pular" for a basal with a habitual time); a rápida without time reads "Unidades a cada aplicação"; the "+ Glicemia" button is in the header; on the unfolded Fold the right page is checked. | missing | | |
| DI-14 | "Concluir dose" lets the person mark one or two insulins at once; units are typed per application on a numeric keypad (comma decimals per language); the app never suggests, pre-fills, calculates or limits a quantity. | missing | | |
| DI-15 | "Quando" defaults to Agora, can be set to an earlier time (retroactive), and never to the future. | missing | | |
| DI-16 | Above 50 U (a typed value) one neutral line "Confira se digitou certo: N U" appears in normal ink colour (not red), with no block and no "dose máxima"; Salvar stays enabled and saves exactly what was typed. | missing | | |
| DI-17 | Glucose (optional) is typed with its unit beside it; there is no conversion between mg/dL and mmol/L; the unit chosen once in Ajustes is stamped on each entry, and changing it never rewrites old entries. | missing | | |
| DI-18 | Meal (optional) shows only the name of the latest meal of the food log; no carbohydrate total is read or shown. The note (optional) is free text. | missing | | |
| DI-19 | Saving writes one dose row per marked insulin (typed units, time) plus one entry for glucose, meal and note when any is given; all of it syncs, deletes are tombstones, and it survives sign-out and sign-in and an update over the old version. | missing | | |
| DI-20 | "+ Glicemia" opens a sheet with value, unit, time and note and saves a reading without any insulin. | missing | | |
| DI-21 | No colour, band, word, target range, average, graph, streak, alert or score is applied to a glucose value anywhere in the app; every number has the same colour and weight. | missing | | |
| DI-22a | A rapid insulin with no fixed time is an explicit as-needed schedule (lib/schedule.js): expected doses 0 every day, no Missed row, no ring or streak effect, and any number of Taken rows a day; every schedule reader honours it. | missing | | |
| DI-22 | The auto-Missed scan, the early-dose question, streaks and rings, supply alerts, unrecorded-period questions and the analytics dose event do not apply to an insulin protocol; app search never lists a glucose value. | missing | | |
| DI-23a | The notification of an insulin protocol never records a dose without units: its action only opens the dose sheet; the reminder text carries no dose or units; the analytics dose event (Taken, Skipped, notification Taken) never fires for insulin. | missing | | |
| DI-23 | Notifications for insulin (local and the iPhone server sender) never carry units or glucose; the "Show names in notifications" switch is respected; lib/notificationPlan.js changes, if any, are regenerated into supabase/functions/send-reminders/shared.gen.js and serverReminders.test.js stays green. | missing | | |
| DI-24 | Meu corpo has a card "Diário de insulina e glicemia" that shows only the last entry time and the count of the week (no glucose number); with nothing logged it says so; it sits full width directly under the two tiles (exams, vaccines) and above Dose no corpo, as in docs/design/diario-insulina-meu-corpo.html option A. | missing | | |
| DI-25 | The diary lists days newest to oldest; each row shows time, insulin and units, glucose with its unit, meal and note; "Sem insulina" for a glucose-only row; the fixed notice is always at the foot. | missing | | |
| DI-26 | The person can edit or delete one diary row; delete asks first in a DoseTrace sheet listing what goes (its dose rows and its entry) and writes synced tombstones; cancel deletes nothing. Removing one insulin from the group ends it (history kept), never deletes it. | missing | | |
| DI-27 | "Folha para a consulta" shows the last 14 days (30 as an option) as a table oldest to newest (date, time, insulin U, glucose with unit, meal, note), with the header "Registro feito pelo usuário", the period, the glucose unit and the notice. | missing | | |
| DI-28 | "Exportar CSV" is free; "PDF" is Premium with the existing paywall; the PDF is one white A4 page in both themes with the same content as the screen. | missing | | |
| DI-29 | The exported CSV and PDF are removed on sign-out, account delete and account switch, like the other records files (lib/exportFile.js). | missing | | |
| DI-30a | is_insulin and insulin_kind are clearable synced columns: switching the switch off reaches the cloud and another phone. | missing | | |
| DI-30 | The new cloud table has owner-only RLS, the updated_at trigger and the device guard, and account deletion removes it (supabase/functions/delete-user; __tests__/dv011DeleteUserLiveTables.test.js covers it). | missing | | |
| DI-31 | An app whose cloud table does not exist yet keeps working offline and loses nothing; rows stay pending and sync once the table exists. | missing | | |
| DI-32 | Nothing the person typed is lost: update over an old version, re-auth of the same user and the sign-out wipe leave the diary intact where it must; the sign-out wipe clears it only on a real sign-out. | missing | | |
| DI-33 | Every new string exists in EN / ES / PT / FR / DE / IT, written naturally (pt formal, no regionalisms), placeholders kept; the parity test is green. | missing | | |
| DI-34 | Theme tokens only, no emoji (a new FeatureIcon for the card); every new screen and sheet is seen in light and dark on the four virtual devices, including the open and closed Fold. | missing | | |
| DI-35 | The diary never calculates or suggests a dose and never interprets glucose; marketing and store text say "diário" and "registro" only (AI / SaMD hard line). Publication only after the regulatory consultant. | missing | | |
| DI-36 | When concluding an insulin, an optional injection-site step uses the existing body-site map with the usual insulin areas marked (abdomen, thighs, back of the upper arms, buttocks); it never blocks saving and never tells the person where to inject next beyond what the existing map already shows. BUILD ONLY AFTER the founder approves the design docs/design/diario-insulina-local.html. | missing | | |

## Founder answers (2026-12-11, in the app session chat)
1. Meu corpo card: option A, full width under the two tiles, above Dose no corpo (panel bc4374c9 A).
2. "É uma insulina" and the free limit: accepted as is (panel c3715822 A). Marking Sim sends the person straight to the insulin diary flow; there are no vials to set up for insulin.
3. Injection site: build a site step like the existing body map, with the usual insulin areas marked (panel f9ea9bb1). Design first (DI-36).
4. A free account already at its limit that wants to start the diary sees Premium, like any other protocol (logic from 7336d472).
