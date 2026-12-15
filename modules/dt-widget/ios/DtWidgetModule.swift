import ExpoModulesCore
import WidgetKit

// The iPhone side of docs/specs/widget-snapshot.md ("Native module API"). The app writes ONE snapshot file into the
// App Group container; the widget extension (targets/widget) only reads it. No dose rule lives here.
// The file is protected "until first user authentication": readable after the first unlock of the phone, never
// before (WG-35: the widget then shows its neutral state, never a crash).
public class DtWidgetModule: Module {
  static let group = "group.io.outcom.dosetrace"
  static let fileName = "widget-snapshot.json"

  private func fileURL() -> URL? {
    return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: DtWidgetModule.group)?
      .appendingPathComponent(DtWidgetModule.fileName)
  }

  public func definition() -> ModuleDefinition {
    Name("DtWidget")

    // Stores the snapshot (a JSON text) and asks every widget to redraw. -> true when written.
    Function("writeSnapshot") { (json: String) -> Bool in
      guard let url = self.fileURL(), let data = json.data(using: .utf8) else { return false }
      do {
        try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
      } catch {
        return false
      }
      WidgetCenter.shared.reloadAllTimelines()
      return true
    }

    // Sign-out / delete / account switch / replaced phone: removes the snapshot and redraws the widgets as the neutral
    // state (the extension has no file, so it shows its own generated strings). -> true when nothing is left.
    Function("clear") { () -> Bool in
      guard let url = self.fileURL() else { return false }
      if FileManager.default.fileExists(atPath: url.path) {
        do { try FileManager.default.removeItem(at: url) } catch { return false }
      }
      WidgetCenter.shared.reloadAllTimelines()
      return true
    }
  }
}
