import SwiftUI

// The app's two palettes (lib/theme.js LIGHT / DARK), by the same token names. __tests__/widgetIos.test.js fails when a
// value here differs from lib/theme.js, so a colour is never changed in one place only. The widget follows the in-app
// Claro / Escuro / Sistema choice carried by the snapshot (R13), not only the phone's appearance.
struct Palette {
  let raised: Color, well: Color, line: Color, ink: Color, ink2: Color, ink3: Color, onInk: Color
  let data: Color, dataBand: Color, ok: Color, attention: Color

  static func rgb(_ hex: UInt32, _ a: Double = 1) -> Color {
    Color(.sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255, opacity: a)
  }

  static let light = Palette(
    raised: rgb(0xFFFFFF), well: rgb(0xEEF0EC), line: rgb(0xC3C7C0), ink: rgb(0x111315), ink2: rgb(0x454A4F),
    ink3: rgb(0x53585D), onInk: rgb(0xFFFFFF), data: rgb(0x2350D8), dataBand: rgb(0x2350D8, 0.16), ok: rgb(0x17623F),
    attention: rgb(0x7E4A00))

  static let dark = Palette(
    raised: rgb(0x282B30), well: rgb(0x1D2024), line: rgb(0x3C4147), ink: rgb(0xEEEFEB), ink2: rgb(0xB5B9B4),
    ink3: rgb(0x9A9F9A), onInk: rgb(0x121416), data: rgb(0x8AA8FF), dataBand: rgb(0x8AA8FF, 0.22), ok: rgb(0x62C597),
    attention: rgb(0xE3A54E))

  // theme: the snapshot's light | dark | system; system = the phone's appearance.
  static func resolve(theme: String, system: ColorScheme) -> (Palette, ColorScheme) {
    switch theme {
    case "light": return (light, .light)
    case "dark": return (dark, .dark)
    default: return system == .dark ? (dark, .dark) : (light, .light)
    }
  }
}

extension Color {
  // A protocol colour from the snapshot ("#RRGGBB"); a missing or odd value falls back to the data colour.
  static func fromHex(_ s: String?, fallback: Color) -> Color {
    guard var h = s?.trimmingCharacters(in: .whitespaces), !h.isEmpty else { return fallback }
    if h.hasPrefix("#") { h.removeFirst() }
    guard h.count == 6, let v = UInt32(h, radix: 16) else { return fallback }
    return Palette.rgb(v)
  }
}
