import SwiftUI
import WidgetKit

// The DoseTrace widget views: ONE widget, four families (systemSmall, systemMedium, accessoryInline,
// accessoryRectangular); the view switches on the family and on the snapshot's kind (next, today, vial, level,
// shortcuts). Layout, sizes and colours follow docs/design/widget-dosetrace.html (iPhone, sections 1 to 7).
// Taps: systemSmall can only have one target (widgetURL); systemMedium uses Link for the buttons (iOS 16.4 has no
// widget buttons without an AppIntent, and the plan decided on none, R10).

struct DoseEntry: TimelineEntry {
  let date: Date
  let content: WidgetContent
}

struct DoseWidgetView: View {
  let entry: DoseEntry
  @Environment(\.widgetFamily) var family
  @Environment(\.colorScheme) var systemScheme

  var body: some View {
    // R12: the zone is checked again at render time; a zone change with the app closed shows the neutral state.
    let content = SnapshotStore.effective(entry.content)
    let (pal, scheme) = Palette.resolve(theme: content.theme, system: systemScheme)
    switch family {
    case .accessoryInline: LockInline(content: content)
    case .accessoryRectangular: LockRectangular(content: content)
    default:
      Group {
        if Self.shortcutsSmallUnsupported(content, family: family) {
          // iOS 16.x holds one tap target in the small size, so Atalhos is not offered there (founder, panel b4b0955b, option C).
          NeutralView(title: content.neutralTitle, body: NeutralStrings.forPreferredLanguages().shortcutsMedium, pal: pal)
        } else if let view = content.entry?.view {
          switch content.kind {
          case "today": TodayView(view: view, pal: pal, family: family)
          case "vial": VialView(view: view, pal: pal, family: family)
          case "level": LevelView(view: view, pal: pal, family: family, actions: content.entry?.actions)
          case "shortcuts": ShortcutsView(view: view, pal: pal, family: family, actions: content.entry?.actions)
          default: NextView(view: view, pal: pal, family: family, actions: content.entry?.actions)
          }
        } else {
          NeutralView(title: content.neutralTitle, body: content.neutralBody, pal: pal)
        }
      }
      .environment(\.colorScheme, scheme)
      .foregroundColor(pal.ink)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      .widgetBackground(pal.raised)
      .widgetURL(Self.tapURL(content, family: family))
    }
  }

  // The body tap (WG-34): Today (the vial screen for Frasco), the Premium offer for the invitation, the food log for
  // Atalhos on the small size, and the app when the widget is neutral.
  // Atalhos chosen but the widget is small on iOS 16.x: the neutral state with the "medium size" text.
  static func shortcutsSmallUnsupported(_ c: WidgetContent, family: WidgetFamily) -> Bool {
    guard c.kind == "shortcuts", family == .systemSmall else { return false }
    if #available(iOS 17.0, *) { return false } else { return true }
  }

  static func tapURL(_ c: WidgetContent, family: WidgetFamily = .systemMedium) -> URL? {
    if shortcutsSmallUnsupported(c, family: family) { return URL(string: "dosetrace://widget/today") }
    let a = c.entry?.actions
    func u(_ n: String) -> String? { a?[n]?.url }
    var s: String?
    switch c.kind {
    case "vial": s = u("vial")
    case "shortcuts": s = u("food")
    case "level": s = c.entry?.view?.state == "premium" ? u("premium") : u("today")
    default: s = u("today")
    }
    return URL(string: s ?? "dosetrace://widget/today")
  }
}

extension View {
  // iOS 17 needs containerBackground; 16.4 keeps a plain background.
  @ViewBuilder func widgetBackground(_ color: Color) -> some View {
    if #available(iOS 17.0, *) {
      self.containerBackground(color, for: .widget)
    } else {
      self.padding(14).background(color)
    }
  }
}

// MARK: pieces

struct LabelRow: View {
  let icon: String
  let text: String
  let pal: Palette
  var lines: Int = 1   // the small Estimated amount now title may take a second line (long titles on a 4.7-inch phone)
  var body: some View {
    HStack(spacing: 6) {
      Icon(name: icon, size: 15)
      Text(text).font(.system(size: 12.5, weight: .semibold)).lineLimit(lines).minimumScaleFactor(0.7)
    }
    .foregroundColor(pal.ink2)
  }
}

