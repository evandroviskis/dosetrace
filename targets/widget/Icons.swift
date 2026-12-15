import SwiftUI

// The monoline icon set of the approved drawing (docs/design/widget-dosetrace.html), 1024 x 1024 units, drawn as
// vector shapes: no emoji and no bitmap in the widget (WG-31). Paths use M L H V C Q A Z (absolute) only.
enum IconData {
  static let paths: [String: [String]] = [
    "syringe": ["M250 512 H388", "M700 402 V622", "M700 512 H790", "M790 458 V566"],
    "check": ["M262 534 L432 704 L770 330"],
    "food": ["M262 180 V356 Q262 440 340 440 Q418 440 418 356 V180", "M340 180 V356", "M340 440 V844", "M684 844 V180 Q790 262 790 470 Q790 552 684 552"],
    "drop": ["M512 210 C512 210 306 470 306 620 A206 206 0 0 0 718 620 C718 470 512 210 512 210 Z"],
    "vial": ["M360 170 H664", "M410 170 V608 A102 102 0 0 0 614 608 V170", "M430 432 H594"],
    "curve": ["M170 800 V220", "M170 800 H860", "M215 700 C255 690 275 645 305 560 C332 480 365 405 405 390 C430 380 450 415 465 475 C482 545 500 590 525 575 C555 558 575 490 600 410 C625 330 655 285 690 300 C725 315 742 380 760 455 C778 530 800 565 835 535"],
    "star": ["M512 212 L585 411 L797 419 L631 551 L688 755 L512 637 L336 755 L393 551 L227 419 L438 411 Z"],
    "lock": ["M384 468 V384 A128 128 0 0 1 640 384 V468", "M512 566 V664"],
    "clock": ["M512 250 A262 262 0 1 0 512 774 A262 262 0 1 0 512 250 Z", "M512 400 V530 L610 590"],
    "list": ["M300 330 H760", "M300 512 H760", "M300 694 H760"],
  ]
  // Rounded rectangles (x, y, w, h, radius).
  static let rects: [String: [(Double, Double, Double, Double, Double)]] = [
    "syringe": [(388, 430, 304, 164, 18)],
    "lock": [(300, 468, 424, 332, 46)],
  ]
}

struct IconShape: Shape {
  let name: String

  func path(in rect: CGRect) -> Path {
    let k = min(rect.width, rect.height) / 1024
    let dx = rect.minX + (rect.width - 1024 * k) / 2, dy = rect.minY + (rect.height - 1024 * k) / 2
    var p = Path()
    for d in IconData.paths[name] ?? [] { IconShape.add(d, to: &p) }
    for r in IconData.rects[name] ?? [] {
      p.addRoundedRect(in: CGRect(x: r.0, y: r.1, width: r.2, height: r.3), cornerSize: CGSize(width: r.4, height: r.4))
    }
    return p.applying(CGAffineTransform(scaleX: k, y: k)).applying(CGAffineTransform(translationX: dx, y: dy))
  }

  static func add(_ d: String, to p: inout Path) {
    // Tokens: a command letter, or a number ("M250 512 H388" has the letter glued to the number).
    var tok: [String] = []
    var buf = ""
    for ch in d {
      if ch.isLetter { if !buf.isEmpty { tok.append(buf); buf = "" }; tok.append(String(ch)) }
      else if ch == " " || ch == "," { if !buf.isEmpty { tok.append(buf); buf = "" } }
      else { buf.append(ch) }
    }
    if !buf.isEmpty { tok.append(buf) }
    var i = 0
    var cur = CGPoint.zero
    func num() -> Double { defer { i += 1 }; return Double(tok[i]) ?? 0 }
    while i < tok.count {
      let c = tok[i]; i += 1
      switch c {
      case "M": cur = CGPoint(x: num(), y: num()); p.move(to: cur)
      case "L": cur = CGPoint(x: num(), y: num()); p.addLine(to: cur)
      case "H": cur = CGPoint(x: num(), y: cur.y); p.addLine(to: cur)
      case "V": cur = CGPoint(x: cur.x, y: num()); p.addLine(to: cur)
      case "C":
        let c1 = CGPoint(x: num(), y: num()), c2 = CGPoint(x: num(), y: num()), e = CGPoint(x: num(), y: num())
        p.addCurve(to: e, control1: c1, control2: c2); cur = e
      case "Q":
        let c1 = CGPoint(x: num(), y: num()), e = CGPoint(x: num(), y: num())
        p.addQuadCurve(to: e, control: c1); cur = e
      case "A":
        let rx = num(), ry = num(), rot = num(), large = num(), sweep = num()
        let e = CGPoint(x: num(), y: num())
        arc(&p, from: cur, to: e, rx: rx, ry: ry, rotation: rot, large: large != 0, sweep: sweep != 0); cur = e
      case "Z": p.closeSubpath()
      default: break
      }
    }
  }

  // SVG endpoint arc -> centre arc (circular arcs only: every arc in the set has rx == ry and no rotation).
  static func arc(_ p: inout Path, from a: CGPoint, to b: CGPoint, rx: Double, ry: Double, rotation: Double, large: Bool, sweep: Bool) {
    let r = rx
    let mx = (a.x - b.x) / 2, my = (a.y - b.y) / 2
    let d2 = mx * mx + my * my
    var rr = r
    if d2 > rr * rr { rr = d2.squareRoot() }
    let f = max(0, (rr * rr - d2) / d2).squareRoot() * (large == sweep ? -1 : 1)
    let cx = (a.x + b.x) / 2 + f * my, cy = (a.y + b.y) / 2 - f * mx
    let a1 = atan2(a.y - cy, a.x - cx), a2 = atan2(b.y - cy, b.x - cx)
    // SwiftUI's y axis points down, so SVG sweep=1 (clockwise on screen) is clockwise: false in addArc.
    p.addArc(center: CGPoint(x: cx, y: cy), radius: rr, startAngle: .radians(a1), endAngle: .radians(a2), clockwise: !sweep)
  }
}

// An icon drawn with the stroke the drawing uses (70 of 1024).
struct Icon: View {
  let name: String
  var size: CGFloat = 15
  var body: some View {
    IconShape(name: name)
      .stroke(style: StrokeStyle(lineWidth: size * 70 / 1024, lineCap: .round, lineJoin: .round))
      .frame(width: size, height: size)
  }
}
