import Foundation

// The widget's reading of docs/specs/widget-snapshot.md. Every text comes from the snapshot (written by the app in the
// app language); this file holds no dose rule and no user-facing string except the neutral fallback (NeutralStrings).
// Every field is optional: a missing one never crashes the widget, it just shows less.

struct Snapshot: Decodable {
  var v: Int?
  var builtAt: Double?
  var horizonMs: Double?
  var tz: String?
  var theme: String?
  var lang: String?
  var discreet: Bool?
  var kind: String?
  var neutral: NeutralText?
  var entries: [SnapEntry]?
}

struct NeutralText: Decodable { var title: String?; var body: String? }

struct SnapEntry: Decodable {
  var from: Double?
  var view: SnapView?
  var lock: SnapLock?
  var actions: [String: SnapAction]?
}

struct SnapLock: Decodable { var time: String?; var label: String?; var title: String? }
struct SnapAction: Decodable { var url: String?; var mode: String? }
struct SnapButton: Decodable { var label: String?; var action: String?; var icon: String? }

struct SnapRow: Decodable {
  var time: String?
  var status: String?
  var statusText: String?
  var name: String?
  var detail: String?
}

struct SnapLevel: Decodable {
  var color: String?
  var name: String?
  var nameShort: String?
  var value: String?
  var unit: String?
  var curve: [Double]?
  var nowX: Double?
}

struct SnapView: Decodable {
  var kind: String?
  var state: String?
  var icon: String?
  var title: String?
  var titleShort: String?   // Quantidade estimada (no "agora"), for the narrowest small widget
  var body: String?
  // next
  var time: String?
  var when: String?
  var detail: String?
  var name: String?
  var volume: String?
  var button: SnapButton?
  var undo: SnapButton?
  var doneText: String?
  var nextText: String?
  // today
  var count: String?
  var rows: [SnapRow]?
  var more: String?
  var rowLabel: String?
  var dots: [Bool]?
  var nextTime: String?
  var nextDetail: String?
  // vial
  var remaining: String?
  var remainingCaption: String?
  var bar: Double?
  var days: String?
  // level
  var chip: String?
  var levels: [SnapLevel]?
  var caption: String?
  var footnote: String?
  var footnoteShort: String?
  // shortcuts
  var buttons: [SnapButton]?
}

// What one timeline entry carries to the views. `entry == nil` means the neutral state.
struct WidgetContent {
  var kind: String
  var theme: String          // light | dark | system
  var entry: SnapEntry?
  var neutralTitle: String
  var neutralBody: String
  var tz: String? = nil      // zone of the snapshot, checked again at render time (R12)
}

enum SnapshotStore {
  static let group = "group.io.outcom.dosetrace"
  static let fileName = "widget-snapshot.json"
  static let supportedVersion = 1
  static let maxEntries = 96   // = MAX_ENTRIES in lib/widgetData.js

  // Render-time zone check: entries are baked into the timeline, so a zone change with the app closed would keep
  // showing the old zone's times until the next reload. Another zone shows the neutral state (R12).
  static func effective(_ c: WidgetContent, zone: String = TimeZone.current.identifier) -> WidgetContent {
    guard let tz = c.tz, tz != zone else { return c }
    var n = c
    n.entry = nil
    return n
  }

  static func load() -> Snapshot? {
    guard let url = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?
      .appendingPathComponent(fileName),
      let data = try? Data(contentsOf: url) else { return nil }
    return try? JSONDecoder().decode(Snapshot.self, from: data)
  }

  // Neutral state: no snapshot, unknown version, other time zone, nothing valid (R10, R12). Texts: the snapshot's own
  // neutral texts when it has them, else the strings generated from translations.js for the phone's language.
  static func neutralContent(_ s: Snapshot?) -> WidgetContent {
    let fallback = NeutralStrings.forPreferredLanguages()
    return WidgetContent(
      kind: s?.kind ?? "next",
      theme: (s?.v == supportedVersion ? s?.theme : nil) ?? "system",
      entry: nil,
      neutralTitle: (s?.v == supportedVersion ? s?.neutral?.title : nil) ?? fallback.title,
      neutralBody: (s?.v == supportedVersion ? s?.neutral?.body : nil) ?? fallback.body)
  }

  // The dated entries to show from `now`: the one in force now and the later ones (the system swaps them on time,
  // with the app closed: the midnight roll is an entry, never a live clock, WG-24).
  static func timeline(now: Date, snapshot s: Snapshot?, zone: String = TimeZone.current.identifier) -> [(Date, WidgetContent)] {
    guard let s = s, s.v == supportedVersion, let tz = s.tz, tz == zone,
          let entries = s.entries, !entries.isEmpty,
          let horizon = s.horizonMs, horizon / 1000 > now.timeIntervalSince1970 else {
      return [(now, neutralContent(s))]
    }
    let sorted = entries.filter { $0.from != nil }.sorted { ($0.from ?? 0) < ($1.from ?? 0) }
    guard !sorted.isEmpty else { return [(now, neutralContent(s))] }
    let nowMs = now.timeIntervalSince1970 * 1000
    var current = 0
    for (i, e) in sorted.enumerated() where (e.from ?? 0) <= nowMs { current = i }
    var out: [(Date, WidgetContent)] = []
    for i in current..<min(sorted.count, current + maxEntries) {
      let e = sorted[i]
      let at = i == current ? now : Date(timeIntervalSince1970: (e.from ?? 0) / 1000)
      out.append((at, WidgetContent(kind: s.kind ?? e.view?.kind ?? "next", theme: s.theme ?? "system", entry: e,
                                    neutralTitle: s.neutral?.title ?? "", neutralBody: s.neutral?.body ?? "", tz: s.tz)))
    }
    // After the snapshot's horizon the widget is neutral again.
    out.append((Date(timeIntervalSince1970: horizon / 1000), neutralContent(s)))
    return out
  }
}