struct MonoText: View {
  let text: String
  var size: CGFloat = 12
  let color: Color
  var body: some View {
    Text(text).font(.system(size: size, weight: .medium, design: .monospaced)).foregroundColor(color)
  }
}

struct PillLink: View {
  let label: String
  let icon: String?
  let url: String?
  let pal: Palette
  var ghost = false
  var height: CGFloat = 34
  var body: some View {
    let content = HStack(spacing: 6) {
      if let icon = icon { Icon(name: icon, size: 15) }
      Text(label).font(.system(size: ghost ? 13 : 14, weight: ghost ? .semibold : .bold)).lineLimit(1).minimumScaleFactor(0.7)
    }
    .frame(maxWidth: .infinity, minHeight: height, maxHeight: height)
    .foregroundColor(ghost ? pal.ink : pal.onInk)
    .background(Capsule().fill(ghost ? pal.well : pal.ink))
    if let url = url, let u = URL(string: url) { Link(destination: u) { content } } else { content }
  }
}

func actionURL(_ actions: [String: SnapAction]?, _ name: String?) -> String? {
  guard let name = name else { return nil }
  return actions?[name]?.url
}

// A title with one sentence under it: the empty and neutral states.
struct MessageView: View {
  let icon: String
  let title: String
  let text: String
  let pal: Palette
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      LabelRow(icon: icon, text: title, pal: pal)
      Spacer()
      Text(text).font(.system(size: 15, weight: .semibold)).lineLimit(3).minimumScaleFactor(0.8)
    }
  }
}

struct NeutralView: View {
  let title: String
  let body_: String
  let pal: Palette
  init(title: String, body: String, pal: Palette) { self.title = title; self.body_ = body; self.pal = pal }
  var body: some View { MessageView(icon: "drop", title: title, text: body_, pal: pal) }
}

// MARK: next dose

struct NextView: View {
  let view: SnapView
  let pal: Palette
  let family: WidgetFamily
  let actions: [String: SnapAction]?
  var small: Bool { family == .systemSmall }

  var body: some View {
    if view.state == "done" { done } else if view.state == "empty" || view.time == nil {
      MessageView(icon: view.icon ?? "syringe", title: view.title ?? "", text: view.body ?? "", pal: pal)
    } else { ok }
  }

  var ok: some View {
    VStack(alignment: .leading, spacing: 0) {
      LabelRow(icon: view.icon ?? "syringe", text: view.title ?? "", pal: pal)
      if small {
        Text(view.time ?? "").font(.system(size: 40, weight: .light)).monospacedDigit().padding(.top, 8).minimumScaleFactor(0.7).lineLimit(1)
        Spacer(minLength: 4)
        VStack(alignment: .leading, spacing: 3) {
          if let n = view.name {
            Text(n).font(.system(size: 13, weight: .semibold)).lineLimit(2).minimumScaleFactor(0.8)
            if let vol = view.volume, !vol.isEmpty { MonoText(text: vol, color: pal.ink2).lineLimit(1).minimumScaleFactor(0.7) }
          } else {
            MonoText(text: view.detail ?? "", color: pal.ink2).lineLimit(1).minimumScaleFactor(0.7)
          }
        }
      } else {
        HStack(alignment: .center, spacing: 14) {
          Text(view.time ?? "").font(.system(size: 44, weight: .light)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
          VStack(alignment: .leading, spacing: 3) {
            if let n = view.name {
              Text(n).font(.system(size: 13, weight: .semibold)).lineLimit(2).minimumScaleFactor(0.8)
              if let vol = view.volume, !vol.isEmpty { MonoText(text: vol, color: pal.ink2).lineLimit(1).minimumScaleFactor(0.7) }
            } else {
              if let w = view.when { Text(w).font(.system(size: 13)).foregroundColor(pal.ink2) }
              MonoText(text: view.detail ?? "", color: pal.ink2).lineLimit(1).minimumScaleFactor(0.7)
            }
          }
          Spacer(minLength: 0)
        }.frame(maxHeight: .infinity)
        if let b = view.button { PillLink(label: b.label ?? "", icon: b.icon, url: actionURL(actions, b.action), pal: pal) }
      }
    }
  }

  var done: some View {
    VStack(alignment: .leading, spacing: 0) {
      LabelRow(icon: view.icon ?? "syringe", text: view.title ?? "", pal: pal)
      HStack(spacing: 12) {
        ZStack { Circle().fill(pal.ok); Icon(name: "check", size: small ? 18 : 24).foregroundColor(pal.raised) }
          .frame(width: small ? 30 : 44, height: small ? 30 : 44)
        VStack(alignment: .leading, spacing: 3) {
          Text(view.doneText ?? "").font(.system(size: small ? 13 : 16, weight: .semibold)).lineLimit(3).minimumScaleFactor(0.8)
          if !small { MonoText(text: view.nextText ?? "", color: pal.ink2) }
        }
        Spacer(minLength: 0)
      }.frame(maxHeight: .infinity)
      if !small, let u = view.undo { PillLink(label: u.label ?? "", icon: nil, url: actionURL(actions, u.action), pal: pal, ghost: true, height: 30) }
    }
  }
}

// MARK: today's doses

struct TodayView: View {
  let view: SnapView
  let pal: Palette
  let family: WidgetFamily

