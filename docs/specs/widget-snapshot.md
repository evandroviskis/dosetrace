# Widget DoseTrace: the frozen contract (passo 0)

Spec: docs/specs/widget.md (WG-1..42), plan: docs/specs/widget-plano.md (R1..R13). This file is what the app (package A), the iPhone extension (B) and the Android provider (C) all build against. The code that enforces it: lib/widgetSchema.js (closed field list + validator), lib/widgetData.js (the one builder), modules/dt-widget/index.js (the JS face of the native module). Fixtures: __tests__/fixtures/widget/*.json (the three required plus one per kind).

## 1. The snapshot

One JSON text, written by the app, read by the widget. Version `v` = 1; a native side that sees another `v` shows the neutral state (R10). Only the fields below exist (WG-23); the app refuses to write anything else (`validateSnapshot`). No email, account id, token, weight, lab, glucose value or note is ever in it. The compound `name` and `volume` exist only when `discreet` is false.

Top level: `v`, `rev` (counter, detects a stale file), `gen` (wipe generation), `builtAt` (ms), `horizonMs` (ms; after it: neutral), `tz` (IANA id the snapshot was built in; the phone's zone different: neutral, R12), `theme` ('light' | 'dark' | 'system', the in-app choice, R13), `lang` (app language), `premium` (bool, no expiry, R11), `discreet` (bool), `kind` ('next' | 'today' | 'vial' | 'level' | 'shortcuts', the in-app choice `widgetKind`), `secret` (per-account write secret, R4), `owner` (opaque tag of the data owner, not the account id), `neutral` ({ title, body }: the texts of the neutral state), `busyText` (Android: "not concluded yet, open the app"), `entries`.

`entries`: a timeline. Entry i is valid from `from` (ms) until entry i+1's `from`; the last until `horizonMs`. The widget shows the entry whose `from` is the latest one not after now. Each entry: `from`, `view` (what the chosen kind shows, every text already written in the app language), `lock` ({ time, label, title }: the lock-screen part, time only, WG-22; `title` is the caption "Próxima dose", so no native side cuts `label`), `actions`.

`view` (fields by kind; all texts final): 
- all: `kind`, `state` ('ok' | 'empty' | 'done' | 'premium' | 'choose'), `icon`, `title`, `body`.
- next: `time` ("20:00"), `when` ("hoje" / "quinta-feira"), `detail` ("40 unidades na seringa"; with the name on: the compound name; an insulin has no fixed dose, so with the name on it carries no detail and no volume, the name shows once), `name`, `volume` ("0,4 mL · 40 unidades") only when named, `button` ({ label, action, icon }: Concluir), done state: `doneText`, `nextText`, `undo` ({ label, action }).
- today: `count` ("2 de 3"), `dots` (bool per dose, the small size), `rows` ([{ time, status 'done' | 'pending' | 'skipped', statusText, name (named only), detail (units written in full) }], already cut with `more` ("+2")), `nextTime`, `nextDetail`.
- vial: `remaining` ("6"), `remainingCaption`, `bar` (0..1), `days` ("acaba em 21 dias"), `name` (named only).
- level (Premium): `chip` ("Estimativa"), `levels` (the person's last selection in the in-app curve, in that order, at most 3: [{ color (protocol colour), name (named only), value ("≈ 62"), unit, curve (<= 60 numbers, the app's own curve), nowX (0..1) }]; the small size shows levels[0], the medium up to 3 rows), `more` ("+2 no app" when the selection has more than fit), `caption` ("no corpo, segundo o modelo"), `footnoteShort` ("Não é um exame", the one-line form the small size shows), `footnote` ("Valor estimado a partir das suas doses. Não é um exame."). `state` 'premium' for a free account: `body` + `button` (invitation, no curve, no number, no compound, WG-19). Neutral (entries empty) when the saved selection is empty or holds no compound with a curve (an insulin has none, WG-20). No compound picker exists: the widget follows the curve's saved view (lib/curveViewStore), never resets it. No target, range, band, high/low field exists.
- shortcuts: `buttons` ([{ label, action ('food' | 'glucose'), icon }]); the glucose button only when the diary exists (WG-21).

`actions` (map by name; names: conclude, undo, today, vial, food, glucose, premium): `{ url, mode, q }`. `mode` 'direct' = the Android button may conclude in the background (the dose is today, not early, not an injectable, not an insulin, the time not shared: R2, R8); 'open' = the tap only opens the app at `url`. `q` carries what the native side queues: `pid` (the protocol's cloud / client id, never the local SQLite id, R4), `day` (YYYY-MM-DD), `ti`, `slot` (ms), `undoGen`, `rec` (the undo record's key). The `url` is the iPhone link (and the Android open link): `dosetrace://widget/<name>?...`.

## 2. Links

`dosetrace://widget/conclude?pid&day&ti&slot&o&s&g` (iPhone: opens the app, which concludes; `o` owner tag, `s` secret, `g` undoGen), `.../undo?pid&day&ti&slot&o&s&rec`, `.../today`, `.../vial`, `.../food`, `.../glucose`, `.../premium`. A link only acts after `widgetMayShow()` and the account / device guards (R5). On Android `conclude` and `undo` links are refused; only the widget's own PendingIntent and queue conclude (R7).

## 3. Native module API (modules/dt-widget/index.js, native name `DtWidget`)

`writeSnapshot(json: string) -> bool`; `clear() -> bool` (snapshot, widget settings, Android queue; redraw neutral); `setBusy(untilMs, key) -> bool` (Android); `readQueue() -> array` (Android); `done(id, outcome) -> bool` (Android, outcome 'done' | 'refused'); `isAvailable() -> bool`. Missing native module: every call is a no-op (false / []). Headless task name: `DoseTraceWidgetAction`.

## 4. Android action queue

The receiver writes each tap to a native queue FIRST, then schedules one unique expedited work item (`enqueueUniqueWork(name = id, KEEP)`), then marks the widget busy until the tap time + 90 s (R7). Item: `{ id, action: 'conclude' | 'undo', pid, day, ti, slot, undoGen, rec, tapMs, owner, secret }` (`owner` and `secret` copied from the snapshot on screen). The JS drains it (headless task and app-active), writes with `tapMs`, then `done(id, outcome)`. An item is never dropped without `done`.

## 5. Neutral state

Shown when there is no snapshot, `entries` is empty, `horizonMs` passed, `v` unknown, the phone's zone differs from `tz`, or after `clear()`. It shows `neutral.title` / `neutral.body` (no name, time, units, count or curve) and opens the app. After `clear()` the native side has no snapshot: it uses its own generated strings for the phone's language.

## 6. Field allow-list (WG-23)

Exactly the keys of `ALLOW` in lib/widgetSchema.js. A new field needs a change there, a fixture and a line here.
