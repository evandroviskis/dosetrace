import SwiftUI
import WidgetKit

// Entry point of the DoseTrace widget extension. The timeline comes from the snapshot the app writes into the App
// Group (Snapshot.swift); nothing is computed here.
struct DoseProvider: TimelineProvider {
  func placeholder(in context: Context) -> DoseEntry {
    DoseEntry(date: Date(), content: SnapshotStore.neutralContent(nil))
  }

  func getSnapshot(in context: Context, completion: @escaping (DoseEntry) -> Void) {
    let t = SnapshotStore.timeline(now: Date(), snapshot: SnapshotStore.load())
    completion(DoseEntry(date: t[0].0, content: t[0].1))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<DoseEntry>) -> Void) {
    let now = Date()
    let t = SnapshotStore.timeline(now: now, snapshot: SnapshotStore.load())
    let entries = t.map { DoseEntry(date: $0.0, content: $0.1) }
    // Read the file again at the end of the entries, and at least every 6 h (the app also reloads on every change).
    let last = entries.last?.date ?? now
    let again = min(max(last, now.addingTimeInterval(900)), now.addingTimeInterval(6 * 3600))
    completion(Timeline(entries: entries, policy: .after(again)))
  }
}

@main
struct DoseTraceWidget: Widget {
  var body: some WidgetConfiguration {
    let s = NeutralStrings.forPreferredLanguages()
    return StaticConfiguration(kind: "DoseTraceWidget", provider: DoseProvider()) { entry in
      DoseWidgetView(entry: entry)
    }
    .configurationDisplayName(s.galleryName)
    .description(s.galleryDesc)
    .supportedFamilies([.systemSmall, .systemMedium, .accessoryInline, .accessoryRectangular])
  }
}