  var body: some View {
    if view.state == "empty" || (view.rows ?? []).isEmpty {
      MessageView(icon: view.icon ?? "list", title: view.title ?? "", text: view.body ?? "", pal: pal)
    } else if family == .systemSmall { small } else { medium }
  }

  func dots(_ d: CGFloat) -> some View {
    HStack(spacing: d >= 14 ? 6 : 5) {
      ForEach(Array((view.dots ?? []).prefix(8).enumerated()), id: \.offset) { _, done in
        Circle().fill(done ? pal.ok : Color.clear).overlay(Circle().stroke(done ? pal.ok : pal.ink, lineWidth: 1.8)).frame(width: d, height: d)
      }
    }
  }
  var countText: some View { MonoText(text: view.count ?? "", color: pal.ink2).lineLimit(1).fixedSize() }

  var small: some View {
    VStack(alignment: .leading, spacing: 0) {
      // The header is the title alone. The count ("2 de 5") sits right of the dots: dots 14, then 12, then 10 pt on one line,
      // and if it still does not fit, 14 pt dots with the count on a line under them. The count never disappears or clips.
      LabelRow(icon: view.icon ?? "list", text: view.title ?? "", pal: pal).layoutPriority(1)
      ViewThatFits(in: .horizontal) {
        HStack(spacing: 6) { dots(14); Spacer(minLength: 6); countText }
        HStack(spacing: 6) { dots(12); Spacer(minLength: 6); countText }
        HStack(spacing: 6) { dots(10); Spacer(minLength: 6); countText }
        VStack(alignment: .leading, spacing: 4) { dots(14); countText }
      }.padding(.top, 10)
      Spacer(minLength: 4)
      if let t = view.nextTime {
        Text(t).font(.system(size: 34, weight: .light)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6)
        MonoText(text: view.nextDetail ?? "", color: pal.ink2)
      }
    }
  }

  var medium: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack {
        LabelRow(icon: view.icon ?? "list", text: view.title ?? "", pal: pal).layoutPriority(1)
        Spacer()
        MonoText(text: view.count ?? "", color: pal.ink2).lineLimit(1).minimumScaleFactor(0.6)
      }
      VStack(spacing: 0) {
        ForEach(Array((view.rows ?? []).prefix(3).enumerated()), id: \.offset) { i, r in
          if i > 0 { Rectangle().fill(pal.line).frame(height: 1) }
          row(r).frame(height: 31)
        }
      }.padding(.top, 8)
      if let m = view.more, !m.isEmpty {
        HStack { Spacer(); MonoText(text: m, color: pal.ink2) }.padding(.top, 2)
      }
      Spacer(minLength: 0)
    }
  }

  func row(_ r: SnapRow) -> some View {
    let done = r.status == "done"
    let skipped = r.status == "skipped"
    let pending = !done && !skipped
    let dim = !pending
    let rowLabel = view.rowLabel
    // Named: the compound and its dose beside it. Discreet: the word "Dose" (rowLabel) and the dose beside it, as drawn (WG-5).
    let first = r.name ?? rowLabel ?? r.detail
    return HStack(spacing: 10) {
      ZStack {
        Circle().fill(done ? pal.ok : Color.clear)
        if done { Icon(name: "check", size: 11).foregroundColor(pal.raised) } else { Circle().stroke(skipped ? pal.ink3 : pal.ink, lineWidth: 1.8) }
      }.frame(width: 18, height: 18)
      Text(r.time ?? "").font(.system(size: 13, weight: .medium, design: .monospaced)).foregroundColor(dim ? pal.ink2 : pal.ink).lineLimit(1).fixedSize()
      HStack(alignment: .firstTextBaseline, spacing: 6) {
        if let n = first {
          // The unnamed label ("Dose") is short and never squeezed; a long compound name is the one that gives way.
          Text(n).font(.system(size: 13, weight: .semibold)).lineLimit(1).foregroundColor(dim ? pal.ink2 : pal.ink)
            .fixedSize(horizontal: r.name == nil && rowLabel != nil, vertical: false).layoutPriority(r.name == nil && rowLabel != nil ? 1 : 0)
        }
        if (r.name != nil || rowLabel != nil), let d = r.detail { MonoText(text: d, size: 12, color: pal.ink2).lineLimit(1).fixedSize() }
      }
      Spacer(minLength: 0)
      Text(r.statusText ?? "").font(.system(size: 12, weight: pending ? .semibold : .regular)).foregroundColor(dim ? pal.ink2 : pal.ink).lineLimit(1).minimumScaleFactor(0.7)
    }
  }
}

// MARK: vial

struct VialView: View {
  let view: SnapView
  let pal: Palette
  let family: WidgetFamily

  var body: some View {
    if view.state == "empty" || view.remaining == nil {
      MessageView(icon: view.icon ?? "vial", title: view.title ?? "", text: view.body ?? "", pal: pal)
    } else if family == .systemSmall { small } else { medium }
  }

  func bar(_ v: Double) -> some View {
    GeometryReader { g in
      ZStack(alignment: .leading) {
        Capsule().fill(pal.well)
        Capsule().fill(pal.ink).frame(width: max(6, g.size.width * CGFloat(min(1, max(0, v)))))
      }
    }.frame(height: 6)
  }

  var small: some View {
    VStack(alignment: .leading, spacing: 0) {
      LabelRow(icon: view.icon ?? "vial", text: view.title ?? "", pal: pal)
      Text(view.remaining ?? "").font(.system(size: 42, weight: .light)).monospacedDigit().padding(.top, 8).lineLimit(1)
      Text(view.remainingCaption ?? "").font(.system(size: 12, design: .monospaced)).foregroundColor(pal.ink2).lineLimit(1).minimumScaleFactor(0.7)
      Spacer(minLength: 4)
      bar(view.bar ?? 0)
      MonoText(text: view.days ?? "", color: pal.ink).padding(.top, 7).lineLimit(1).minimumScaleFactor(0.7)
      if let n = view.name { Text(n).font(.system(size: 11)).foregroundColor(pal.ink2).lineLimit(1).padding(.top, 2) }
    }
  }

  var medium: some View {
    VStack(alignment: .leading, spacing: 0) {
      LabelRow(icon: view.icon ?? "vial", text: view.title ?? "", pal: pal)
      HStack(alignment: .center, spacing: 18) {
        VStack(alignment: .leading, spacing: 2) {
          Text(view.remaining ?? "").font(.system(size: 44, weight: .light)).monospacedDigit().lineLimit(1)
          Text(view.remainingCaption ?? "").font(.system(size: 12, design: .monospaced)).foregroundColor(pal.ink2).lineLimit(1).minimumScaleFactor(0.7)
        }
        VStack(alignment: .leading, spacing: 7) {
          bar(view.bar ?? 0)
          MonoText(text: view.days ?? "", color: pal.ink).lineLimit(1).minimumScaleFactor(0.7)
          if let n = view.name { Text(n).font(.system(size: 12, weight: .semibold)).foregroundColor(pal.ink2).lineLimit(1) }
        }
      }.frame(maxHeight: .infinity)
    }
  }
}

// MARK: estimated amount now (Premium)

struct Sparkline: View {
  let curve: [Double]
  let nowX: Double
  let color: Color
  let ink: Color
  let raised: Color

  // Same scale and interpolation as the Android widget (WidgetPaint.kt): zero-based 0 ... max * 1.1, and "now" at its
  // exact fractional position on the line (never snapped to a sample), so the dot is on the printed value.
  private var scaleTop: Double { let top = curve.max() ?? 0; return (top > 0 ? top : 1) * 1.1 }
  private var nowIndex: Double { min(max(nowX, 0), 1) * Double(max(curve.count - 1, 1)) }
  private func xOf(_ i: Double, _ w: CGFloat) -> CGFloat { w * CGFloat(i / Double(max(curve.count - 1, 1))) }
  private func yOf(_ v: Double, _ h: CGFloat) -> CGFloat { h - 3 - (h - 6) * CGFloat(v / scaleTop) }
  private func at(_ i: Double) -> Double {
    let n = curve.count
    let a = min(max(Int(i), 0), n - 1), b = min(a + 1, n - 1)
    return curve[a] + (curve[b] - curve[a]) * (i - Double(a))
  }

  var body: some View {
    GeometryReader { g in
      let w = g.size.width, h = g.size.height
      let n = curve.count
      let nowI = nowIndex
      let nowPt = CGPoint(x: xOf(nowI, w), y: yOf(at(nowI), h))
      if n > 1 {
        ZStack {
          Path { p in
            p.move(to: CGPoint(x: xOf(0, w), y: yOf(curve[0], h)))
            var i = 0.0
            while i < nowI { i = min(i + 0.25, nowI); p.addLine(to: CGPoint(x: xOf(i, w), y: yOf(at(i), h))) }
          }
          .stroke(color, style: StrokeStyle(lineWidth: 2.2, lineCap: .round, lineJoin: .round))
          if nowI < Double(n - 1) {
            Path { p in
              p.move(to: nowPt)
              var i = nowI
              while i < Double(n - 1) { i = min(i + 0.25, Double(n - 1)); p.addLine(to: CGPoint(x: xOf(i, w), y: yOf(at(i), h))) }
            }
            .stroke(color, style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: [3, 4]))
          }
          Rectangle().fill(ink).frame(width: 1.2, height: h).position(x: nowPt.x, y: h / 2)
          Circle().fill(color).overlay(Circle().stroke(raised, lineWidth: 1.6)).frame(width: 8, height: 8).position(nowPt)
        }
      }
    }
  }
}

struct LevelView: View {
  let view: SnapView
  let pal: Palette
  let family: WidgetFamily
  let actions: [String: SnapAction]?

  var body: some View {
    if view.state == "premium" { premium }
    else if (view.levels ?? []).isEmpty { MessageView(icon: view.icon ?? "curve", title: view.title ?? "", text: view.body ?? "", pal: pal) }
    else if family == .systemSmall { small } else { medium }
  }

  var chip: some View {
    Text((view.chip ?? "").uppercased()).font(.system(size: 10.5, weight: .semibold, design: .monospaced)).lineLimit(1).minimumScaleFactor(0.6)
      .padding(.horizontal, 6).padding(.vertical, 4)
      .background(RoundedRectangle(cornerRadius: 8).fill(pal.well))
      .overlay(RoundedRectangle(cornerRadius: 8).stroke(pal.line, lineWidth: 1))
  }

  // WG-19: the invitation only: no curve, no number, no compound.
  var premium: some View {
    VStack(alignment: .leading, spacing: 0) {
      LabelRow(icon: view.icon ?? "star", text: view.title ?? "", pal: pal)
      Spacer(minLength: 4)
      Text(view.body ?? "").font(.system(size: 15, weight: .semibold)).lineLimit(3).minimumScaleFactor(0.8)
      if family != .systemSmall, let b = view.button {
        PillLink(label: b.label ?? "", icon: b.icon, url: actionURL(actions, b.action), pal: pal).padding(.top, 10)
      } else if let b = view.button {
        Text(b.label ?? "").font(.system(size: 13, weight: .bold)).foregroundColor(pal.attention).padding(.top, 6)
      }
    }
  }

  func color(_ l: SnapLevel) -> Color { Color.fromHex(l.color, fallback: pal.data) }

  var small: some View {
    let l = view.levels![0]
    return GeometryReader { geo in
    // The narrowest or shortest small widget (Fold-width, content under 112 pt; iPhone SE and mini, content height under
    // 125 pt) drops "agora/now" so the title keeps two whole lines, and drops the caption line to make the room for it.
    let tight = geo.size.width < 112 || geo.size.height < 125
    VStack(alignment: .leading, spacing: 0) {
      LabelRow(icon: view.icon ?? "curve", text: tight ? (view.titleShort ?? view.title ?? "") : (view.title ?? ""), pal: pal, lines: 2).layoutPriority(1)
      Sparkline(curve: l.curve ?? [], nowX: l.nowX ?? 1, color: color(l), ink: pal.ink, raised: pal.raised)
        .frame(minHeight: 18, maxHeight: 34).padding(.top, 8)
      HStack(spacing: 6) {
        Circle().fill(color(l)).frame(width: 9, height: 9)
        Text("\(l.value ?? "") \(l.unit ?? "")").font(.system(size: 17, weight: .medium, design: .monospaced)).lineLimit(1).minimumScaleFactor(0.6)
      }.padding(.top, 8)
      if let n = l.nameShort ?? l.name { Text(n).font(.system(size: 11, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8).padding(.top, 2) }
      if !tight, let c = view.caption, !c.isEmpty { Text(c).font(.system(size: 10)).foregroundColor(pal.ink2).lineLimit(1).minimumScaleFactor(0.7).padding(.top, 1) }
      Spacer(minLength: 2)
      chip
      Text(view.footnoteShort ?? view.footnote ?? "").font(.system(size: 9)).foregroundColor(pal.ink3).lineLimit(1).minimumScaleFactor(0.7).padding(.top, 2)
    }
    .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
    }
  }

  var medium: some View {
    let levels = Array((view.levels ?? []).prefix(3))
    return VStack(alignment: .leading, spacing: 0) {
      HStack {
        LabelRow(icon: view.icon ?? "curve", text: view.title ?? "", pal: pal).layoutPriority(1)
        Spacer()
        chip
      }
      if levels.count == 1, let l = levels.first {
        // One level: the curve wide on the left, the value and its caption on the right, as drawn.
        HStack(alignment: .center, spacing: 12) {
          Sparkline(curve: l.curve ?? [], nowX: l.nowX ?? 1, color: color(l), ink: pal.ink, raised: pal.raised).frame(height: 54)
          VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 6) {
              Circle().fill(color(l)).frame(width: 9, height: 9)
              Text("\(l.value ?? "") \(l.unit ?? "")").font(.system(size: 17, weight: .medium, design: .monospaced)).lineLimit(1).minimumScaleFactor(0.6)
            }
            if let c = view.caption, !c.isEmpty { Text(c).font(.system(size: 11)).foregroundColor(pal.ink2).lineLimit(2).minimumScaleFactor(0.8) }
            if let n = l.name { Text(n).font(.system(size: 11, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8) }
          }.frame(width: 128, alignment: .leading)
        }.padding(.top, 6)
      } else {
      VStack(spacing: 0) {
        ForEach(Array(levels.enumerated()), id: \.offset) { i, l in
          if i > 0 { Rectangle().fill(pal.line).frame(height: 1) }
          HStack(spacing: 8) {
            Circle().fill(color(l)).frame(width: 9, height: 9)
            // The medium has room for the whole words ("Testosterona · total combinado"): the label wraps to two lines, never an ellipsis.
            if let n = l.name { Text(n).font(.system(size: 12, weight: .semibold)).lineLimit(2).minimumScaleFactor(0.85).fixedSize(horizontal: false, vertical: true) }
            Spacer(minLength: 4)
            Text("\(l.value ?? "") \(l.unit ?? "")").font(.system(size: 13, weight: .medium, design: .monospaced)).lineLimit(1).minimumScaleFactor(0.6).layoutPriority(2)
            Sparkline(curve: l.curve ?? [], nowX: l.nowX ?? 1, color: color(l), ink: pal.ink, raised: pal.raised)
              .frame(width: 64, height: 22)
          }.frame(minHeight: levels.count == 1 ? 40 : 27)
        }
      }.padding(.top, 6)
      }
      Spacer(minLength: 0)
      HStack {
        // The drawing keeps this note on ONE line: the short form when the rows are many, the full one with a single row.
        Text(levels.count > 1 ? (view.footnoteShort ?? view.footnote ?? "") : (view.footnote ?? "")).font(.system(size: 10.5)).foregroundColor(pal.ink3).lineLimit(1).minimumScaleFactor(0.7)
        Spacer(minLength: 6)
        if let m = view.more, !m.isEmpty { MonoText(text: m, size: 11, color: pal.ink2).lineLimit(1) }
      }
    }
  }
}

// MARK: shortcuts

struct ShortcutsView: View {
  let view: SnapView
  let pal: Palette
  let family: WidgetFamily
  let actions: [String: SnapAction]?

  @ViewBuilder func tile(_ b: SnapButton) -> some View {
    let content = VStack(spacing: 8) {
      Icon(name: b.icon ?? "food", size: 26)
      Text(b.label ?? "").font(.system(size: 13, weight: .bold)).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.7)
    }
    .foregroundColor(pal.ink)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(RoundedRectangle(cornerRadius: 16).fill(pal.well))
    if let u = actionURL(actions, b.action), let url = URL(string: u) {
      Link(destination: url) { content }
    } else {
      content
    }
  }

  var body: some View {
    let buttons = view.buttons ?? []
    if family == .systemSmall {
      // WG-21: iOS 17+ lets the small widget hold several Link targets: both buttons, each to its own screen. On iOS 16.x
      // the small size is not offered for Atalhos (the neutral state shows instead), so there is no branch for it.
      if #available(iOS 17.0, *) {
        VStack(spacing: 8) { ForEach(Array(buttons.enumerated()), id: \.offset) { _, b in tile(b) } }
      }
    } else {
      HStack(spacing: 10) { ForEach(Array(buttons.enumerated()), id: \.offset) { _, b in tile(b) } }
    }
  }
}

// MARK: lock screen (time only, WG-22)

struct LockInline: View {
  let content: WidgetContent
  var body: some View {
    if #available(iOS 17.0, *) {
      inner.containerBackground(.clear, for: .widget)
    } else {
      inner
    }
  }
  @ViewBuilder private var inner: some View {
    if let l = content.entry?.lock, let label = l.label ?? l.time {
      Label { Text(label) } icon: { Icon(name: "syringe", size: 14) }
    } else {
      Text(content.neutralTitle)
    }
  }
}

struct LockRectangular: View {
  let content: WidgetContent
  var body: some View {
    if #available(iOS 17.0, *) {
      inner.containerBackground(for: .widget) { AccessoryWidgetBackground() }
    } else {
      inner
    }
  }
  @ViewBuilder private var inner: some View {
    if let l = content.entry?.lock, let time = l.time {
      let head = l.title ?? l.label ?? ""
      VStack(alignment: .leading, spacing: 1) {
        HStack(spacing: 4) { Icon(name: "syringe", size: 13); Text(head).font(.system(size: 12, weight: .semibold)).lineLimit(1) }
        Text(time).font(.system(size: 30, weight: .medium)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
      }.frame(maxWidth: .infinity, alignment: .leading)
    } else {
      Text(content.neutralTitle).font(.system(size: 14, weight: .semibold))
    }
  }
}
